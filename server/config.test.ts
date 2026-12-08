import assert from 'node:assert/strict';
import test from 'node:test';
import { SVG_MODEL_PRICES, getModelConfig } from './config';

test('defaults to gpt-6.2-sol with low image quality and complexity', () => {
  const config = getModelConfig({});

  assert.equal(config.imageModel, 'gpt-image-2.6-sunburst');
  assert.equal(config.svgModel, 'gpt-6.2-sol');
  assert.equal(config.imageQuality, 'low');
  assert.equal(config.imageComplexity, 'low');
});

test('reads overrides from the environment and treats blank values as unset', () => {
  const config = getModelConfig({
    OPENAI_SVG_MODEL: ' gpt-6.2-astra ',
    OPENAI_IMAGE_QUALITY: 'high',
    OPENAI_IMAGE_COMPLEXITY: '',
  });

  assert.equal(config.svgModel, 'gpt-6.2-astra');
  assert.equal(config.imageQuality, 'high');
  assert.equal(config.imageComplexity, 'low');
});

test('rejects invalid values with a clear message', () => {
  assert.throws(() => getModelConfig({ OPENAI_IMAGE_QUALITY: 'ultra' }), /Invalid AI model settings/);
  assert.throws(() => getModelConfig({ OPENAI_SVG_MODEL: 'bad model!' }), /svgModel/);
});

test('every model suggested in .env.example has a price for cost estimates', () => {
  for (const model of ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terra', 'gpt-6-luna']) {
    assert.ok(SVG_MODEL_PRICES[model], `missing price for ${model}`);
  }
});
