import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import express, { type ErrorRequestHandler } from 'express';
import multer from 'multer';
import OpenAI from 'openai';
import { z } from 'zod';
import { generateVariant, type UploadedImage } from './generation';
import { getModelConfig } from './config';
import { VARIANTS, isVariantId } from '../shared/variants';
import { createPendingVariants, type JobSnapshot, type VariantResult } from '../shared/contracts';

const app = express();
const port = Number(process.env.PORT ?? 4174);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const JOB_TTL_MS = 60 * 60 * 1000;
const MAX_ACTIVE_JOBS = 1;
const HEARTBEAT_INTERVAL_MS = 30_000;
const VALID_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

interface GenerationJob extends JobSnapshot {
  image: UploadedImage;
}

const jobs = new Map<string, GenerationJob>();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!VALID_IMAGE_TYPES.has(file.mimetype)) {
      callback(new Error('Choose a PNG, JPEG, or WebP image.'));
      return;
    }
    callback(null, true);
  },
});

const jobIdSchema = z.string().uuid();

function logGenerationEvent(
  level: 'info' | 'error',
  event: string,
  details: Record<string, unknown>,
): void {
  const line = `[sketch-studio] ${JSON.stringify({
    timestamp: new Date().toISOString(),
    event,
    ...details,
  })}`;
  if (level === 'error') {
    console.error(line);
  } else {
    console.info(line);
  }
}

function toSnapshot(job: GenerationJob): JobSnapshot {
  return {
    id: job.id,
    status: job.status,
    phase: job.phase,
    message: job.message,
    progress: job.progress,
    createdAt: job.createdAt,
    variants: job.variants,
    ...(job.error ? { error: job.error } : {}),
  };
}

function refreshJob(job: GenerationJob): void {
  const total = job.variants.length;
  const ready = job.variants.filter((variant) => variant.status === 'complete').length;
  const failed = job.variants.filter((variant) => variant.status === 'failed').length;
  const settled = ready + failed;

  delete job.error;
  if (settled < total) {
    job.status = 'generating';
    job.phase = 'waiting_for_ai';
    job.progress = 10 + Math.round((85 * settled) / total);
    job.message = `Drawing ${total} versions in parallel — ${ready} of ${total} ready…`;
  } else if (ready > 0) {
    job.status = 'complete';
    job.phase = 'complete';
    job.progress = 100;
    job.message =
      failed === 0
        ? `All ${total} SVG variants are ready.`
        : `${ready} of ${total} variants are ready. ${failed} failed — retry them below.`;
  } else {
    job.status = 'failed';
    job.phase = 'failed';
    job.progress = 100;
    job.error =
      job.variants.find((variant) => variant.error)?.error ??
      'Variant generation failed. Please try again.';
    job.message = job.error;
  }

  logGenerationEvent('info', 'generation.phase', {
    jobId: job.id,
    status: job.status,
    phase: job.phase,
    progress: job.progress,
    ready,
    failed,
    pending: total - settled,
    elapsedMs: Date.now() - job.createdAt,
  });
}

function detectImageType(buffer: Buffer): string | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function pruneJobs(): void {
  const expiration = Date.now() - JOB_TTL_MS;
  for (const [id, job] of jobs) {
    if (job.createdAt < expiration && job.status !== 'generating') {
      jobs.delete(id);
    }
  }
}

function publicErrorMessage(error: unknown): string {
  if (error instanceof Error && /timeout|timed out/i.test(`${error.name} ${error.message}`)) {
    return 'The AI request timed out. The model may be busy; wait a moment and try again.';
  }

  if (error instanceof OpenAI.APIError) {
    if (error.status === 401) {
      return 'OpenAI rejected the API key used by the local server.';
    }
    if (error.status === 403) {
      return 'This OpenAI project does not have access to the requested image or SVG model.';
    }
    if (error.status === 429) {
      return 'OpenAI rate limit or usage limit reached. Try again later or check API billing.';
    }
    if (error.status === 400) {
      return `OpenAI could not process the request: ${error.message.replace(/(?:sk|sess|key)[-_][A-Za-z0-9._-]{8,}/gi, '[redacted]')}`;
    }
    return `OpenAI request failed with HTTP ${error.status ?? 'unknown'}.`;
  }

  if (error instanceof Error) {
    return error.message;
  }
  return 'Variant generation failed. Please try again.';
}

function getDiagnosticError(error: unknown): Record<string, unknown> {
  const message =
    error instanceof Error ? error.message : 'Unknown error while generating variants.';
  const safeMessage = message
    .replace(/(?:sk|sess|key)[-_][A-Za-z0-9._-]{8,}/gi, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]');

  if (error instanceof OpenAI.APIError) {
    return {
      name: error.name,
      message: safeMessage,
      status: error.status,
      code: error.code,
      requestId: error.requestID,
    };
  }

  return {
    name: error instanceof Error ? error.name : 'UnknownError',
    message: safeMessage,
  };
}

