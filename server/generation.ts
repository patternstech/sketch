import OpenAI from 'openai';
import { toFile } from 'openai/uploads';
import { IMAGE_MODEL_PRICES, SVG_MODEL_PRICES, getModelConfig } from './config';
import { buildVariantPrompt } from './prompts';
import { normalizeVariantSvg } from './svg-variants';
import type { Variant } from '../shared/variants';
import type { VariantSvg } from '../shared/contracts';

// Models, quality, and complexity are configured in .env (see server/config.ts).
const IMAGE_SIZE = '1024x1536';
// One portrait took ~160s in testing; leave headroom for seven parallel requests.
const REQUEST_TIMEOUT_MS = 360_000;

export interface UploadedImage {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}

let client: OpenAI | undefined;

function getClient(): OpenAI {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error('Set OPENAI_API_KEY in the server environment before generating variants.');
  }

  client ??= new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: 0,
  });
  return client;
}

function logEvent(event: string, details: Record<string, unknown>): void {
  console.info(`[sketch-studio] ${JSON.stringify({
    timestamp: new Date().toISOString(),
    event,
    ...details,
  })}`);
}

const MAX_ATTEMPTS_FOR_INVALID_SVG = 2;

async function requestVariantSvg(
  image: UploadedImage,
  variant: Variant,
  jobId: string,
  attempt: number,
): Promise<string> {
  const startedAt = Date.now();
  const config = getModelConfig();
  logEvent('openai.request.started', {
    jobId,
    variantId: variant.id,
    attempt,
    model: config.imageModel,
    svgAuthorModel: config.svgModel,
    imageBytes: image.buffer.byteLength,
    mimeType: image.mimeType,
    size: IMAGE_SIZE,
    quality: config.imageQuality,
    complexity: config.imageComplexity,
    timeoutMs: REQUEST_TIMEOUT_MS,
  });

  const response = await getClient().images.edit({
    model: config.imageModel,
    image: await toFile(image.buffer, image.fileName, { type: image.mimeType }),
    prompt: buildVariantPrompt(variant.id),
    size: IMAGE_SIZE,
    quality: config.imageQuality,
    complexity: config.imageComplexity,
    output_format: 'svg',
    svg: { model: config.svgModel },
  });

  const encodedSvg = response.data?.[0]?.b64_json;
  const imageCost = response.usage
    ? (response.usage.input_tokens_details.image_tokens * IMAGE_MODEL_PRICES.imageInput +
        response.usage.input_tokens_details.text_tokens * IMAGE_MODEL_PRICES.textInput +
        response.usage.output_tokens * IMAGE_MODEL_PRICES.imageOutput) /
      1e6
    : 0;
  const svgPrices = SVG_MODEL_PRICES[config.svgModel];
  const authorCost =
    response.svg_usage && svgPrices
      ? (response.svg_usage.input_tokens * svgPrices.input +
          response.svg_usage.output_tokens * svgPrices.output) /
        1e6
      : undefined;
  logEvent('openai.response.received', {
    jobId,
    variantId: variant.id,
    durationMs: Date.now() - startedAt,
    estimatedCostUsd:
      authorCost === undefined ? undefined : Number((imageCost + authorCost).toFixed(4)),
    requestId: response._request_id ?? undefined,
    encodedSvgCharacters: encodedSvg?.length ?? 0,
    imageUsage: response.usage
      ? {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          totalTokens: response.usage.total_tokens,
        }
      : undefined,
    svgAuthoringUsage: response.svg_usage
      ? {
          model: response.svg_usage.model,
          inputTokens: response.svg_usage.input_tokens,
          outputTokens: response.svg_usage.output_tokens,
          reasoningTokens: response.svg_usage.reasoning_tokens,
          totalTokens: response.svg_usage.total_tokens,
        }
      : undefined,
  });
  if (!encodedSvg) {
    throw new Error('The image API returned no SVG data.');
  }

  return Buffer.from(encodedSvg, 'base64').toString('utf8');
}

// The model occasionally ignores the "stroke-only" rule and returns solid shapes. Retry once
// when the SVG itself is unusable; API errors and timeouts are not retried (they cost money).
export async function generateVariant(
  image: UploadedImage,
  variant: Variant,
  jobId: string,
): Promise<VariantSvg> {
  for (let attempt = 1; ; attempt += 1) {
    const svg = await requestVariantSvg(image, variant, jobId, attempt);
    try {
      return normalizeVariantSvg(svg, variant);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Invalid SVG';
      if (attempt >= MAX_ATTEMPTS_FOR_INVALID_SVG) {
        throw error;
      }
      logEvent('svg.invalid.retrying', { jobId, variantId: variant.id, attempt, reason });
    }
  }
}
