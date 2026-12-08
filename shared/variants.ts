export const VARIANTS = [
  {
    id: 'regular',
    groupId: 'variant-regular',
    title: 'Classic line',
    description: 'A clean, timeless portrait outline.',
    category: 'regular',
    sample: 'classic',
  },
  {
    id: 'big-glasses',
    groupId: 'variant-big-glasses',
    title: 'Big glasses',
    description: 'Oversized frames and a cheeky brow.',
    category: 'funny',
    sample: 'glasses',
  },
  {
    id: 'tiny-crown',
    groupId: 'variant-tiny-crown',
    title: 'Tiny crown',
    description: 'A little crown, a very grand attitude.',
    category: 'funny',
    sample: 'crown',
  },
  {
    id: 'cowboy',
    groupId: 'variant-cowboy',
    title: 'Cowboy',
    description: 'A jaunty hat and curled moustache.',
    category: 'funny',
    sample: 'cowboy',
  },
  {
    id: 'superhero',
    groupId: 'variant-superhero',
    title: 'Superhero',
    description: 'A comic mask and a little cape.',
    category: 'funny',
    sample: 'hero',
  },
  {
    id: 'chef',
    groupId: 'variant-chef',
    title: 'Chef',
    description: 'A tall chef hat and puzzled grin.',
    category: 'funny',
    sample: 'chef',
  },
  {
    id: 'party',
    groupId: 'variant-party',
    title: 'Party time',
    description: 'A party hat, bow tie, and big smile.',
    category: 'funny',
    sample: 'party',
  },
] as const;

export type Variant = (typeof VARIANTS)[number];
export type VariantId = Variant['id'];
export type VariantCategory = Variant['category'];

export const VARIANT_IDS = VARIANTS.map(({ id }) => id) as VariantId[];

export function isVariantId(value: string): value is VariantId {
  return VARIANT_IDS.includes(value as VariantId);
}
