import assert from 'node:assert/strict';
import test from 'node:test';
import { VARIANTS } from '../shared/variants';
import { normalizeVariantSvg } from './svg-variants';

const variant = VARIANTS[0];
const wrap = (body: string, attributes = 'viewBox="0 0 1024 1536"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}>${body}</svg>`;
const strokePath = '<path d="M10 10 L20 20" fill="none" stroke="#111827"/>';

test('wraps one generated portrait as a standalone SVG and keeps its viewBox', () => {
  const result = normalizeVariantSvg(wrap(strokePath), variant);

  assert.equal(result.id, 'regular');
  assert.match(result.svg, /viewBox="0 0 1024 1536"/);
  assert.match(result.svg, /width="1024" height="1536"/);
  assert.match(result.svg, /id="variant-regular"/);
});

test('falls back to a default viewBox when the model omits or mangles it', () => {
  const result = normalizeVariantSvg(wrap(strokePath, 'viewBox="bad"'), variant);

  assert.match(result.svg, /viewBox="0 0 1024 1536"/);
});

test('drops background rectangles and descriptive elements', () => {
  const result = normalizeVariantSvg(
    wrap(`<title>Portrait</title><rect width="1024" height="1536" fill="#fff"/>${strokePath}`),
    variant,
  );

  assert.doesNotMatch(result.svg, /<rect|<title/);
  assert.match(result.svg, /<path/);
});

test('converts filled paths into unfilled plotter strokes', () => {
  const result = normalizeVariantSvg(wrap(strokePath.replace('fill="none"', 'fill="#000"')), variant);

  assert.match(result.svg, /fill="none"/);
  assert.match(result.svg, /stroke="#111827"/);
});

test('overrides inline fill styles without discarding other stroke styling', () => {
  const result = normalizeVariantSvg(
    wrap(strokePath.replace('fill="none"', 'fill="#000" style="fill:#000; stroke-width:2"')),
    variant,
  );

  assert.match(result.svg, /fill="none"/);
  assert.match(result.svg, /style="fill: none; stroke-width:2"/);
});

test('rejects raster images, empty drawings, and unsafe attributes', () => {
  assert.throws(
    () => normalizeVariantSvg(wrap('<image href="data:image/png;base64,AAAA"/>'), variant),
    /Unsupported SVG element "image"/,
  );
  assert.throws(() => normalizeVariantSvg(wrap(''), variant), /did not contain any SVG paths/);
  assert.throws(
    () => normalizeVariantSvg(wrap(strokePath.replace('fill="none"', 'onclick="x()"')), variant),
    /unsafe attribute/,
  );
});
