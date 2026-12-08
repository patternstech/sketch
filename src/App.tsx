import { useEffect, useRef, useState, type DragEvent, type ChangeEvent } from 'react';
import {
  Bot,
  Check,
  CircleAlert,
  Download,
  Loader2,
  Maximize2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  WandSparkles,
  X,
} from 'lucide-react';
import { VARIANTS, type VariantCategory, type VariantId } from '../shared/variants';
import { createPendingVariants, type JobSnapshot, type VariantResult, type VariantSvg } from '../shared/contracts';
import { GenericVariantArt } from './components/GenericVariantArt';
import { createGeneration, getApiHealth, getGeneration, retryVariant } from './lib/api';

type VariantFilter = 'all' | VariantCategory;

const FILTERS: { id: VariantFilter; label: string }[] = [
  { id: 'all', label: 'All 7' },
  { id: 'regular', label: 'Classic' },
  { id: 'funny', label: 'Funny' },
];

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function isTerminalJob(job: JobSnapshot): boolean {
  return job.status === 'complete' || job.status === 'failed';
}

function getSvgPreviewUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function formatElapsed(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return minutes > 0 ? `${minutes}m ${remainingSeconds}s` : `${remainingSeconds}s`;
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [job, setJob] = useState<JobSnapshot | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<VariantId>('regular');
  const [viewingVariantId, setViewingVariantId] = useState<VariantId | null>(null);
  const [filter, setFilter] = useState<VariantFilter>('all');
  const [apiReady, setApiReady] = useState<boolean | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const viewerCloseButtonRef = useRef<HTMLButtonElement>(null);
  const lastLoggedJobEventRef = useRef<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }

    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    let active = true;
    void getApiHealth()
      .then(({ apiReady: ready }) => {
        if (active) {
          setApiReady(ready);
        }
      })
      .catch(() => {
        if (active) {
          setApiReady(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!job || isTerminalJob(job)) {
      return;
    }

    const timer = window.setTimeout(() => {
      void getGeneration(job.id)
        .then(setJob)
        .catch((error: unknown) => {
          const message = getErrorMessage(error);
          console.error('[Sketch Studio] Could not read generation status.', {
            jobId: job.id,
            error: message,
          });
          setJob((current) =>
            current
              ? { ...current, status: 'failed', phase: 'failed', message, error: message }
              : current,
          );
        });
    }, 1400);

    return () => window.clearTimeout(timer);
  }, [job]);

  useEffect(() => {
    if (!job || isTerminalJob(job)) {
      return;
    }

    const updateElapsed = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - job.createdAt) / 1000)));
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.createdAt, job?.status]);

  useEffect(() => {
    if (!job) {
      return;
    }

    const readyCount = job.variants.filter((variant) => variant.status === 'complete').length;
    const failedCount = job.variants.filter((variant) => variant.status === 'failed').length;
    const eventKey = `${job.id}:${job.status}:${job.phase}:${readyCount}:${failedCount}`;
    if (lastLoggedJobEventRef.current === eventKey) {
      return;
    }
    lastLoggedJobEventRef.current = eventKey;

    const details = {
      jobId: job.id,
      status: job.status,
      phase: job.phase,
      progress: job.progress,
      ready: readyCount,
      failed: failedCount,
      variants: Object.fromEntries(job.variants.map((variant) => [variant.id, variant.status])),
      elapsedMs: Date.now() - job.createdAt,
      message: job.message,
    };
    if (job.status === 'failed') {
      console.error('[Sketch Studio] Generation failed.', { ...details, error: job.error });
    } else {
      console.info('[Sketch Studio] Generation update.', details);
    }
  }, [job]);

  useEffect(() => {
    if (!job || job.phase !== 'waiting_for_ai') {
      return;
    }

    const timer = window.setInterval(() => {
      console.info('[Sketch Studio] Still waiting for the AI response.', {
        jobId: job.id,
        elapsedMs: Date.now() - job.createdAt,
      });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.phase, job?.createdAt]);

  useEffect(() => {
    if (!viewingVariantId) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setViewingVariantId(null);
      }
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    viewerCloseButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [viewingVariantId]);

  const resultsById = new Map<VariantId, VariantSvg>();
  const entriesById = new Map<VariantId, VariantResult>();
  for (const entry of job?.variants ?? []) {
    entriesById.set(entry.id, entry);
    const meta = VARIANTS.find((variant) => variant.id === entry.id);
    if (meta && entry.status === 'complete' && entry.svg) {
      resultsById.set(entry.id, { id: entry.id, title: meta.title, svg: entry.svg });
    }
  }
  const hasSettledVariant = (job?.variants ?? []).some(
    (entry) => entry.status === 'complete' || entry.status === 'failed',
  );
  const viewingVariant = viewingVariantId
    ? VARIANTS.find((variant) => variant.id === viewingVariantId) ?? null
    : null;
  const viewingResult = viewingVariant ? resultsById.get(viewingVariant.id) : undefined;
  const selectedVariant = VARIANTS.find((variant) => variant.id === selectedVariantId) ?? VARIANTS[0];
  const selectedResult = resultsById.get(selectedVariantId);
  const isGenerating = Boolean(job && !isTerminalJob(job));
  const visibleVariants = VARIANTS.filter((variant) => {
    return filter === 'all' || variant.category === filter;
  });

  function chooseFile(candidate: File | undefined): void {
    if (!candidate) {
      return;
    }
    if (!ACCEPTED_TYPES.has(candidate.type)) {
      setPageError('Choose a PNG, JPEG, or WebP image.');
      return;
    }
    if (candidate.size > MAX_FILE_SIZE) {
      setPageError('That image is too large. Choose a file under 10 MB.');
      return;
    }

    setPageError(null);
    setNotice(null);
    setJob(null);
    setViewingVariantId(null);
    setSelectedVariantId('regular');
    setFile(candidate);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>): void {
    chooseFile(event.currentTarget.files?.[0]);
    event.currentTarget.value = '';
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>): void {
    event.preventDefault();
    setIsDragging(false);
    chooseFile(event.dataTransfer.files[0]);
  }

  async function handleGenerate(): Promise<void> {
    if (!file || isSubmitting || isGenerating) {
      return;
    }

    setPageError(null);
    setNotice(null);
    setIsSubmitting(true);
    setJob(null);
    try {
      const created = await createGeneration(file);
      setJob({
        id: created.jobId,
        status: 'queued',
        phase: 'queued',
        message: 'Image received. Starting generation…',
        progress: 5,
        createdAt: created.createdAt,
        variants: createPendingVariants(),
      });
    } catch (error) {
      const message = getErrorMessage(error);
      console.error('[Sketch Studio] Could not start generation.', { error: message });
      setPageError(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRetryVariant(variantId: VariantId): Promise<void> {
    if (!job) {
      return;
    }

    setPageError(null);
    setNotice(null);
    try {
      setJob(await retryVariant(job.id, variantId));
    } catch (error) {
      const message = getErrorMessage(error);
      console.error('[Sketch Studio] Could not retry variant.', { jobId: job.id, variantId, error: message });
      setPageError(message);
    }
  }

  function downloadVariantSvg(variantId: VariantId): void {
    const variant = VARIANTS.find((item) => item.id === variantId);
    const result = resultsById.get(variantId);
    if (!variant || !result) {
      return;
    }

    const blob = new Blob([result.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `boogiebots-${variant.id}.svg`;
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
      anchor.remove();
      URL.revokeObjectURL(url);
    }, 1000);
    setNotice(`${variant.title} SVG downloaded and ready for the bot workflow.`);
  }

  function downloadSelectedSvg(): void {
    downloadVariantSvg(selectedVariantId);
  }

  function selectVariant(variantId: VariantId): void {
    setSelectedVariantId(variantId);
    setNotice(null);
  }

  function handleClearFile(): void {
    setFile(null);
    setJob(null);
    setViewingVariantId(null);
    setPageError(null);
    setNotice(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  const progressLabel = job?.message ?? 'Preparing your vector choices…';

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="BoogieBots Sketch Studio home">
          <img src="/boogiebots-logo.png" alt="BoogieBots.AI" />
          <span className="brand-divider" />
          <span className="brand-product">SKETCH STUDIO</span>
        </a>
        <div className="topbar-right">
          <span className={`service-status ${apiReady ? 'is-ready' : ''}`}>
            <span className="status-dot" />
            {apiReady === null ? 'Checking AI' : apiReady ? 'AI ready' : 'Add API key'}
          </span>
          <span className="local-pill">
            <ShieldCheck size={15} strokeWidth={2.2} />
            Local workspace
          </span>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="eyebrow-star"><Sparkles size={14} /></span>
              BOOGIEBOTS SKETCH STUDIO
            </div>
            <h1>
              One photo.
              <span> Seven ways to boogie.</span>
            </h1>
            <p>
              Make a clean plotter portrait and six playful remixes in one go. Pick
              your favorite vector when they are ready.
            </p>
          </div>
          <div className="hero-badge" aria-label="Seven AI drawings run in parallel">
            <div className="hero-badge-icon"><WandSparkles size={21} /></div>
            <div>
              <strong>7 in parallel</strong>
              <span>7 vector options</span>
            </div>
            <div className="badge-orbit orbit-one" />
            <div className="badge-orbit orbit-two" />
          </div>
        </section>

        <section className="workbench" aria-label="Portrait sketch workflow">
          <aside className="upload-column">
            <div className="panel upload-panel">
              <div className="panel-heading">
                <span className="step-badge">01</span>
                <div>
                  <h2>Upload a photo</h2>
                  <p>Start with a clear face or portrait.</p>
                </div>
              </div>

              <label
                className={`dropzone ${isDragging ? 'is-dragging' : ''} ${file ? 'has-file' : ''}`}
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
              >
                <input
                  ref={fileInputRef}
                  className="file-input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  aria-label="Upload a PNG, JPEG, or WebP image"
                  onChange={handleFileChange}
                />
                {previewUrl ? (
                  <div className="uploaded-preview">
                    <img src={previewUrl} alt="Your selected portrait" />
                    <span className="replace-overlay">
                      <Upload size={17} />
                      Replace image
                    </span>
                  </div>
                ) : (
                  <div className="dropzone-empty">
                    <span className="upload-orbit">
                      <Upload size={21} />
                    </span>
                    <strong>Drop your portrait here</strong>
                    <span>or <span className="browse-link">browse files</span></span>
                    <span className="file-hint">PNG, JPG or WebP · up to 10 MB</span>
                  </div>
                )}
              </label>

              {file && (
                <div className="file-row">
                  <div className="file-icon"><Upload size={15} /></div>
                  <div className="file-copy">
                    <strong title={file.name}>{file.name}</strong>
                    <span>{(file.size / (1024 * 1024)).toFixed(1)} MB · ready</span>
                  </div>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label="Remove uploaded image"
                    onClick={handleClearFile}
                  >
                    <X size={17} />
                  </button>
                </div>
              )}

              <div className="generation-note">
                <span className="note-icon"><Sparkles size={15} /></span>
                <p><strong>Seven versions, drawn in parallel.</strong> Each one appears as soon as it is ready.</p>
              </div>

              <button
                className="primary-button generate-button"
                type="button"
                disabled={!file || isSubmitting || isGenerating || apiReady === false}
                onClick={() => void handleGenerate()}
              >
                {isSubmitting || isGenerating ? (
                  <>
                    <Loader2 className="spin" size={18} />
                    Making your set…
                  </>
                ) : (
                  <>
                    <WandSparkles size={18} />
                    Generate all 7
                  </>
                )}
              </button>

              {apiReady === false && (
                <p className="setup-hint">
                  Add <code>OPENAI_API_KEY</code> to the local server environment to enable generation.
                </p>
              )}

              {file && (
                <button className="text-button clear-button" type="button" onClick={handleClearFile}>
                  <RotateCcw size={14} />
                  Start over
                </button>
              )}
            </div>

            <div className="privacy-card">
              <span className="privacy-icon"><ShieldCheck size={17} /></span>
              <p>
                Your photo is sent to OpenAI for generation. The API key stays on
                this local server.
              </p>
            </div>
          </aside>

          <section className="panel results-panel" aria-labelledby="results-title">
            <div className="results-heading">
              <div className="panel-heading">
                <span className="step-badge step-badge-cyan">02</span>
                <div>
                  <h2 id="results-title">Pick your vector</h2>
                  <p>
                    {resultsById.size === 0
                      ? 'Generic previews — your photo is not used here.'
                      : isGenerating
                        ? 'Versions appear here as they finish.'
                        : 'Choose one version for the bot.'}
                  </p>
                </div>
              </div>
              <div className="filter-picker" role="group" aria-label="Filter variant previews">
                {FILTERS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={filter === option.id ? 'is-active' : ''}
                    aria-pressed={filter === option.id}
                    onClick={() => setFilter(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {isGenerating && (
              <div className="progress-card" role="status" aria-live="polite">
                <div className="progress-spinner"><Loader2 className="spin" size={20} /></div>
                <div className="progress-copy">
                  <strong>{progressLabel}</strong>
                  <span>
                    Each version is drawn by its own AI request, so they finish one by one. A
                    single portrait usually takes 2–3 minutes.
                  </span>
                </div>
                <div className="progress-meta">
                  <span aria-live="off">Elapsed: {formatElapsed(elapsedSeconds)}</span>
                  <span>Job: {job?.id.slice(0, 8)}</span>
                </div>
                <div
                  className={`progress-track ${hasSettledVariant ? '' : 'is-indeterminate'}`}
                  role="progressbar"
                  aria-label="Generation progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={hasSettledVariant ? job?.progress ?? 5 : undefined}
                >
                  <span
                    style={hasSettledVariant ? { width: `${job?.progress ?? 5}%` } : undefined}
                  />
                </div>
                <small className="progress-help">
                  Live diagnostics are in the browser console and the API server terminal.
                </small>
              </div>
            )}

            {(pageError || job?.status === 'failed') && (
              <div className="alert-card" role="alert">
                <CircleAlert size={18} />
                <div className="alert-copy">
                  <span>{pageError ?? job?.error}</span>
                  {job?.status === 'failed' && (
                    <small>
                      See the browser console and API server terminal for technical details. Job:{' '}
                      {job.id.slice(0, 8)}
                    </small>
                  )}
                </div>
              </div>
            )}

            {notice && (
              <div className="success-card" role="status">
                <Check size={17} />
                <span>{notice}</span>
              </div>
            )}

            <div className="variant-grid" aria-live="polite">
              {visibleVariants.map((variant) => {
                const result = resultsById.get(variant.id);
                const entry = entriesById.get(variant.id);
                const isDrawing = entry?.status === 'generating';
                const isFailed = entry?.status === 'failed';
                const isSelected = selectedVariantId === variant.id;
                return (
                  <article
                    key={variant.id}
                    className={`variant-card ${isSelected ? 'is-selected' : ''} ${result ? 'has-result' : ''} ${isFailed ? 'has-error' : ''}`}
                  >
                    <button
                      className={`variant-preview-button ${result ? 'is-expandable' : ''}`}
                      type="button"
                      aria-label={result ? `Open ${variant.title} SVG full size` : `Select ${variant.title} sample preview`}
                      aria-haspopup={result ? 'dialog' : undefined}
                      onClick={() => {
                        selectVariant(variant.id);
                        if (result) {
                          setViewingVariantId(variant.id);
                        }
                      }}
                    >
                      <span className="variant-art-wrap">
                        {result ? (
                          <img
                            className="generated-art"
                            src={getSvgPreviewUrl(result.svg)}
                            alt=""
                          />
                        ) : (
                          <GenericVariantArt variant={variant} />
                        )}
                        {(isDrawing || isFailed) && (
                          <span className={`variant-overlay ${isFailed ? 'is-failed' : ''}`}>
                            {isFailed ? (
                              <CircleAlert size={18} />
                            ) : (
                              <Loader2 className="spin" size={18} />
                            )}
                            {isFailed ? 'Failed' : 'Drawing…'}
                          </span>
                        )}
                        <span className="selection-check" aria-hidden="true">
                          <Check size={15} strokeWidth={3} />
                        </span>
                        {result && (
                          <span className="preview-open-indicator" aria-hidden="true">
                            <Maximize2 size={13} />
                            View
                          </span>
                        )}
                      </span>
                    </button>
                    <button
                      className="variant-select-button"
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`Select ${variant.title}`}
                      onClick={() => selectVariant(variant.id)}
                    >
                      <span className="variant-details">
                        <span className="variant-title-row">
                          <strong>{variant.title}</strong>
                          <span className={`variant-tag ${variant.category}`}>
                            {variant.category === 'regular' ? 'Classic' : 'Funny'}
                          </span>
                        </span>
                        <span className="variant-description">{variant.description}</span>
                        <span className={`variant-status ${result ? 'ready' : ''} ${isFailed ? 'failed' : ''}`}>
                          <span className="mini-status-dot" />
                          {result
                            ? 'SVG ready'
                            : isFailed
                              ? 'Failed'
                              : isDrawing
                                ? 'Drawing…'
                                : 'Sample preview'}
                        </span>
                      </span>
                    </button>
                    {isFailed && (
                      <div className="variant-error">
                        <span>{entry?.error}</span>
                        <button
                          className="retry-button"
                          type="button"
                          onClick={() => void handleRetryVariant(variant.id)}
                        >
                          <RefreshCw size={13} />
                          Retry
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            <div className="bot-handoff">
              <div className="bot-handoff-copy">
                <span className="bot-icon"><Bot size={19} /></span>
                <div>
                  <strong>{selectedResult ? `${selectedVariant.title} is selected` : 'Your bot pick will appear here'}</strong>
                  <span>
                    {selectedResult
                      ? 'The selected SVG is isolated and ready to export.'
                      : 'Generate the set, then choose one vector.'}
                  </span>
                </div>
              </div>
              <div className="bot-actions">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={!selectedResult}
                  onClick={downloadSelectedSvg}
                >
                  <Download size={16} />
                  Export SVG
                </button>
                <button
                  className="primary-button send-button"
                  type="button"
                  disabled
                  title="DexArm serial and G-code transport will be enabled after workspace calibration."
                >
                  <Bot size={17} />
                  Send to bot
                </button>
              </div>
            </div>
            <p className="bot-setup-hint">
              DexArm serial/G-code connection and drawing-area calibration are the next integration step.
            </p>
          </section>
        </section>

        <footer className="footer">
          <span>Made for pen plotters, powered by BoogieBots.</span>
          <span className="footer-dots" aria-hidden="true"><i /><i /><i /></span>
          <span>One page · Seven selectable vectors</span>
        </footer>
      </main>
      {viewingVariant && viewingResult && (
        <div
          className="viewer-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setViewingVariantId(null);
            }
          }}
        >
          <section
            className="svg-viewer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="svg-viewer-title"
          >
            <header className="viewer-header">
              <div className="viewer-heading">
                <span>Full-size vector preview</span>
                <h2 id="svg-viewer-title">{viewingVariant.title}</h2>
              </div>
              <button
                ref={viewerCloseButtonRef}
                className="viewer-close-button"
                type="button"
                aria-label="Close SVG preview"
                onClick={() => setViewingVariantId(null)}
              >
                <X size={19} />
              </button>
            </header>
            <div className="viewer-image-stage">
              <img
                className="viewer-art"
                src={getSvgPreviewUrl(viewingResult.svg)}
                alt={`${viewingVariant.title} full-size SVG`}
              />
            </div>
            <footer className="viewer-footer">
              <span>SVG vector · 384 × 512</span>
              <button
                className="primary-button viewer-save-button"
                type="button"
                onClick={() => downloadVariantSvg(viewingVariant.id)}
              >
                <Download size={16} />
                Save SVG
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
