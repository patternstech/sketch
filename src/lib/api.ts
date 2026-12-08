import type { JobSnapshot } from '../../shared/contracts';

interface CreatedJob {
  jobId: string;
  createdAt: number;
}

interface ApiErrorResponse {
  error?: string;
}

function isApiErrorResponse(body: unknown): body is ApiErrorResponse {
  return (
    typeof body === 'object' &&
    body !== null &&
    'error' in body &&
    typeof body.error === 'string'
  );
}

async function readJson<T>(response: Response): Promise<T> {
  const body: unknown = await response.json();
  if (!response.ok) {
    const message = isApiErrorResponse(body)
      ? body.error
      : `Request failed with status ${response.status}.`;
    throw new Error(message);
  }
  return body as T;
}

export async function createGeneration(file: File): Promise<CreatedJob> {
  const formData = new FormData();
  formData.append('image', file, file.name);
  const response = await fetch('/api/jobs', { method: 'POST', body: formData });
  return readJson<CreatedJob>(response);
}

export async function getGeneration(jobId: string): Promise<JobSnapshot> {
  const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`);
  return readJson<JobSnapshot>(response);
}

export async function retryVariant(jobId: string, variantId: string): Promise<JobSnapshot> {
  const response = await fetch(
    `/api/jobs/${encodeURIComponent(jobId)}/variants/${encodeURIComponent(variantId)}/retry`,
    { method: 'POST' },
  );
  return readJson<JobSnapshot>(response);
}

export async function getApiHealth(): Promise<{ apiReady: boolean }> {
  const response = await fetch('/api/health');
  return readJson<{ apiReady: boolean }>(response);
}
