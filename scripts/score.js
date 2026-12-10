// Sigil Copy: scoring. Pure functions, no Foundry or DOM, so they can be tested in Node.
// Idea: reduce the reference image to a one-pixel-wide skeleton, treat the player's strokes as lines, shrink both to the same
// size and centre (so size and position are ignored), then ask how much of each lies close to the other (a forgiving F-score).

/** Distance tolerance (as a fraction of the symbol's size) for a "forgiveness" level 1 (strict) to 5 (loose). */
export const tauFor = (level) => 0.014 + 0.007 * Math.min(5, Math.max(1, Number(level) || 3));
const CELL = 0.012;

/** Otsu threshold: the grey level that best splits dark from light. */
export function otsu(gray) {
  const hist = new Array(256).fill(0);
  for (const g of gray) hist[g]++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = -1, thr = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; thr = t; }
  }
  return thr;
}

/** 1 = ink. Ink is the smaller of the two groups unless told which side it is. */
export function binarize(gray, opts = {}) {
  const t = otsu(gray);
  let dark = 0;
  for (const g of gray) if (g <= t) dark++;
  const inkDark = opts.inkIsDark ?? (dark <= gray.length - dark);
  const out = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = (gray[i] <= t) === inkDark ? 1 : 0;
  return out;
}

/** Drops specks: connected groups smaller than minSize pixels. */
export function removeSmall(bin, w, h, minSize) {
  const seen = new Uint8Array(bin.length);
  const out = Uint8Array.from(bin);
  for (let s = 0; s < bin.length; s++) {
    if (!bin[s] || seen[s]) continue;
    const stack = [s], comp = [];
    seen[s] = 1;
    while (stack.length) {
      const i = stack.pop();
      comp.push(i);
      const x = i % w, y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (bin[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    if (comp.length < minSize) for (const i of comp) out[i] = 0;
  }
  return out;
}

/** Zhang-Suen thinning. Input must have a one-pixel empty border. */
export function thin(bin, w, h) {
  const img = Uint8Array.from(bin);
  let changed = true;
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      const del = [];
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!img[i]) continue;
        const p2 = img[i - w], p3 = img[i - w + 1], p4 = img[i + 1], p5 = img[i + w + 1];
        const p6 = img[i + w], p7 = img[i + w - 1], p8 = img[i - 1], p9 = img[i - w - 1];
        const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (B < 2 || B > 6) continue;
        const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
        let A = 0;
        for (let k = 0; k < 8; k++) if (!seq[k] && seq[k + 1]) A++;
        if (A !== 1) continue;
        if (pass === 0) { if (p2 * p4 * p6 || p4 * p6 * p8) continue; }
        else if (p2 * p4 * p8 || p2 * p6 * p8) continue;
        del.push(i);
      }
      for (const i of del) img[i] = 0;
      if (del.length) changed = true;
    }
  }
  return img;
}

/** Centre on the bounding box and scale so the longer side is 1. Returns null for a dot or nothing. */
export function normalize(pts, minSize = 0) {
  if (pts.length < 2) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const s = Math.max(x1 - x0, y1 - y0);
  if (s <= minSize || s <= 0) return null;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { s, map: ([x, y]) => [(x - cx) / s, (y - cy) / s] };
}

/** Keeps one point per small grid cell, so dense and sparse sets weigh the same. */
export function dedupe(pts, cell = CELL) {
  const m = new Map();
  for (const p of pts) {
    const k = Math.round(p[0] / cell) + "," + Math.round(p[1] / cell);
    if (!m.has(k)) m.set(k, p);
  }
  return [...m.values()];
}

/** Reference image (grey values, w x h) -> normalized skeleton points, or null if nothing usable. */
export function inkPointsFromGray(gray, w, h, opts = {}) {
  const W = w + 2, H = h + 2;
  const padded = new Uint8Array(W * H);
  let bin = binarize(gray, opts);
  bin = removeSmall(bin, w, h, Math.max(6, Math.round(0.0004 * w * h)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) padded[(y + 1) * W + x + 1] = bin[y * w + x];
  const sk = thin(padded, W, H);
  const pts = [];
  for (let i = 0; i < sk.length; i++) if (sk[i]) pts.push([i % W, Math.floor(i / W)]);
  const n = normalize(pts);
  return n ? dedupe(pts.map(n.map)) : null;
}

/** Player strokes (arrays of [x,y]) -> normalized, evenly spaced points. */
export function strokesToPoints(strokes, minSize = 20) {
  const all = strokes.flat();
  const n = normalize(all, minSize);
  if (!n) return [];
  const out = [];
  for (const st of strokes) {
    const p = st.map(n.map);
    if (p.length === 1) { out.push(p[0]); continue; }
    for (let i = 1; i < p.length; i++) {
      const [ax, ay] = p[i - 1], [bx, by] = p[i];
      const len = Math.hypot(bx - ax, by - ay);
      const steps = Math.max(1, Math.ceil(len / (CELL / 2)));
      for (let k = 0; k <= steps; k++) out.push([ax + (bx - ax) * k / steps, ay + (by - ay) * k / steps]);
    }
  }
  return dedupe(out);
}

const credit = (d, tau) => d <= tau ? 1 : d >= 2 * tau ? 0 : 1 - (d - tau) / tau;

function meanCredit(from, to, tau) {
  if (!from.length || !to.length) return 0;
  let sum = 0;
  for (const [x, y] of from) {
    let best = Infinity;
    for (const [u, v] of to) {
      const d = (x - u) * (x - u) + (y - v) * (y - v);
      if (d < best) best = d;
    }
    sum += credit(Math.sqrt(best), tau);
  }
  return sum / from.length;
}

/** Score 0..1 of the player's strokes against reference points (from inkPointsFromGray). */
export function scoreStrokes(refPts, strokes, forgiveness = 3) {
  const mine = strokesToPoints(strokes);
  if (!refPts?.length || mine.length < 4) return { score: 0, precision: 0, recall: 0 };
  const tau = tauFor(forgiveness);
  const precision = meanCredit(mine, refPts, tau);
  const recall = meanCredit(refPts, mine, tau);
  const score = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { score, precision, recall };
}

/** A hint word for a percentage, so players get a sense of closeness without a number. */
export function bandFor(pct, threshold) {
  if (pct >= threshold) return "It matches";
  if (pct >= 0.85 * threshold) return "Almost there";
  if (pct >= 0.6 * threshold) return "Getting closer";
  if (pct >= 0.35 * threshold) return "A faint resemblance";
  return "Not close";
}
