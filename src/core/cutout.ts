/**
 * Remove a plain-ish background: grow inwards from the picture's edge through pixels close to the colours found there.
 * Works on studio shots, screenshots and drawings. It is not a neural network, so busy backgrounds stay.
 * Changes px (RGBA) in place and returns the share of pixels removed.
 */
export function cutOut(px: Uint8ClampedArray, w: number, h: number, tolerance = 38): number {
  const n = w * h;
  const seen = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0, tail = 0;
  const push = (i: number) => { seen[i] = 1; queue[tail++] = i; };
  for (let x = 0; x < w; x++) { push(x); if (h > 1) push((h - 1) * w + x); }
  for (let y = 1; y < h - 1; y++) { push(y * w); if (w > 1) push(y * w + w - 1); }

  // Compare with both the neighbour (follows soft gradients) and the border's mean (stops slow leaks into the subject).
  let mr = 0, mg = 0, mb = 0;
  for (let k = 0; k < tail; k++) { const i = queue[k] * 4; mr += px[i]; mg += px[i + 1]; mb += px[i + 2]; }
  mr /= tail; mg /= tail; mb /= tail;
  const far = tolerance * 2.4;
  const nearMean = (i: number) => Math.hypot(px[i * 4] - mr, px[i * 4 + 1] - mg, px[i * 4 + 2] - mb) <= far;
  const border = tail;
  for (let k = 0; k < border; k++) if (!nearMean(queue[k])) seen[queue[k]] = 2;

  const visit = (from: number, to: number) => {
    if (seen[to]) return;
    const a = from * 4, b = to * 4;
    if (Math.hypot(px[a] - px[b], px[a + 1] - px[b + 1], px[a + 2] - px[b + 2]) <= tolerance && nearMean(to)) push(to);
  };
  while (head < tail) {
    const i = queue[head++];
    if (seen[i] === 2) continue;
    const x = i % w;
    if (x > 0) visit(i, i - 1);
    if (x < w - 1) visit(i, i + 1);
    if (i >= w) visit(i, i - w);
    if (i < n - w) visit(i, i + w);
  }

  let removed = 0;
  for (let i = 0; i < n; i++) {
    if (seen[i] === 1) { px[i * 4 + 3] = 0; removed++; continue; }
    const x = i % w;
    const edges = Number(x > 0 && seen[i - 1] === 1) + Number(x < w - 1 && seen[i + 1] === 1) + Number(i >= w && seen[i - w] === 1) + Number(i < n - w && seen[i + w] === 1);
    if (edges) px[i * 4 + 3] = Math.round(px[i * 4 + 3] * (1 - edges * 0.2));
  }
  return removed / n;
}

/** Unsharp mask, in place, to go with a 2x smooth enlargement. */
export function sharpen(px: Uint8ClampedArray, w: number, h: number, amount = 0.6): void {
  const src = new Uint8ClampedArray(px);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let c = i; c < i + 3; c++) px[c] = src[c] + amount * (src[c] - (src[c - 4] + src[c + 4] + src[c - w * 4] + src[c + w * 4]) / 4);
    }
  }
}
