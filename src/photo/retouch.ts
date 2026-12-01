/** Pixel-level retouching helpers. All functions work on a region of RGBA data and mutate it in place. */

export interface Box { x0: number; y0: number; x1: number; y1: number } // inclusive-exclusive

/** Grow a binary mask by `r` pixels (square structuring element, applied r times). */
export function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  let cur = mask;
  for (let k = 0; k < r; k++) {
    const next = new Uint8Array(cur);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (cur[y * w + x]) continue;
        for (let dy = -1; dy <= 1 && !next[y * w + x]; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx >= 0 && xx < w && cur[yy * w + xx]) { next[y * w + x] = 1; break; }
          }
        }
      }
    }
    cur = next;
  }
  return cur;
}

/**
 * Fills the masked area (mask = 1) from the surrounding pixels.
 * Multi-scale push-pull gives a smooth base, a relaxation pass removes blockiness,
 * then fine texture is borrowed from nearby untouched areas so the patch does not look plastic.
 */
export function inpaint(img: ImageData, mask: Uint8Array): boolean {
  const { width: w, height: h, data } = img;
  let known = 0;
  for (let i = 0; i < mask.length; i++) if (!mask[i]) known++;
  if (known < 16) return false; // nothing to sample from

  // ----- pyramid (premultiplied colour sums + weight sums) -----
  type Level = { w: number; h: number; c: Float32Array; wt: Float32Array };
  const levels: Level[] = [];
  const c0 = new Float32Array(w * h * 3);
  const w0 = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!mask[i]) { c0[i * 3] = data[i * 4]; c0[i * 3 + 1] = data[i * 4 + 1]; c0[i * 3 + 2] = data[i * 4 + 2]; w0[i] = 1; }
  }
  levels.push({ w, h, c: c0, wt: w0 });
  while (levels[levels.length - 1].w > 1 || levels[levels.length - 1].h > 1) {
    const p = levels[levels.length - 1];
    const nw = Math.ceil(p.w / 2), nh = Math.ceil(p.h / 2);
    const c = new Float32Array(nw * nh * 3), wt = new Float32Array(nw * nh);
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        const s = y * p.w + x, d = (y >> 1) * nw + (x >> 1);
        c[d * 3] += p.c[s * 3]; c[d * 3 + 1] += p.c[s * 3 + 1]; c[d * 3 + 2] += p.c[s * 3 + 2];
        wt[d] += p.wt[s];
      }
    }
    levels.push({ w: nw, h: nh, c, wt });
  }

  // ----- push: from the coarsest level down, fill empty cells from the parent -----
  const norm: Float32Array[] = new Array(levels.length);
  for (let l = levels.length - 1; l >= 0; l--) {
    const L = levels[l];
    const out = new Float32Array(L.w * L.h * 3);
    const parent = l + 1 < levels.length ? levels[l + 1] : null;
    for (let y = 0; y < L.h; y++) {
      for (let x = 0; x < L.w; x++) {
        const i = y * L.w + x;
        if (L.wt[i] > 0) {
          out[i * 3] = L.c[i * 3] / L.wt[i]; out[i * 3 + 1] = L.c[i * 3 + 1] / L.wt[i]; out[i * 3 + 2] = L.c[i * 3 + 2] / L.wt[i];
        } else if (parent) {
          const pn = norm[l + 1];
          const fx = Math.min(parent.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), fy = Math.min(parent.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
          const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(parent.w - 1, x0 + 1), y1 = Math.min(parent.h - 1, y0 + 1);
          const tx = fx - x0, ty = fy - y0;
          for (let ch = 0; ch < 3; ch++) {
            const a = pn[(y0 * parent.w + x0) * 3 + ch], b = pn[(y0 * parent.w + x1) * 3 + ch];
            const c = pn[(y1 * parent.w + x0) * 3 + ch], d = pn[(y1 * parent.w + x1) * 3 + ch];
            out[i * 3 + ch] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
          }
        } else { out[i * 3] = out[i * 3 + 1] = out[i * 3 + 2] = 128; }
      }
    }
    norm[l] = out;
  }
  const fill = norm[0];

  // ----- relax: smooth the hole so pyramid blocks disappear (known pixels stay fixed) -----
  const holes: number[] = [];
  for (let i = 0; i < mask.length; i++) if (mask[i]) holes.push(i);
  const cur = new Float32Array(fill);
  const nxt = new Float32Array(fill);
  const px = (arr: Float32Array, x: number, y: number, ch: number) => {
    const xx = Math.min(w - 1, Math.max(0, x)), yy = Math.min(h - 1, Math.max(0, y));
    const j = yy * w + xx;
    return mask[j] ? arr[j * 3 + ch] : data[j * 4 + ch];
  };
  const iters = Math.min(40, 8 + Math.round(Math.sqrt(holes.length) / 4));
  let a = cur, b = nxt;
  for (let it = 0; it < iters; it++) {
    for (const i of holes) {
      const x = i % w, y = (i - x) / w;
      for (let ch = 0; ch < 3; ch++) {
        b[i * 3 + ch] = (px(a, x - 1, y, ch) + px(a, x + 1, y, ch) + px(a, x, y - 1, ch) + px(a, x, y + 1, ch)) * 0.25;
      }
    }
    [a, b] = [b, a];
  }
  const smooth = a;

  // ----- texture: borrow high-frequency detail from known areas near the hole -----
  const resid = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask[i]) continue;
      for (let ch = 0; ch < 3; ch++) {
        let s = 0, n = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (mask[j]) continue;
          s += data[j * 4 + ch]; n++;
        }
        resid[i * 3 + ch] = data[i * 4 + ch] - s / n;
      }
    }
  }
  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (const i of holes) { const x = i % w, y = (i - x) / w; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  const reach = Math.max(maxX - minX, maxY - minY) + 12;
  const B = 6;
  const offsets = new Map<number, [number, number] | null>();
  const pickOffset = (bx: number, by: number): [number, number] | null => {
    for (let t = 0; t < 40; t++) {
      const dx = Math.round((Math.random() * 2 - 1) * reach), dy = Math.round((Math.random() * 2 - 1) * reach);
      if (Math.abs(dx) + Math.abs(dy) < B) continue;
      let ok = true;
      for (let yy = by; yy < by + B && ok; yy += 2) for (let xx = bx; xx < bx + B; xx += 2) {
        const sx = xx + dx, sy = yy + dy;
        if (sx < 0 || sy < 0 || sx >= w || sy >= h || mask[sy * w + sx]) { ok = false; break; }
      }
      if (ok) return [dx, dy];
    }
    return null;
  };
  for (const i of holes) {
    const x = i % w, y = (i - x) / w;
    const key = Math.floor(y / B) * 100000 + Math.floor(x / B);
    let off = offsets.get(key);
    if (off === undefined) { off = pickOffset(Math.floor(x / B) * B, Math.floor(y / B) * B); offsets.set(key, off); }
    let r0 = 0, r1 = 0, r2 = 0;
    if (off) {
      const sx = Math.min(w - 1, Math.max(0, x + off[0])), sy = Math.min(h - 1, Math.max(0, y + off[1]));
      const j = sy * w + sx;
      if (!mask[j]) { r0 = resid[j * 3]; r1 = resid[j * 3 + 1]; r2 = resid[j * 3 + 2]; }
    } else {
      const n = (Math.random() - 0.5) * 8;
      r0 = r1 = r2 = n;
    }
    data[i * 4] = Math.max(0, Math.min(255, smooth[i * 3] + r0));
    data[i * 4 + 1] = Math.max(0, Math.min(255, smooth[i * 3 + 1] + r1));
    data[i * 4 + 2] = Math.max(0, Math.min(255, smooth[i * 3 + 2] + r2));
    data[i * 4 + 3] = 255;
  }
  return true;
}

