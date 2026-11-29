// Décor fixe : ciel, astres, reliefs lointains, arbres à racines, berges.
// Chaque plan est peint une fois dans son propre canvas, puis recomposé à chaque image.
import { TAU, clamp, lerp, mulberry32, noise1, rgba, mix, makeCanvas, taper, bezierPoint, glow } from './util.js';

const SEED = 7321; // le paysage est toujours le même : on revient dans un lieu connu.
const HAZE = [36, 76, 77];

export function createGeometry(W, H) {
  const u = clamp(Math.sqrt(W * H) / 574, 0.6, 2.2);
  const hz = Math.round(H * (W > H ? 0.57 : 0.535));
  const land = W > H;
  // Ligne de crête des deux berges du premier plan.
  const leftBank = (x) => {
    const t = x / (W * 0.66);
    return t > 1 ? H * 2 : H * (0.832 + 0.19 * Math.pow(clamp(t), 1.7)) + noise1(x / (23 * u)) * 4 * u;
  };
  const rightBank = (x) => {
    const t = (W - x) / (W * 0.52);
    return t > 1 ? H * 2 : H * (0.868 + 0.155 * Math.pow(clamp(t), 1.5)) + noise1(x / (19 * u) + 40) * 4 * u;
  };
  const groundY = (x) => Math.min(leftBank(x), rightBank(x), H + 40);
  // Échelle de perspective sur l'eau : 0 à l'horizon, 1 au bas de l'écran.
  const depth = (y) => clamp((y - hz) / (H - hz));

  // Rochers et souches à fleur d'eau : perchoirs des mirelles.
  const rocks = [
    { x: W * 0.30, y: hz + (H - hz) * 0.30, r: 17 * u, shelter: false },
    { x: W * 0.17, y: hz + (H - hz) * 0.235, r: 21 * u, shelter: true },
    { x: W * 0.70, y: hz + (H - hz) * 0.44, r: 24 * u, shelter: false },
    { x: W * 0.87, y: hz + (H - hz) * 0.205, r: 16 * u, shelter: true },
    { x: W * 0.46, y: hz + (H - hz) * 0.58, r: 14 * u, shelter: false },
  ];
  return { W, H, u, hz, land, leftBank, rightBank, groundY, depth, rocks };
}

function layer(G, dpr) {
  const c = makeCanvas(G.W * dpr, G.H * dpr);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  return [c, g];
}

// ───────────────────────────── ciel ─────────────────────────────
function paintSky(g, G, R) {
  const { W, H, u, hz } = G;
  const sky = g.createLinearGradient(0, 0, 0, hz);
  sky.addColorStop(0, '#030b12');
  sky.addColorStop(0.38, '#071b24');
  sky.addColorStop(0.72, '#10353b');
  sky.addColorStop(0.92, '#235253');
  sky.addColorStop(1, '#346564');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, hz + 2);
  g.fillStyle = '#04100f';
  g.fillRect(0, hz, W, H - hz);

  // voile galactique en biais
  g.save();
  g.translate(W * 0.38, hz * 0.28);
  g.rotate(-0.55);
  for (let i = 0; i < 90; i++) {
    const x = (R() - 0.5) * W * 1.7;
    const y = (R() - 0.5) * hz * 0.14 + noise1(x / 90) * 18 * u;
    glow(g, [70, 120, 125], x, y, (20 + R() * 60) * u, 0.022 + R() * 0.025);
  }
  for (let i = 0; i < 420; i++) {
    const x = (R() - 0.5) * W * 1.7;
    const y = (R() - 0.5) * (R() - 0.5) * hz * 0.5;
    g.fillStyle = rgba([180, 214, 214], 0.05 + R() * R() * 0.35);
    g.fillRect(x, y, 0.7, 0.7);
  }
  g.restore();

  const n = Math.round((W * hz) / 1500);
  for (let i = 0; i < n; i++) {
    const x = R() * W, y = Math.pow(R(), 1.3) * hz * 0.82;
    const a = (0.08 + Math.pow(R(), 3) * 0.7) * (1 - y / hz);
    const s = 0.5 + Math.pow(R(), 5) * 1.2;
    g.fillStyle = rgba([205, 230, 228], a);
    g.beginPath(); g.arc(x, y, s * 0.7, 0, TAU); g.fill();
  }

  paintMoon(g, W * (G.land ? 0.72 : 0.70), hz * (G.land ? 0.27 : 0.365), 43 * u, R);
  paintSmallMoon(g, W * 0.19, hz * 0.13, 9 * u);
}