async function runVariant(job: GenerationJob, result: VariantResult): Promise<void> {
  const variant = VARIANTS.find((item) => item.id === result.id);
  if (!variant) {
    return;
  }

  result.status = 'generating';
  delete result.error;
  delete result.svg;
  const startedAt = Date.now();

  try {
    const generated = await generateVariant(job.image, variant, job.id);
    result.svg = generated.svg;
    result.status = 'complete';
    logGenerationEvent('info', 'variant.completed', {
      jobId: job.id,
      variantId: variant.id,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (error) {
    result.status = 'failed';
    result.error = publicErrorMessage(error);
    logGenerationEvent('error', 'variant.failed', {
      jobId: job.id,
      variantId: variant.id,
      elapsedMs: Date.now() - startedAt,
      error: getDiagnosticError(error),
      userMessage: result.error,
    });
  } finally {
    refreshJob(job);
  }
}

function startHeartbeat(job: GenerationJob): () => void {
  const timer = setInterval(() => {
    logGenerationEvent('info', 'generation.waiting', {
      jobId: job.id,
      elapsedMs: Date.now() - job.createdAt,
      generating: job.variants
        .filter((variant) => variant.status === 'generating')
        .map((variant) => variant.id),
    });
  }, HEARTBEAT_INTERVAL_MS);
  return () => clearInterval(timer);
}

async function runGeneration(job: GenerationJob): Promise<void> {
  job.status = 'generating';
  job.phase = 'validating';
  job.progress = 8;
  job.message = 'Checking the uploaded image…';

  const detectedType = detectImageType(job.image.buffer);
  if (!detectedType || detectedType !== job.image.mimeType) {
    job.status = 'failed';
    job.phase = 'failed';
    job.progress = 100;
    job.error = 'The uploaded file content does not match its image type.';
    job.message = job.error;
    logGenerationEvent('error', 'generation.failed', { jobId: job.id, userMessage: job.error });
    return;
  }

  logGenerationEvent('info', 'image.validated', {
    jobId: job.id,
    imageBytes: job.image.buffer.byteLength,
    mimeType: detectedType,
  });

  for (const result of job.variants) {
    result.status = 'generating';
  }
  refreshJob(job);

  const stopHeartbeat = startHeartbeat(job);
  try {
    await Promise.all(job.variants.map((result) => runVariant(job, result)));
  } finally {
    stopHeartbeat();
  }
  logGenerationEvent('info', 'generation.finished', {
    jobId: job.id,
    status: job.status,
    elapsedMs: Date.now() - job.createdAt,
  });
}

app.get('/api/health', (_request, response) => {
  response.json({
    apiReady: Boolean(process.env.OPENAI_API_KEY),
    activeJobs: [...jobs.values()].filter((job) => job.status === 'generating').length,
  });
});

app.post('/api/jobs', upload.single('image'), (request, response) => {
  pruneJobs();
  if (!process.env.OPENAI_API_KEY) {
    response.status(503).json({ error: 'Set OPENAI_API_KEY before starting the local app.' });
    return;
  }
  if (!request.file) {
    response.status(400).json({ error: 'Choose an image to generate variants.' });
    return;
  }

  const activeJobs = [...jobs.values()].filter(
    (job) => job.status === 'queued' || job.status === 'generating',
  ).length;
  if (activeJobs >= MAX_ACTIVE_JOBS) {
    response.status(429).json({ error: 'A generation is already running. Wait for it to finish.' });
    return;
  }

  const job: GenerationJob = {
    id: randomUUID(),
    status: 'queued',
    phase: 'queued',
    message: 'Image received. Starting generation…',
    progress: 5,
    createdAt: Date.now(),
    variants: createPendingVariants(),
    image: {
      buffer: request.file.buffer,
      fileName: request.file.originalname,
      mimeType: request.file.mimetype,
    },
  };
  jobs.set(job.id, job);
  logGenerationEvent('info', 'generation.queued', {
    jobId: job.id,
    imageBytes: request.file.size,
    mimeType: request.file.mimetype,
  });
  response.status(202).json({ jobId: job.id, createdAt: job.createdAt });
  void runGeneration(job);
});

app.get('/api/jobs/:jobId', (request, response) => {
  const parsedJobId = jobIdSchema.safeParse(request.params.jobId);
  if (!parsedJobId.success) {
    response.status(400).json({ error: 'Invalid generation ID.' });
    return;
  }

  const job = jobs.get(parsedJobId.data);
  if (!job) {
    response.status(404).json({ error: 'Generation not found or expired.' });
    return;
  }

  response.json(toSnapshot(job));
});

app.post('/api/jobs/:jobId/variants/:variantId/retry', (request, response) => {
  const parsedJobId = jobIdSchema.safeParse(request.params.jobId);
  const variantId = request.params.variantId;
  if (!parsedJobId.success || !isVariantId(variantId)) {
    response.status(400).json({ error: 'Invalid generation or variant ID.' });
    return;
  }

  const job = jobs.get(parsedJobId.data);
  if (!job) {
    response.status(404).json({ error: 'Generation not found or expired.' });
    return;
  }

  const result = job.variants.find((variant) => variant.id === variantId);
  if (!result || result.status !== 'failed') {
    response.status(409).json({ error: 'Only a failed variant can be retried.' });
    return;
  }

  logGenerationEvent('info', 'variant.retry', { jobId: job.id, variantId });
  result.status = 'generating';
  refreshJob(job);
  const stopHeartbeat = startHeartbeat(job);
  void runVariant(job, result).finally(stopHeartbeat);
  response.status(202).json(toSnapshot(job));
});

const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    response.status(413).json({ error: 'Image is too large. Maximum size is 10 MB.' });
    return;
  }
  response.status(400).json({
    error: error instanceof Error ? error.message : 'The request could not be processed.',
  });
};

app.use(errorHandler);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port.');
}

app.listen(port, '127.0.0.1', () => {
  const models = getModelConfig();
  console.log(`BoogieBots API listening on http://127.0.0.1:${port}`);
  console.log(
    `AI models: image=${models.imageModel} (quality ${models.imageQuality}, complexity ${models.imageComplexity}), svg author=${models.svgModel}`,
  );
});