/**
 * Makes pixels transparent where the colour is close to the clicked pixel.
 * Returns the changed bounding box, or null if nothing changed.
 */
export function eraseSimilar(img: ImageData, sx: number, sy: number, tolerance: number, contiguous: boolean): Box | null {
  const { width: w, height: h, data } = img;
  sx = Math.floor(sx); sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null;
  const s = (sy * w + sx) * 4;
  const tr = data[s], tg = data[s + 1], tb = data[s + 2];
  const lim = (tolerance / 100) * 441;
  const lim2 = lim * lim;
  const similar = (i: number) => {
    const dr = data[i] - tr, dg = data[i + 1] - tg, db = data[i + 2] - tb;
    return data[i + 3] > 0 && dr * dr + dg * dg + db * db <= lim2;
  };
  const hit = new Uint8Array(w * h);
  if (contiguous) {
    const stack = [sy * w + sx];
    hit[sy * w + sx] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w, y = (p - x) / w;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (!hit[q] && similar(q * 4)) { hit[q] = 1; stack.push(q); }
      }
    }
  } else {
    for (let p = 0; p < w * h; p++) if (similar(p * 4)) hit[p] = 1;
  }
  const box: Box = { x0: w, y0: h, x1: 0, y1: 0 };
  let any = false;
  for (let p = 0; p < w * h; p++) {
    if (!hit[p]) continue;
    const x = p % w, y = (p - x) / w;
    data[p * 4 + 3] = 0;
    any = true;
    if (x < box.x0) box.x0 = x; if (y < box.y0) box.y0 = y; if (x + 1 > box.x1) box.x1 = x + 1; if (y + 1 > box.y1) box.y1 = y + 1;
  }
  if (!any) return null;
  // soften the cut edge by one pixel
  for (let y = Math.max(0, box.y0 - 1); y < Math.min(h, box.y1 + 1); y++) {
    for (let x = Math.max(0, box.x0 - 1); x < Math.min(w, box.x1 + 1); x++) {
      const p = y * w + x;
      if (hit[p]) continue;
      if ((x > 0 && hit[p - 1]) || (x < w - 1 && hit[p + 1]) || (y > 0 && hit[p - w]) || (y < h - 1 && hit[p + w])) data[p * 4 + 3] = Math.round(data[p * 4 + 3] * 0.5);
    }
  }
  return { x0: Math.max(0, box.x0 - 1), y0: Math.max(0, box.y0 - 1), x1: Math.min(w, box.x1 + 1), y1: Math.min(h, box.y1 + 1) };
}