function paintMoon(g, x, y, r, R) {
  glow(g, [92, 150, 148], x, y, r * 5.2, 0.17);
  glow(g, [160, 205, 196], x, y, r * 2.1, 0.19);
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip();
  const body = g.createRadialGradient(x - r * 0.45, y - r * 0.5, r * 0.1, x, y, r * 1.1);
  body.addColorStop(0, '#c4dccd');
  body.addColorStop(0.55, '#759b94');
  body.addColorStop(1, '#274a4d');
  g.fillStyle = body;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  for (let i = 0; i < 150; i++) {
    const a = R() * TAU, d = Math.sqrt(R()) * r;
    g.fillStyle = rgba(R() < 0.6 ? [18, 44, 48] : [196, 214, 202], 0.03 + R() * 0.07);
    g.beginPath();
    g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.9, R() * R() * r * 0.24 + 0.6, R() * R() * r * 0.15 + 0.6, R() * TAU, 0, TAU);
    g.fill();
  }
  // bandes nuageuses du corps céleste
  for (let i = 0; i < 9; i++) {
    g.strokeStyle = rgba([14, 38, 43], 0.06 + R() * 0.09);
    g.lineWidth = 1 + R() * r * 0.11;
    const yy = y - r + R() * r * 2;
    g.beginPath();
    g.moveTo(x - r, yy);
    g.quadraticCurveTo(x, yy + r * 0.28, x + r, yy - r * 0.06);
    g.stroke();
  }
  // ombre du terminateur
  const sh = g.createRadialGradient(x - r * 0.55, y - r * 0.55, r * 0.55, x - r * 0.2, y - r * 0.2, r * 1.75);
  sh.addColorStop(0, 'rgba(4,16,21,0)');
  sh.addColorStop(1, 'rgba(4,16,21,0.96)');
  g.fillStyle = sh;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}

function paintSmallMoon(g, x, y, r) {
  glow(g, [130, 180, 178], x, y, r * 3.6, 0.2);
  const off = makeCanvas(r * 8, r * 8);
  const o = off.getContext('2d');
  o.fillStyle = '#9cc0b9';
  o.beginPath(); o.arc(r * 4, r * 4, r * 3, 0, TAU); o.fill();
  o.globalCompositeOperation = 'destination-out';
  o.beginPath(); o.arc(r * 5.1, r * 3.2, r * 3, 0, TAU); o.fill();
  g.globalAlpha = 0.72;
  g.drawImage(off, x - r * 4 / 3, y - r * 4 / 3, (r * 8) / 3, (r * 8) / 3);
  g.globalAlpha = 1;
}

// ───────────────────────── arrière-plan ─────────────────────────
function ridge(g, G, base, amp, freq, color, seed, spiky) {
  const { W, u, hz } = G;
  g.fillStyle = rgba(color);
  g.beginPath();
  g.moveTo(-10, hz + 3);
  for (let x = -10; x <= W + 10; x += 2) {
    const n = noise1(x / (freq * u) + seed) * 0.7 + noise1(x / (freq * u * 0.31) + seed * 3) * 0.3;
    const s = spiky ? Math.abs(noise1(x / (3.4 * u) + seed * 7)) * spiky * u : 0;
    g.lineTo(x, base - Math.max(0, n * 0.5 + 0.5) * amp - s);
  }
  g.lineTo(W + 10, hz + 3);
  g.closePath();
  g.fill();
}

