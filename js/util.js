// Outils communs : aléa, bruit, couleurs, sprites de lueur.
import { mapRGB } from './theme.js';

export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
// Approche exponentielle, indépendante de la fréquence d'images.
export const approach = (v, target, tau, dt) => v + (target - v) * (1 - Math.exp(-dt / tau));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const chance = (p) => Math.random() < p;
// Délai « poissonnien » avec un minimum : jamais d'intervalle régulier.
export const waitTime = (min, mean) => min - Math.log(1 - Math.random()) * mean;

export function weighted(entries) {
  let sum = 0;
  for (const [, w] of entries) sum += Math.max(0, w);
  let r = Math.random() * sum;
  for (const [k, w] of entries) {
    r -= Math.max(0, w);
    if (r <= 0) return k;
  }
  return entries[entries.length - 1][0];
}

const hash = (i) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
// Bruit 1D lisse, entre -1 et 1.
export function noise1(x) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash(i), hash(i + 1), u) * 2 - 1;
}

export const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

const glowCache = new Map();
export const clearGlow = () => glowCache.clear();
export function glowSprite(color, raw = false) {
  const key = color.join(',') + (raw ? '!' : '');
  let c = glowCache.get(key);
  if (c) return c;
  if (!raw) color = mapRGB(color);
  c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, rgba(color, 1));
  gr.addColorStop(0.18, rgba(color, 0.55));
  gr.addColorStop(0.45, rgba(color, 0.16));
  gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  glowCache.set(key, c);
  return c;
}

// Lueur additive. rx/ry en pixels logiques.
export function glow(ctx, color, x, y, rx, alpha, ry = rx) {
  if (alpha <= 0.004) return;
  const prevOp = ctx.globalCompositeOperation;
  const prevA = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, alpha) * prevA;
  ctx.drawImage(glowSprite(color, ctx.__raw), x - rx, y - ry, rx * 2, ry * 2);
  ctx.globalAlpha = prevA;
  ctx.globalCompositeOperation = prevOp;
}

// Ruban effilé le long d'une courbe de Bézier cubique.
export function bezierPoint(p, t) {
  const m = 1 - t;
  const a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
  return [
    a * p[0] + b * p[2] + c * p[4] + d * p[6],
    a * p[1] + b * p[3] + c * p[5] + d * p[7],
  ];
}

export function taper(ctx, p, w0, w1, steps = 18, wobble = null) {
  const L = [], R = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [x, y] = bezierPoint(p, t);
    const [nx, ny] = bezierPoint(p, Math.min(1, t + 0.01));
    const [px, py] = bezierPoint(p, Math.max(0, t - 0.01));
    let dx = nx - px, dy = ny - py;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    let w = lerp(w0, w1, t) / 2;
    if (wobble) w *= 1 + wobble(i) * 0.22;
    L.push([x - dy * w, y + dx * w]);
    R.push([x + dy * w, y - dx * w]);
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (const q of L) ctx.lineTo(q[0], q[1]);
  for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.closePath();
  ctx.fill();
  return { L, R };
}
