import { VARIANTS, type VariantId } from './variants';

export type JobStatus = 'queued' | 'generating' | 'complete' | 'failed';
export type JobPhase = 'queued' | 'validating' | 'waiting_for_ai' | 'complete' | 'failed';
export type VariantStatus = 'pending' | 'generating' | 'complete' | 'failed';

export interface VariantSvg {
  id: VariantId;
  title: string;
  svg: string;
}

export interface VariantResult {
  id: VariantId;
  status: VariantStatus;
  svg?: string;
  error?: string;
}

export interface JobSnapshot {
  id: string;
  status: JobStatus;
  phase: JobPhase;
  message: string;
  progress: number;
  createdAt: number;
  variants: VariantResult[];
  error?: string;
}

export function createPendingVariants(): VariantResult[] {
  return VARIANTS.map((variant) => ({ id: variant.id, status: 'pending' }));
}
