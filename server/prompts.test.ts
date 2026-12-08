import assert from 'node:assert/strict';
import test from 'node:test';
import { VARIANT_IDS } from '../shared/variants';
import { buildVariantPrompt } from './prompts';

test('every prompt asks for all important subjects and excludes only incidental ones', () => {
  for (const id of VARIANT_IDS) {
    const prompt = buildVariantPrompt(id);
    assert.match(prompt, /Include all of them/);
    assert.match(prompt, /Leave out only incidental ones/);
    assert.match(prompt, /Never merge features between different people/);
  }
});

test('every variant demands a faithful face; funny ones add props on top of it for every person', () => {
  for (const id of VARIANT_IDS) {
    assert.match(buildVariantPrompt(id), /Faithfully vectorize each included face/);
  }
  assert.doesNotMatch(buildVariantPrompt('regular'), /Apply the style below to every included person/);
  assert.match(buildVariantPrompt('cowboy'), /added on top of that faithful face/);
  assert.match(buildVariantPrompt('cowboy'), /Apply the style below to every included person/);
});

test('prompts stay generic instead of describing a specific photo', () => {
  for (const id of VARIANT_IDS) {
    assert.doesNotMatch(buildVariantPrompt(id), /\b(lady|woman|man|pickup|truck|standing|sitting)\b/i);
  }
});
