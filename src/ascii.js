// The engine: turns a small grid of pixels into letters and ink colors. No DOM, so node can test it.

// Every letter is compared with the picture at 2 x 3 points, so its shape counts, not only how dark it is.
export const SUB_X = 2;
export const SUB_Y = 3;
export const SUBS = SUB_X * SUB_Y;
export const CELL_ASPECT = 0.6; // width / height of one letter cell

const PAPERS = { white: [252, 252, 250], black: [16, 22, 20] };
const BAR = [230, 245, 235]; // fainter than around the picture, so it does not fight with the photo

const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const lum = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

export function gridFor(width, height, cols) {
  return { cols, rows: Math.max(1, Math.round((cols * CELL_ASPECT * height) / width)) };
}

/** Paper color behind a row. Striped paper has 12 green bars down the picture, however many rows there are. */
export function paperAt(paper, row, rows) {
  if (paper !== 'striped') return PAPERS[paper];
  return Math.floor((row / rows) * 24) % 2 ? BAR : PAPERS.white;
}

/** Follow the line from the paper through a color until it can get no stronger: that is the ink to print it with. */
function strongest(dr, dg, db, P) {
  let s = Infinity;
  const d = [dr, dg, db];
  for (let i = 0; i < 3; i++) {
    if (d[i] > 0.001) s = Math.min(s, (255 - P[i]) / d[i]);
    else if (d[i] < -0.001) s = Math.min(s, -P[i] / d[i]);
  }
  return s === Infinity ? [...P] : [P[0] + dr * s, P[1] + dg * s, P[2] + db * s];
}

/** How much of ink I over paper P comes closest to a color, and how far off it still is. */
function mixError(r, g, b, P, I) {
  const x = I[0] - P[0], y = I[1] - P[1], z = I[2] - P[2];
  const dr = r - P[0], dg = g - P[1], db = b - P[2];
  const t = clamp((dr * x + dg * y + db * z) / (x * x + y * y + z * z || 1));
  return (dr - t * x) ** 2 + (dg - t * y) ** 2 + (db - t * z) ** 2;
}

function nearestInk(r, g, b, P, inks) {
  let best = 0, bestErr = Infinity;
  for (let k = 0; k < inks.length; k++) {
    const e = mixError(r, g, b, P, inks[k]);
    if (e < bestErr) { bestErr = e; best = k; }
  }
  return best;
}

/** Choose the n inks that, thinned by the paper showing through, print this picture best. RGBA in, [r, g, b][] out. */
export function pickInks(data, n, paper) {
  const P = paper === 'black' ? PAPERS.black : PAPERS.white;
  if (n === 1) return [paper === 'black' ? [240, 246, 240] : [15, 61, 54]];
  const step = Math.max(1, Math.floor(data.length / 4 / 3000)) * 4;
  const px = [];
  for (let i = 0; i < data.length; i += step) px.push([data[i], data[i + 1], data[i + 2]]);

  // Start with the color the inks so far print worst, again and again.
  const inks = [paper === 'black' ? [255, 255, 255] : [0, 0, 0]];
  while (inks.length < n) {
    let worst = px[0], worstErr = -1;
    for (const p of px) {
      const e = Math.min(...inks.map((I) => mixError(...p, P, I)));
      if (e > worstErr) { worstErr = e; worst = p; }
    }
    inks.push(strongest(worst[0] - P[0], worst[1] - P[1], worst[2] - P[2], P));
  }
  for (let round = 0; round < 6; round++) {
    const sums = inks.map(() => [0, 0, 0]);
    for (const p of px) {
      const s = sums[nearestInk(...p, P, inks)];
      for (let c = 0; c < 3; c++) s[c] += p[c] - P[c];
    }
    sums.forEach((s, k) => { if (s.some((v) => Math.abs(v) > 1)) inks[k] = strongest(...s, P); });
  }
  return inks.map((I) => I.map((v) => Math.round(clamp(v, 0, 255))));
}

/**
 * Letter lookup. `coverage` holds SUBS numbers per letter: how much ink it lays down at each of the six points.
 * Answers are remembered in a table (six points, 16 levels each), which makes live video possible.
 */
export function makeMatcher(coverage) {
  const count = coverage.length / SUBS;
  const avg = new Float32Array(count);
  for (let g = 0; g < count; g++) {
    for (let s = 0; s < SUBS; s++) avg[g] += coverage[g * SUBS + s] / SUBS;
  }
  const max = Math.max(...avg) || 1;
  const table = new Uint8Array(1 << 24);

  const search = (key) => {
    let best = 0, bestErr = Infinity;
    for (let g = 0; g < count; g++) {
      let err = 0, want = 0;
      for (let s = 0; s < SUBS; s++) {
        const t = ((key >> (s * 4)) & 15) / 15;
        want += t / SUBS;
        err += (t - coverage[g * SUBS + s] / max) ** 2;
      }
      err += 8 * (want - avg[g] / max) ** 2; // the overall tone matters more than any one point
      if (err < bestErr) { bestErr = err; best = g; }
    }
    return best;
  };
  return {
    avg,
    max,
    match: (key) => (table[key] || (table[key] = search(key) + 1)) - 1,
  };
}

/**
 * data: RGBA pixels, cols * SUB_X by rows * SUB_Y.
 * inks: null for full color, or a list of [r, g, b] that decides which ink each letter gets.
 * paint: what those inks look like, if someone recolored them.
 * bleed: 0..1, how far ink soaks into the paper behind each letter.
 * Returns two RGBA textures, one texel per letter: fg (ink color, letter number) and bg (paper color).
 */