// Arbre-ombelle monumental, vu de très loin.
function giant(g, G, R, x, baseY, height, spread, color) {
  const { u } = G;
  const lean = (R() - 0.5) * height * 0.22;
  const top = [x + lean, baseY - height];
  g.fillStyle = rgba(color);
  const spine = [x, baseY, x - lean * 0.4, baseY - height * 0.35, x + lean * 1.4, baseY - height * 0.7, top[0], top[1]];
  taper(g, spine, spread * 0.17, spread * 0.035, 24, (i) => noise1(i * 0.9 + x));
  // contreforts
  for (let i = -2; i <= 2; i++) {
    if (!i) continue;
    taper(g, [x, baseY - height * 0.2, x + i * spread * 0.05, baseY - height * 0.1, x + i * spread * 0.09, baseY - height * 0.04, x + i * spread * 0.15, baseY + 2], spread * 0.045, spread * 0.012, 10);
  }
  const tiers = 2 + Math.floor(R() * 3);
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers;
    const p = bezierPoint(spine, 1 - f * 0.34);
    const w = spread * (0.55 + f * 0.5) * (0.75 + R() * 0.4);
    const cx = p[0] + (R() - 0.5) * spread * 0.45;
    const cy = p[1] + (R() - 0.5) * 8 * u;
    taper(g, [p[0], p[1] + 10 * u, p[0], p[1], cx, cy + 6 * u, cx, cy], 4 * u, 1.5 * u, 8);
    // chapeau en lentille, bord déchiqueté
    g.beginPath();
    g.moveTo(cx - w, cy + w * 0.07);
    g.bezierCurveTo(cx - w * 0.65, cy - w * 0.2, cx - w * 0.2, cy - w * 0.27, cx, cy - w * 0.25);
    g.bezierCurveTo(cx + w * 0.35, cy - w * 0.26, cx + w * 0.75, cy - w * 0.15, cx + w, cy + w * 0.09);
    for (let i = 8; i >= -8; i--) {
      const px = cx + (i / 8.6) * w;
      g.lineTo(px, cy + w * 0.025 + R() * w * 0.085);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = rgba(color, 0.7);
    g.lineWidth = 0.7;
    for (let i = 0; i < w / (2.4 * u); i++) {
      const px = cx + (R() - 0.5) * w * 1.8;
      const len = (4 + Math.pow(R(), 2.5) * 38) * u * (height / (230 * u));
      g.beginPath();
      g.moveTo(px, cy + w * 0.03);
      g.quadraticCurveTo(px + (R() - 0.5) * 5, cy + len * 0.6, px + (R() - 0.5) * 9, cy + len);
      g.stroke();
    }
    // liseré argenté côté lune
    g.strokeStyle = rgba(mix(color, [120, 172, 164], 0.4), 0.38);
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(cx - w * 0.8, cy - w * 0.065);
    g.bezierCurveTo(cx - w * 0.4, cy - w * 0.23, cx + w * 0.4, cy - w * 0.26, cx + w * 0.82, cy - w * 0.04);
    g.stroke();
  }
}

// Grande arche minérale et végétale.
function arch(g, G, x, color) {
  const { u, hz } = G;
  g.fillStyle = rgba(color);
  taper(g, [x - 66 * u, hz + 4, x - 62 * u, hz - 108 * u, x + 20 * u, hz - 138 * u, x + 58 * u, hz - 62 * u], 20 * u, 9 * u, 26, (i) => noise1(i * 0.7));
  taper(g, [x + 56 * u, hz - 66 * u, x + 72 * u, hz - 40 * u, x + 70 * u, hz - 20 * u, x + 78 * u, hz + 4], 9 * u, 16 * u, 14, (i) => noise1(i * 1.1 + 9));
  g.strokeStyle = rgba(color, 0.75);
  g.lineWidth = 0.7;
  for (let i = 0; i < 34; i++) {
    const t = 0.18 + (i / 34) * 0.78;
    const p = bezierPoint([x - 66 * u, hz + 4, x - 62 * u, hz - 108 * u, x + 20 * u, hz - 138 * u, x + 58 * u, hz - 62 * u], t);
    const len = (6 + Math.abs(noise1(i * 3.3)) * 34) * u;
    g.beginPath(); g.moveTo(p[0], p[1] + 4 * u);
    g.quadraticCurveTo(p[0] + 3 * u, p[1] + len * 0.6, p[0] + noise1(i) * 5 * u, p[1] + len);
    g.stroke();
  }
}

