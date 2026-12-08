import type { VariantId } from '../shared/variants';

const VARIANT_INSTRUCTIONS: Record<VariantId, string> = {
  regular:
    'Faithfully vectorize the source face as closely as possible, preserving its features and expression. Use clean contours and restrained facial detail. Add no costume or props.',
  'big-glasses':
    'Add comically oversized round glasses and one playfully raised eyebrow.',
  'tiny-crown':
    'Add a tiny, slightly crooked crown and a proud, amused expression.',
  cowboy:
    'Add a jaunty cowboy hat and a small curled moustache.',
  superhero:
    'Add a simple superhero eye mask and a short cape visible at the shoulders.',
  chef:
    'Add an oversized chef hat and a gently puzzled expression.',
  party:
    'Add a small party hat, a bow tie, and a joyful grin.',
};

const SUBJECT_SELECTION =
  "First infer the primary subject from the image's composition and visual emphasis, favoring a clearly prominent, foreground, central, or sharply focused person. If several people appear, depict only the primary person and exclude secondary or background people; never combine features from different people. Omit irrelevant background details. Preserve the selected subject's recognizable identity, hairstyle, pose, and clothing.";

const CLASSIC_FIDELITY =
  'Faithfully vectorize the source face as closely as possible. Preserve its facial shape, proportions, eyes, eyebrows, nose, mouth, ears, and expression; do not beautify, idealize, symmetrize, or reinterpret those features.';

const OUTPUT_RULES =
  'Return a single SVG with one centered bust portrait and generous empty margins. Every path must include explicit d, fill="none", and stroke="#111827" attributes. Use simple, smooth, black, unfilled stroke paths only, suitable for a pen plotter. Keep the drawing economical: favor fewer, longer, smooth strokes over many tiny segments. Do not draw a background, text, labels, borders, hatching, filled regions, embedded raster images, gradients, filters, masks, or shadows.';

export function buildVariantPrompt(variantId: VariantId): string {
  const isClassic = variantId === 'regular';
  const treatment = isClassic
    ? CLASSIC_FIDELITY
    : 'Keep the subject recognizable, but playful changes to expression and facial details, accessories, and costumes are allowed.';

  return [
    'Create one SVG bust portrait based on the input photo.',
    SUBJECT_SELECTION,
    treatment,
    `Style for this version: ${VARIANT_INSTRUCTIONS[variantId]}`,
    OUTPUT_RULES,
  ].join('\n\n');
}