export function convert({ data, cols, rows }, matcher, { paper = 'striped', inks = null, paint = inks, bleed = 0 } = {}) {
  const n = cols * rows;
  const fg = new Uint8Array(n * 4);
  const bg = new Uint8Array(n * 4);
  const tone = new Float32Array(n * SUBS);
  const inkOf = new Uint8Array(n);
  const mean = new Float32Array(n * 3);
  const used = new Uint32Array(inks ? inks.length : 0);
  const W = cols * SUB_X;
  const dark = paper === 'black';
  const hist = new Uint32Array(256);

  for (let y = 0, c = 0; y < rows; y++) {
    const P = paperAt(paper, y, rows);
    for (let x = 0; x < cols; x++, c++) {
      let r = 0, g = 0, b = 0;
      for (let s = 0; s < SUBS; s++) {
        const i = ((y * SUB_Y + ((s / SUB_X) | 0)) * W + x * SUB_X + (s % SUB_X)) * 4;
        r += data[i]; g += data[i + 1]; b += data[i + 2];
      }
      r /= SUBS; g /= SUBS; b /= SUBS;
      mean[c * 3] = r; mean[c * 3 + 1] = g; mean[c * 3 + 2] = b;

      let I = null, len = 1;
      if (inks && inks.length > 1) {
        const k = nearestInk(r, g, b, P, inks);
        inkOf[c] = k;
        I = inks[k];
        len = (I[0] - P[0]) ** 2 + (I[1] - P[1]) ** 2 + (I[2] - P[2]) ** 2 || 1;
      }
      if (inks) used[inkOf[c]]++;
      for (let s = 0; s < SUBS; s++) {
        const i = ((y * SUB_Y + ((s / SUB_X) | 0)) * W + x * SUB_X + (s % SUB_X)) * 4;
        const R = data[i], G = data[i + 1], B = data[i + 2];
        const l = lum(R, G, B);
        const t = I
          ? clamp(((R - P[0]) * (I[0] - P[0]) + (G - P[1]) * (I[1] - P[1]) + (B - P[2]) * (I[2] - P[2])) / len)
          : dark ? l ** 0.75 : 1 - l; // light letters on black need a little extra weight to read as bright
        tone[c * SUBS + s] = t;
        hist[(t * 255) | 0]++;
      }
    }
  }

  // Stretch the tones so that a dull photo still uses every letter from blank to heaviest.
  const cut = n * SUBS * 0.01;
  let lo = 0, hi = 255;
  for (let sum = hist[0]; sum < cut && lo < 254; ) sum += hist[++lo];
  for (let sum = hist[255]; sum < cut && hi > 1; ) sum += hist[--hi];
  lo /= 255; hi /= 255;
  if (hi - lo < 0.3) { lo = Math.max(0, hi - 0.3); hi = lo + 0.3; } // a blank wall should stay blank

  for (let y = 0, c = 0; y < rows; y++) {
    const P = paperAt(paper, y, rows);
    for (let x = 0; x < cols; x++, c++) {
      let avg = 0;
      for (let s = 0; s < SUBS; s++) avg += (tone[c * SUBS + s] = clamp((tone[c * SUBS + s] - lo) / (hi - lo))) / SUBS;
      let key = 0;
      for (let s = 0; s < SUBS; s++) {
        const v = clamp(avg + (tone[c * SUBS + s] - avg) * 1.6); // exaggerate edges so letters lean along them
        key |= Math.round(v * 15) << (s * 4);
      }
      const glyph = matcher.match(key);
      const cov = matcher.avg[glyph];
      const I = inks && paint[inkOf[c]];
      const r = mean[c * 3], g = mean[c * 3 + 1], b = mean[c * 3 + 2];
      // Thin letters cannot darken (or light up) the paper enough, so they carry the hue, made stronger, and leave
      // the tone to the letter's weight. Once ink soaks the paper, the exact color becomes possible.
      const l = lum(r, g, b) * 255;
      // No letter has exactly the weight wanted, so the ink makes up the difference. Without this, skin and sky go blotchy.
      const off = clamp((avg * matcher.max) / Math.max(cov, 0.02), 0.6, 1.6);
      const lift = dark ? Math.min(255 / Math.max(r, g, b, 1), off / Math.max(matcher.max, 0.45)) : 0.65 / off;
      const vivid = dark ? 1.25 : 1.7;
      for (let ch = 0; ch < 3; ch++) {
        const C = mean[c * 3 + ch];
        const soaked = I ? P[ch] + (I[ch] - P[ch]) * avg * 0.85 : C + (P[ch] - C) * 0.12;
        const B = P[ch] + (soaked - P[ch]) * bleed;
        bg[c * 4 + ch] = Math.round(B);
        if (I) { fg[c * 4 + ch] = I[ch]; continue; }
        const hueOnly = clamp((l + (C - l) * vivid) * lift, 0, 255);
        const exact = cov > 0.01 ? clamp((C - (1 - cov) * B) / cov, 0, 255) : C;
        fg[c * 4 + ch] = Math.round(hueOnly + (exact - hueOnly) * bleed);
      }
      fg[c * 4 + 3] = glyph;
      bg[c * 4 + 3] = 255;
    }
  }
  return { cols, rows, fg, bg, used };
}

export function toText({ cols, rows, fg }, chars) {
  const lines = [];
  for (let y = 0; y < rows; y++) {
    let line = '';
    for (let x = 0; x < cols; x++) line += chars[fg[(y * cols + x) * 4 + 3]];
    lines.push(line.trimEnd());
  }
  return lines.join('\n');
}