function hazeBand(g, G, y0, y1, color, a) {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, rgba(color, 0));
  gr.addColorStop(1, rgba(color, a));
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = gr;
  g.fillRect(0, y0, G.W, y1 - y0 + 4);
  g.restore();
}

function paintFar(g, G, R) {
  const { W, u, hz } = G;
  ridge(g, G, hz - 18 * u, 74 * u, 150, [29, 66, 69], 2.2, 0);
  giant(g, G, R, W * 0.52, hz - 14 * u, 128 * u, 36 * u, [31, 69, 72]);
  giant(g, G, R, W * 0.61, hz - 20 * u, 74 * u, 23 * u, [34, 73, 76]);
  giant(g, G, R, W * 0.30, hz - 10 * u, 178 * u, 55 * u, [24, 59, 63]);
  if (G.land) {
    giant(g, G, R, W * 0.43, hz - 12 * u, 96 * u, 31 * u, [20, 49, 52]);
    giant(g, G, R, W * 0.66, hz - 8 * u, 150 * u, 52 * u, [18, 45, 48]);
  }
  hazeBand(g, G, hz - 130 * u, hz, HAZE, 0.78);
  arch(g, G, W * 0.80, [18, 49, 53]);
  giant(g, G, R, W * 0.15, hz, 232 * u, 68 * u, [14, 42, 46]);
  ridge(g, G, hz - 5 * u, 34 * u, 66, [15, 43, 45], 8.4, 5);
  giant(g, G, R, W * 0.965, hz, 150 * u, 40 * u, [12, 37, 41]);
  hazeBand(g, G, hz - 64 * u, hz, HAZE, 0.62);
  ridge(g, G, hz + 1, 15 * u, 38, [8, 28, 29], 15.7, 7);
  hazeBand(g, G, hz - 20 * u, hz + 2, HAZE, 0.24);
  // minuscules lueurs lointaines
  for (let i = 0; i < 34; i++) {
    const x = R() * W, y = hz - R() * R() * 26 * u - 1;
    glow(g, [110, 220, 190], x, y, (1.2 + R() * 2.2) * u, 0.22 + R() * 0.3);
  }
}

// ───────────────────────── plan moyen ─────────────────────────
function foliage(g, G, R, cx, cy, rx, ry, count, base) {
  const { u } = G;
  for (let i = 0; i < count; i++) {
    const a = R() * TAU, d = Math.sqrt(R());
    const x = cx + Math.cos(a) * d * rx;
    const y = cy + Math.sin(a) * d * ry;
    const lit = clamp((cy - y) / ry);
    const col = mix(base, [26, 66, 60], lit * R() * 0.75);
    g.strokeStyle = rgba(col, 0.55 + R() * 0.45);
    g.lineWidth = (0.6 + R() * 1.5) * u;
    const len = (4 + R() * 12) * u;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + (R() - 0.5) * len, y + len * 0.35, x + (R() - 0.5) * len * 0.7, y + len);
    g.stroke();
  }
}

