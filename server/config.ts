import { z } from 'zod';

// USD per 1M tokens (input / output), from OpenAI's published pricing.
// Only used for the cost estimates in server logs; unknown models simply log no estimate.
export const SVG_MODEL_PRICES: Record<string, { input: number; output: number }> = {
  'gpt-6.2-astra': { input: 8, output: 40 },
  'gpt-6.2-sol': { input: 2, output: 10 },
  'gpt-6.1-terra': { input: 1, output: 5 },
  'gpt-6-luna': { input: 0.1, output: 0.5 },
};

export const IMAGE_MODEL_PRICES = { imageInput: 8, textInput: 5, imageOutput: 30 };

const modelName = z
  .string()
  .trim()
  .regex(/^[a-z0-9][a-z0-9._-]*$/i, 'must be a model name such as gpt-6.2-sol');
const level = z.enum(['low', 'medium', 'high']);

const configSchema = z.object({
  imageModel: modelName.default('gpt-image-2.6-sunburst'),
  svgModel: modelName.default('gpt-6.2-sol'),
  imageQuality: level.default('low'),
  imageComplexity: level.default('low'),
});

export type ModelConfig = z.infer<typeof configSchema>;

let cached: ModelConfig | undefined;

// Read lazily so dotenv has loaded .env before the first call.
export function getModelConfig(env: NodeJS.ProcessEnv = process.env): ModelConfig {
  if (env === process.env && cached) {
    return cached;
  }

  const blankToUndefined = (value: string | undefined) => value?.trim() || undefined;
  const parsed = configSchema.safeParse({
    imageModel: blankToUndefined(env.OPENAI_IMAGE_MODEL),
    svgModel: blankToUndefined(env.OPENAI_SVG_MODEL),
    imageQuality: blankToUndefined(env.OPENAI_IMAGE_QUALITY),
    imageComplexity: blankToUndefined(env.OPENAI_IMAGE_COMPLEXITY),
  });
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid AI model settings in .env (${problems}).`);
  }

  if (env === process.env) {
    cached = parsed.data;
  }
  return parsed.data;
}
