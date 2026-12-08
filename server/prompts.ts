import type { VariantId } from '../shared/variants';

const VARIANT_INSTRUCTIONS: Record<VariantId, string> = {
  regular:
    'Faithfully vectorize each source face as closely as possible, preserving its features and expression. Use clean contours and restrained facial detail. Add no costume or props.',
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
  "First identify the important subjects of the photo from its composition and visual emphasis: the people or other main subjects it is clearly about, such as everyone in a couple, family, or group of friends who is prominent, in the foreground, centered, or in focus. Include all of them, keeping their relative positions, poses, and any overlap as in the photo. Leave out only incidental ones: distant, tiny, blurred, mostly cut off, or passers-by. If there is a crowd, include only the few (at most four) most prominent. Never merge features between different people. Omit irrelevant background details. Preserve each included subject's recognizable identity, hairstyle, pose, and clothing.";

const FACE_FIDELITY =
  'Faithfully vectorize each included face as closely as possible. Preserve its facial shape, proportions, eyes, eyebrows, nose, mouth, ears, and expression; do not beautify, idealize, symmetrize, caricature, or reinterpret those features.';

const FUNNY_TREATMENT =
  'The face must still look like the same real person, drawn as faithfully as in a plain line portrait. The playful style below is added on top of that faithful face: add the accessories, costume, and requested face details (such as glasses or a moustache), and shift the expression only subtly through the mouth and eyebrows, without changing the underlying face shape, proportions, or features. Apply the style below to every included person.';

const OUTPUT_RULES =
  'Return a single SVG with one centered composition of the included subjects as bust portraits, all fully inside the frame with generous empty margins. Every path must include explicit d, fill="none", and stroke="#111827" attributes. Use simple, smooth, black, unfilled stroke paths only, suitable for a pen plotter. Keep the drawing economical: favor fewer, longer, smooth strokes over many tiny segments. Do not draw a background, text, labels, borders, hatching, filled regions, embedded raster images, gradients, filters, masks, or shadows.';

export function buildVariantPrompt(variantId: VariantId): string {
  const treatment = variantId === 'regular' ? FACE_FIDELITY : `${FACE_FIDELITY} ${FUNNY_TREATMENT}`;

  return [
    'Create one SVG artwork of the important subjects in the input photo.',
    SUBJECT_SELECTION,
    treatment,
    `Style for this version: ${VARIANT_INSTRUCTIONS[variantId]}`,
    OUTPUT_RULES,
  ].join('\n\n');
}