function strands(g, G, R, x0, x1, y, count, maxLen, color) {
  const { u } = G;
  for (let i = 0; i < count; i++) {
    const x = lerp(x0, x1, R());
    const yy = y + (R() - 0.5) * 26 * u;
    const len = (10 + R() * R() * maxLen) * u;
    const sw = (R() - 0.5) * 12 * u;
    g.strokeStyle = rgba(color, 0.4 + R() * 0.5);
    g.lineWidth = (0.4 + R() * 0.9) * u;
    g.beginPath();
    g.moveTo(x, yy);
    g.bezierCurveTo(x + sw * 0.2, yy + len * 0.35, x + sw, yy + len * 0.7, x + sw * 0.6, yy + len);
    g.stroke();
    if (R() < 0.35) {
      g.fillStyle = rgba(color, 0.8);
      g.beginPath(); g.ellipse(x + sw * 0.6, yy + len, 1.1 * u, 2.4 * u, 0, 0, TAU); g.fill();
    }
  }
}

function limb(g, G, p, w0, w1, color, seed, rim = true) {
  g.fillStyle = rgba(color);
  const side = taper(g, p, w0, w1, 28, (i) => noise1(i * 0.55 + seed));
  // écorce : fibres suivant la courbe
  g.lineWidth = 0.6 * G.u;
  for (let k = 0; k < Math.min(9, w0 / (2.5 * G.u)); k++) {
    const f = 0.12 + (k / 9) * 0.8;
    g.strokeStyle = rgba(k % 3 === 0 ? [28, 62, 57] : [1, 8, 9], 0.34);
    g.beginPath();
    side.L.forEach((q, i) => {
      const r = side.R[i];
      const j = clamp(f + noise1(i * 0.4 + k * 5 + seed) * 0.1);
      const x = lerp(q[0], r[0], j), y = lerp(q[1], r[1], j);
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    });
    g.stroke();
  }
  if (rim) {
    // liseré argenté sur le flanc exposé à la lune (à droite)
    const lit = side.R[14][0] > side.L[14][0] ? side.R : side.L;
    g.strokeStyle = 'rgba(112,170,158,0.24)';
    g.lineWidth = 1.1 * G.u;
    g.beginPath();
    lit.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
    g.stroke();
  }
}

function rootTree(g, G, R, o) {
  const { u } = G;
  const { x, base, h, w, dir, color } = o;
  const crownX = x + dir * h * 0.2, crownY = base - h;
  // masse de feuillage arrière
  foliage(g, G, R, crownX, crownY + h * 0.03, h * 0.34, h * 0.105, 520, mix(color, HAZE, 0.34));
  // racines arquées
  for (let i = 0; i < o.roots; i++) {
    const s = i % 2 ? 1 : -1;
    const spread = (0.35 + R() * 1.35) * w * s;
    const from = base - h * (0.07 + R() * 0.2);
    limb(g, G, [x + s * w * 0.12, from, x + spread * 0.75, from - h * 0.02 * R(), x + spread * 1.05, base - h * 0.07, x + spread * (1.05 + R() * 0.4), base + (R() - 0.2) * 17 * u], w * (0.13 + R() * 0.17), w * 0.045, color, i * 3.1, i % 3 === 0);
  }
  limb(g, G, [x, base - h * 0.08, x - dir * w * 0.7, base - h * 0.42, x + dir * w * 1.2, base - h * 0.68, crownX - dir * w * 0.3, crownY + h * 0.07], w * 0.7, w * 0.2, color, 1);
  limb(g, G, [x + dir * w * 0.34, base - h * 0.06, x + dir * w * 0.5, base - h * 0.36, x - dir * w * 0.45, base - h * 0.55, x + dir * w * 0.18, base - h * 0.76], w * 0.25, w * 0.09, color, 4);
  const arms = [
    [0.58, -dir * 0.2, -0.88], [0.7, dir * 0.38, -0.94], [0.84, -dir * 0.05, -1.06],
    [0.9, dir * 0.46, -1.0], [0.76, dir * 0.2, -1.1],
  ];
  arms.forEach(([t, ex, ey], i) => {
    const sx = x + dir * w * 0.25 * t, sy = base - h * t;
    const tx = x + ex * h, ty = base + ey * h;
    limb(g, G, [sx, sy, lerp(sx, tx, 0.3), sy - h * 0.1, lerp(sx, tx, 0.7), ty - h * 0.015, tx, ty + h * 0.02], w * 0.17, w * 0.025, color, i * 7);
    foliage(g, G, R, tx, ty, h * 0.15, h * 0.047, 230, color);
    strands(g, G, R, tx - h * 0.13, tx + h * 0.13, ty + h * 0.02, 38, h / u * 0.23, mix(color, [20, 54, 50], 0.4));
  });
  foliage(g, G, R, crownX, crownY - h * 0.035, h * 0.27, h * 0.075, 360, color);
  // mousses sur le tronc
  for (let i = 0; i < 130; i++) {
    const t = R();
    const px = x + (R() - 0.5) * w * 0.55 + dir * w * 0.2 * t;
    g.fillStyle = rgba([24, 68, 54], 0.16 + R() * 0.3);
    g.beginPath(); g.ellipse(px, base - h * 0.66 * t - 12 * u, (0.6 + R() * 2.6) * u, (0.5 + R() * 1.4) * u, R(), 0, TAU); g.fill();
  }
}

