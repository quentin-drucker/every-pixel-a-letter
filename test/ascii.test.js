import test from 'node:test';
import assert from 'node:assert/strict';
import { SUB_X, SUB_Y, SUBS, gridFor, pickInks, makeMatcher, convert, toText } from '../src/ascii.js';

// Toy alphabet: blank, light dot, top bar, bottom bar, left bar, right bar, solid.
const chars = [' ', '.', '"', '_', '[', ']', '#'];
const coverage = new Float32Array([
  [0, 0, 0, 0, 0, 0], [0.2, 0.2, 0.2, 0.2, 0.2, 0.2], [0.6, 0.6, 0, 0, 0, 0], [0, 0, 0, 0, 0.6, 0.6],
  [0.6, 0, 0.6, 0, 0.6, 0], [0, 0.6, 0, 0.6, 0, 0.6], [0.6, 0.6, 0.6, 0.6, 0.6, 0.6],
].flat());
const matcher = makeMatcher(coverage);

function picture(cols, rows, color) {
  const w = cols * SUB_X, h = rows * SUB_Y;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...color(x / w, y / h), 255], (y * w + x) * 4);
  return { data, cols, rows };
}

test('the grid keeps the photo in proportion', () => {
  assert.deepEqual(gridFor(1000, 1000, 100), { cols: 100, rows: 60 });
  assert.equal(gridFor(4000, 10, 24).rows, 1);
});

test('dark prints heavy on white paper and blank on black paper', () => {
  const p = picture(4, 1, (x) => (x < 0.5 ? [0, 0, 0] : [255, 255, 255]));
  assert.equal(toText(convert(p, matcher, { paper: 'white' }), chars), '##');
  assert.equal(toText(convert(p, matcher, { paper: 'black' }), chars), '  ##');
});

test('letters follow the shape of an edge, not only its darkness', () => {
  const left = picture(1, 1, (x) => (x < 0.5 ? [0, 0, 0] : [255, 255, 255]));
  const bottom = picture(1, 1, (x, y) => (y > 0.6 ? [0, 0, 0] : [255, 255, 255]));
  assert.equal(toText(convert(left, matcher, { paper: 'white' }), chars), '[');
  assert.equal(toText(convert(bottom, matcher, { paper: 'white' }), chars), '_');
});

test('two inks for a red and blue picture are a red and a blue', () => {
  const p = picture(20, 10, (x) => (x < 0.5 ? [210, 40, 40] : [40, 60, 210]));
  const inks = pickInks(p.data, 2, 'white');
  assert.equal(inks.length, 2);
  assert.ok(inks.some(([r, , b]) => r > b + 100), `no red in ${JSON.stringify(inks)}`);
  assert.ok(inks.some(([r, , b]) => b > r + 100), `no blue in ${JSON.stringify(inks)}`);
  const out = convert(p, matcher, { paper: 'white', inks });
  assert.deepEqual([...out.used], [100, 100]);
  for (let i = 0; i < out.fg.length; i += 4) {
    assert.ok(inks.some((I) => I.every((v, c) => v === out.fg[i + c])), 'printed a color that is not an ink');
  }
});

test('full color with soaked paper averages to the photo, on every paper', () => {
  const p = picture(40, 20, (x, y) => [x * 255, y * 255, 140]);
  for (const paper of ['striped', 'white', 'black']) {
    const { fg, bg } = convert(p, matcher, { paper, bleed: 1 });
    let err = 0;
    for (let c = 0; c < 800; c++) {
      const cov = matcher.avg[fg[c * 4 + 3]];
      const x = (c % 40 + 0.5) / 40, y = (Math.floor(c / 40) + 0.5) / 20;
      const want = [x * 255, y * 255, 140];
      for (let ch = 0; ch < 3; ch++) err += Math.abs(fg[c * 4 + ch] * cov + bg[c * 4 + ch] * (1 - cov) - want[ch]) / 2400;
    }
    assert.ok(err < 8, `${paper}: average error ${err.toFixed(1)} of 255`);
  }
});

test('flat, single-pixel and 32-ink pictures do not break anything', () => {
  for (const v of [0, 128, 255]) {
    const p = picture(5, 3, () => [v, v, v]);
    for (const n of [1, 2, 32]) {
      const inks = pickInks(p.data, n, 'striped');
      assert.equal(inks.length, n);
      assert.ok(inks.flat().every((c) => c >= 0 && c <= 255));
      convert(p, matcher, { inks });
    }
  }
  assert.equal(toText(convert(picture(5, 3, () => [255, 255, 255]), matcher, { paper: 'white' }), chars).trim(), '');
});

test('the largest grid converts quickly enough to drag a slider', () => {
  const p = picture(500, 300, (x, y) => [x * 255, y * 255, (x * 9000) % 255]);
  convert(p, matcher, {});
  const t = performance.now();
  convert(p, matcher, {});
  assert.ok(performance.now() - t < 400);
  assert.equal(SUBS, 6);
});

test('recoloring an ink repaints its letters and moves none of them', () => {
  const p = picture(20, 10, (x) => (x < 0.5 ? [210, 40, 40] : [40, 60, 210]));
  const inks = pickInks(p.data, 2, 'white');
  const before = convert(p, matcher, { paper: 'white', inks });
  const after = convert(p, matcher, { paper: 'white', inks, paint: [[0, 255, 0], inks[1]] });
  assert.deepEqual(after.used, before.used);
  let green = 0;
  for (let i = 0; i < after.fg.length; i += 4) {
    assert.equal(after.fg[i + 3], before.fg[i + 3]);
    if (after.fg[i + 1] === 255 && after.fg[i] === 0) green++;
  }
  assert.equal(green, 100);
});

// Mid-tones only: the brightest colors are limited by the ink itself, which cannot be lighter than white.
test('a smooth ramp stays smooth, though letters only come in a few weights', () => {
  const weights = [0, 0.07, 0.12, 0.18, 0.24, 0.27, 0.35, 0.4]; // about what a real typeface offers
  const matcher = makeMatcher(new Float32Array(weights.flatMap((w) => Array(SUBS).fill(w))));
  const p = picture(120, 1, (x) => { const v = 40 + x * 60; return [v, v * 0.8, v * 0.65]; });
  const { fg, bg } = convert(p, matcher, { paper: 'black' });
  const seen = Array.from({ length: 120 }, (_, c) => {
    const cov = matcher.avg[fg[c * 4 + 3]];
    return fg[c * 4] * cov + bg[c * 4] * (1 - cov);
  });
  const jumps = seen.slice(1).map((v, i) => Math.abs(v - seen[i])).slice(20);
  assert.ok(Math.max(...jumps) < 12, `largest jump ${Math.max(...jumps).toFixed(0)}`);
});