function mound(g, G, R, x, y, w, color) {
  const { u } = G;
  g.fillStyle = rgba(color);
  g.beginPath();
  g.moveTo(x - w, y + 2);
  g.bezierCurveTo(x - w * 0.5, y - w * 0.2, x + w * 0.35, y - w * 0.26, x + w, y + 2);
  g.quadraticCurveTo(x, y + w * 0.075, x - w, y + 2);
  g.fill();
  for (let i = 0; i < w / (1.3 * u); i++) {
    const px = x + (R() - 0.5) * w * 1.55;
    const py = y - (1 - Math.pow((px - x) / w, 2)) * w * 0.12;
    const len = (3 + R() * R() * 20) * u;
    g.strokeStyle = rgba(mix(color, [26, 66, 54], R() * 0.7), 0.9);
    g.lineWidth = 0.8 * u;
    g.beginPath(); g.moveTo(px, py);
    g.quadraticCurveTo(px + (R() - 0.5) * 3 * u, py - len * 0.7, px + (R() - 0.5) * len * 0.8, py - len);
    g.stroke();
  }
}

export function paintRock(g, G, R, k) {
  const { u } = G;
  g.fillStyle = '#04100f';
  g.beginPath();
  g.moveTo(k.x - k.r, k.y + 1);
  g.bezierCurveTo(k.x - k.r * 0.85, k.y - k.r * 0.48, k.x - k.r * 0.15, k.y - k.r * 0.62, k.x + k.r * 0.3, k.y - k.r * 0.46);
  g.bezierCurveTo(k.x + k.r * 0.8, k.y - k.r * 0.35, k.x + k.r, k.y - k.r * 0.1, k.x + k.r * 1.08, k.y + 1);
  g.quadraticCurveTo(k.x, k.y + k.r * 0.2, k.x - k.r, k.y + 1);
  g.fill();
  g.strokeStyle = 'rgba(116,172,160,0.3)';
  g.lineWidth = 0.9 * u;
  g.beginPath();
  g.moveTo(k.x - k.r * 0.55, k.y - k.r * 0.39);
  g.quadraticCurveTo(k.x + k.r * 0.2, k.y - k.r * 0.66, k.x + k.r * 0.78, k.y - k.r * 0.24);
  g.stroke();
  for (let i = 0; i < 28; i++) {
    g.fillStyle = rgba([28, 76, 58], 0.2 + R() * 0.4);
    g.fillRect(k.x + (R() - 0.5) * k.r * 1.4, k.y - R() * k.r * 0.4, 1.4 * u, 0.9 * u);
  }
}

function paintMid(g, G, R) {
  const { W, H, u, hz } = G;
  const wh = H - hz;
  mound(g, G, R, W * 0.60, hz + wh * 0.035, 54 * u, [6, 22, 22]);
  mound(g, G, R, W * 0.42, hz + wh * 0.012, 38 * u, [9, 27, 28]);
  rootTree(g, G, R, { x: W * 0.925, base: hz + wh * 0.13, h: Math.min(H * 0.27, 245 * u), w: 29 * u, dir: -1, color: [4, 18, 19], roots: 9 });
  mound(g, G, R, W * 0.94, hz + wh * 0.145, 64 * u, [3, 15, 15]);
  rootTree(g, G, R, { x: W * 0.045, base: hz + wh * 0.205, h: Math.min(hz * 0.9 + wh * 0.12, 500 * u), w: 52 * u, dir: 1, color: [2, 12, 13], roots: 12 });
  mound(g, G, R, W * 0.04, hz + wh * 0.225, 88 * u, [2, 11, 11]);
  for (const k of G.rocks) paintRock(g, G, R, k);
}

// ───────────────────────── premier plan ─────────────────────────
function paintBank(g, G, R, fn, x0, x1) {
  const { H, u } = G;
  g.beginPath();
  g.moveTo(x0, H + 40);
  for (let x = x0; x <= x1; x += 3) g.lineTo(x, Math.min(fn(x), H + 20));
  g.lineTo(x1, H + 40);
  g.closePath();
  const gr = g.createLinearGradient(0, H * 0.82, 0, H);
  gr.addColorStop(0, '#061514');
  gr.addColorStop(0.5, '#030b0b');
  gr.addColorStop(1, '#010505');
  g.fillStyle = gr;
  g.fill();
  g.save();
  g.clip();
  for (let i = 0; i < 520; i++) {
    const x = lerp(x0, x1, R());
    const y = fn(x) + R() * R() * H * 0.12;
    if (y > H + 5) continue;
    g.fillStyle = rgba(R() < 0.3 ? [34, 78, 62] : [0, 4, 4], 0.14 + R() * 0.3);
    g.beginPath(); g.ellipse(x, y, (0.8 + R() * 4) * u, (0.5 + R() * 1.7) * u, (R() - 0.5), 0, TAU); g.fill();
  }
  g.restore();
}

function paintFore(g, G, R) {
  const { W, H, u } = G;
  paintBank(g, G, R, G.rightBank, W * 0.48, W + 4);
  paintBank(g, G, R, G.leftBank, -4, W * 0.66);
  // racines proches qui plongent dans l'eau
  limb(g, G, [-20 * u, H * 0.865, W * 0.14, H * 0.82, W * 0.25, H * 0.935, W * 0.40, H * 0.905], 24 * u, 4 * u, [2, 9, 9], 21);
  limb(g, G, [-10 * u, H * 0.94, W * 0.12, H * 0.89, W * 0.2, H * 0.99, W * 0.3, H * 1.02], 15 * u, 6 * u, [1, 6, 6], 33, false);
  limb(g, G, [W + 20 * u, H * 0.9, W * 0.9, H * 0.868, W * 0.84, H * 0.955, W * 0.72, H * 0.945], 19 * u, 3.5 * u, [2, 9, 9], 45);
}

export function buildScene(G, dpr) {
  const R = mulberry32(SEED);
  const [sky, sg] = layer(G, dpr);
  paintSky(sg, G, R);
  const [far, fg] = layer(G, dpr);
  paintFar(fg, G, R);
  const [mid, mg] = layer(G, dpr);
  paintMid(mg, G, R);
  const [fore, og] = layer(G, dpr);
  paintFore(og, G, R);

  // Source des reflets : à demi-résolution, volontairement douce.
  const refl = makeCanvas(G.W * 0.75, G.H * 0.75);
  const rg = refl.getContext('2d');
  rg.drawImage(sky, 0, 0, refl.width, refl.height);
  rg.drawImage(far, 0, 0, refl.width, refl.height);
  rg.drawImage(mid, 0, 0, refl.width, refl.height);

  return { sky, far, mid, fore, refl };
}
