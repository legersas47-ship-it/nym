// Le ciel en mouvement : une géante qui tourne et traverse la nuit, ses satellites,
// des lunes plus rapides, des aurores, des étoiles filantes et des îles à la dérive.
import { TAU, clamp, lerp, mulberry32, noise1, rgba, mix, glow, makeCanvas, taper, rand, waitTime } from './util.js';
import { instrument } from './theme.js';

const TW = 256, TH = 128;
const MAIN_PERIOD = 38 * 60; // une traversée complète du ciel
const SPIN_PERIOD = 80; // un tour de la planète sur elle-même
const PHASE_PERIOD = 26 * 60;

function surface(spec, seed) {
  const R = mulberry32(seed + 77);
  const lattice = Float32Array.from({ length: 64 * 33 }, () => R());
  // bruit raccordable en longitude
  const n2 = (x, y, cx, cy) => {
    const fx = (x / TW) * cx, fy = (y / TH) * cy;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    let tx = fx - ix, ty = fy - iy;
    tx *= tx * (3 - 2 * tx); ty *= ty * (3 - 2 * ty);
    const v = (i, j) => lattice[((j % 33 + 33) % 33) * 64 + (((i % cx) + cx) % cx)];
    return lerp(lerp(v(ix, iy), v(ix + 1, iy), tx), lerp(v(ix, iy + 1), v(ix + 1, iy + 1), tx), ty);
  };
  const fbm = (x, y, c) => n2(x, y, c, c / 2) * 0.55 + n2(x, y, c * 2, c) * 0.3 + n2(x, y, c * 4, c * 2) * 0.15;
  const storms = Array.from({ length: 3 }, () => ({ x: R() * TW, y: TH * (0.25 + R() * 0.5), r: 6 + R() * 13 }));
  const craters = Array.from({ length: 38 }, () => ({ x: R() * TW, y: R() * TH, r: 1.5 + R() * R() * 11 }));
  const freq = 5 + R() * 7;
  const tex = new Uint8Array(TW * TH * 3);
  const [lo, mid, hi] = spec.colors;
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      let v;
      if (spec.kind === 'gas') {
        const warp = (fbm(x, y, 8) - 0.5) * 0.9;
        v = 0.5 + 0.27 * Math.sin((y / TH) * freq * Math.PI + warp * 5) + 0.16 * Math.sin((y / TH) * freq * 2.7 * Math.PI + warp * 9) + (fbm(x * 1, y * 3, 16) - 0.5) * 0.45;
        for (const s of storms) {
          let dx = Math.abs(x - s.x); dx = Math.min(dx, TW - dx);
          const d = Math.hypot(dx / 1.8, y - s.y) / s.r;
          if (d < 1) v = lerp(v, 0.9 - 0.55 * Math.abs(Math.sin(d * 7)), 1 - d * d);
        }
      } else if (spec.kind === 'rock') {
        v = 0.2 + fbm(x, y, 8) * 0.75 + (fbm(x, y, 16) - 0.5) * 0.4;
        for (const c of craters) {
          let dx = Math.abs(x - c.x); dx = Math.min(dx, TW - dx);
          const d = Math.hypot(dx, y - c.y) / c.r;
          if (d < 1) v -= 0.24 * (1 - d); else if (d < 1.3) v += 0.17 * (1.3 - d) / 0.3;
        }
      } else {
        const land = fbm(x, y, 8);
        const cloud = fbm(x + fbm(x, y, 8) * 40, y * 2.2, 16);
        v = (land > 0.53 ? 0.42 + (land - 0.53) * 1.4 : 0.14 + land * 0.2) + Math.max(0, cloud - 0.52) * 2.6;
      }
      v = clamp(v);
      const c = v < 0.5 ? mix(lo, mid, v * 2) : mix(mid, hi, (v - 0.5) * 2);
      const i = (y * TW + x) * 3;
      tex[i] = c[0]; tex[i + 1] = c[1]; tex[i + 2] = c[2];
    }
  }
  return tex;
}

// Sphère recalculée quelques fois par seconde : la surface tourne et le terminateur avance.
class Globe {
  constructor(spec, seed, diameter) {
    const D = Math.max(24, Math.min(220, Math.round(diameter)));
    this.D = D;
    this.tex = surface(spec, seed);
    this.canvas = makeCanvas(D, D);
    this.g = this.canvas.getContext('2d');
    this.image = this.g.createImageData(D, D);
    const px = [];
    const tilt = (mulberry32(seed)() - 0.5) * 0.7;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let j = 0; j < D; j++) {
      for (let i = 0; i < D; i++) {
        const x = ((i + 0.5) / D) * 2 - 1, y = ((j + 0.5) / D) * 2 - 1;
        const r2 = x * x + y * y;
        if (r2 >= 1) continue;
        const z = Math.sqrt(1 - r2);
        const rx = x * ct + y * st, ry = -x * st + y * ct;
        const lon = Math.atan2(rx, z) / TAU;
        const ty = Math.min(TH - 1, Math.floor((Math.asin(ry) / Math.PI + 0.5) * TH));
        const edge = clamp((1 - Math.sqrt(r2)) * D * 0.5);
        px.push([(j * D + i) * 4, (lon + 1) * TW, ty * TW, x, y, z, edge]);
      }
    }
    this.px = px;
    this.key = '';
  }

  render(spin, phase) {
    const key = `${Math.floor(spin * TW * 2)}|${Math.floor(phase * 600)}`;
    if (key === this.key) return;
    this.key = key;
    // le soleil caché tourne autour de la planète : les phases se succèdent sans nouvelle lune noire
    const a = Math.sin(phase * TAU) * 1.75;
    const lx = Math.sin(a), lz = Math.cos(a), ly = -0.42;
    const norm = Math.hypot(lx, ly, lz);
    const data = this.image.data, tex = this.tex;
    const shift = spin * TW;
    for (const p of this.px) {
      const at = p[0];
      const t = (p[2] + ((p[1] + shift) % TW | 0)) * 3;
      let lit = (p[3] * lx + p[4] * ly + p[5] * lz) / norm;
      lit = clamp((lit + 0.18) / 0.9);
      const limb = 0.55 + 0.45 * p[5];
      const k = (0.09 + 0.91 * lit) * limb;
      const rim = Math.pow(1 - p[5], 3) * lit * 70;
      data[at] = tex[t] * k + rim * 0.7;
      data[at + 1] = tex[t + 1] * k + rim;
      data[at + 2] = tex[t + 2] * k + rim + (1 - lit) * 9;
      data[at + 3] = 255 * p[6];
    }
    this.g.putImageData(this.image, 0, 0);
  }
}

// ───────────── îles flottantes ─────────────
function paintIsle(w, u, seed, dpr) {
  const R = mulberry32(seed);
  const cw = w * 2.4, ch = w * 2.3;
  const c = makeCanvas(cw * dpr, ch * dpr);
  const g = instrument(c.getContext('2d'));
  g.scale(dpr, dpr);
  const x = cw / 2, y = ch * 0.34;
  g.fillStyle = '#10282b';
  g.beginPath();
  g.moveTo(x - w, y);
  g.bezierCurveTo(x - w * 0.5, y - w * 0.16, x + w * 0.5, y - w * 0.2, x + w, y);
  const n = 14;
  for (let i = n; i >= 0; i--) {
    const px = x - w + (i / n) * w * 2;
    const belly = Math.sin((i / n) * Math.PI);
    g.lineTo(px, y + belly * w * (0.28 + R() * 0.46));
  }
  g.closePath();
  g.fill();
  for (let i = 0; i < 70; i++) {
    const px = x + (R() - 0.5) * w * 1.5;
    const top = y + R() * w * 0.34;
    const len = (6 + R() * R() * w * 0.9);
    g.strokeStyle = rgba([14, 36, 39], 0.4 + R() * 0.5);
    g.lineWidth = (0.4 + R()) * u;
    g.beginPath(); g.moveTo(px, top);
    g.bezierCurveTo(px + 3, top + len * 0.4, px - 5, top + len * 0.7, px + (R() - 0.5) * 14, top + len);
    g.stroke();
  }
  g.fillStyle = '#0c2224';
  for (let i = 0; i < 5; i++) {
    const px = x + (R() - 0.5) * w * 1.4;
    const h = w * (0.18 + R() * 0.45);
    const lean = (R() - 0.5) * h * 0.5;
    taper(g, [px, y - w * 0.08, px, y - h * 0.5, px + lean, y - h * 0.6, px + lean, y - h], w * 0.045, 1, 10);
    g.beginPath(); g.ellipse(px + lean, y - h, w * (0.08 + R() * 0.13), w * 0.05, (R() - 0.5) * 0.4, 0, TAU); g.fill();
  }
  g.strokeStyle = 'rgba(120,180,170,0.34)';
  g.lineWidth = 0.9 * u;
  g.beginPath(); g.moveTo(x - w, y); g.bezierCurveTo(x - w * 0.5, y - w * 0.16, x + w * 0.5, y - w * 0.2, x + w, y); g.stroke();
  for (let i = 0; i < 7; i++) glow(g, [120, 228, 200], x + (R() - 0.5) * w * 1.3, y + R() * w * 0.3, (2 + R() * 3) * u, 0.5);
  return { canvas: c, w: cw, h: ch };
}

export class Sky {
  constructor(G, desc, arrivedAt, dpr) {
    this.G = G;
    this.desc = desc;
    this.arrivedAt = arrivedAt;
    const { W, u, hz } = G;
    const p = desc.planet;
    this.R = p.radius * u;
    this.main = new Globe(p, desc.seed, this.R * 2 * Math.min(dpr, 1.6));
    const R = mulberry32(desc.seed + 5);
    this.sats = Array.from({ length: p.satellites }, (_, i) => ({
      dist: 1.55 + i * 0.55 + R() * 0.2, r: this.R * (0.09 + R() * 0.08), period: 70 + i * 55 + R() * 40, offset: R(), tilt: (R() - 0.5) * 0.7, flat: 0.2 + R() * 0.2,
    }));
    this.satGlobe = new Globe({ kind: 'rock', colors: [[54, 62, 66], [122, 136, 134], [206, 216, 208]] }, desc.seed + 31, 40);
    this.satGlobe.render(0, 0.1);
    this.moons = desc.moons.map((m, i) => {
      const globe = new Globe({ kind: 'rock', colors: [mix(m.color, [0, 0, 0], 0.68), mix(m.color, [0, 0, 0], 0.3), m.color] }, desc.seed + 100 + i, m.radius * u * 2 * Math.min(dpr, 1.6));
      return { ...m, globe, r: m.radius * u };
    });
    this.isles = [];
    if (desc.horizon === 'flottants') {
      for (let i = 0; i < 4; i++) {
        const w = (26 + R() * R() * 70) * u;
        this.isles.push({ ...paintIsle(w, u, desc.seed + 300 + i, dpr), x: R(), y: hz * (0.4 + R() * 0.4), speed: (1.2 + R() * 2.8) * u, ph: R() * TAU });
      }
    }
    this.meteor = null;
    this.meteorIn = waitTime(25, 70);
    this.pos = { x: W * 0.7, y: hz * 0.35 };
  }

  // Les positions suivent l'horloge réelle : le ciel a avancé pendant l'absence.
  locate(now = Date.now()) {
    const { W, hz } = this.G;
    const since = (now - this.arrivedAt) / 1000;
    // à l'arrivée, elle se montre du côté opposé au grand arbre
    const start = this.desc.mirror ? 0.34 : this.G.land ? 0.68 : 0.66;
    const p = ((start + since / MAIN_PERIOD) % 1 + 1) % 1;
    const margin = this.R * (this.desc.planet.rings ? 2.4 : 1.4);
    this.pos = { x: lerp(-margin, W + margin, p), y: hz * (0.82 - 0.52 * Math.sin(Math.PI * p)) };
    this.since = since;
  }

  drawAurora(ctx, t, strength) {
    if (!this.desc.aurora || strength <= 0.02) return;
    const { W, hz, u } = this.G;
    for (let band = 0; band < 3; band++) {
      const base = hz * (0.2 + band * 0.13);
      for (let i = 0; i <= 26; i++) {
        const x = (i / 26) * W;
        const wave = noise1(i * 0.23 + t * 0.045 + band * 9);
        const y = base + wave * 46 * u;
        const a = Math.pow(clamp(0.5 + 0.8 * noise1(i * 0.31 - t * 0.07 + band * 4)), 2) * 0.17 * strength;
        glow(ctx, band === 1 ? [90, 180, 230] : [80, 230, 170], x, y, 15 * u, a, (55 + wave * 22) * u);
      }
    }
  }

  ring(ctx, x, y, front) {
    const R = this.R;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.34);
    const [, mid, hi] = this.desc.planet.colors;
    [[1.42, 0.1, 0.34], [1.58, 0.17, 0.46], [1.8, 0.05, 0.24], [1.95, 0.09, 0.17]].forEach(([k, w, a], i) => {
      ctx.strokeStyle = rgba(i % 2 ? hi : mid, a);
      ctx.lineWidth = R * w;
      ctx.beginPath();
      ctx.ellipse(0, 0, R * k, R * k * 0.25, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
      ctx.stroke();
    });
    ctx.restore();
  }

  drawBodies(ctx, glowMul, clear = 1) {
    const raw = ctx.__raw;
    ctx.__raw = true; // les astres gardent leurs couleurs propres
    const { W, hz, u } = this.G;
    const since = this.since;
    for (const m of this.moons) {
      const p = (((m.offset + since / m.period) % 1) + 1) % 1;
      const x = lerp(-m.r * 3, W + m.r * 3, p), y = hz * (m.height + 0.34 * (1 - Math.sin(Math.PI * p)));
      m.globe.render(since / (SPIN_PERIOD * 1.7), 0.07 + m.offset * 0.2);
      glow(ctx, m.color, x, y, m.r * 3.4, 0.17 * glowMul * clear);
      ctx.drawImage(m.globe.canvas, x - m.r, y - m.r, m.r * 2, m.r * 2);
    }
    const { x, y } = this.pos;
    const R = this.R, p = this.desc.planet;
    glow(ctx, p.halo, x, y, R * 4.6, 0.19 * glowMul * clear);
    glow(ctx, p.halo, x, y, R * 1.9, 0.2 * glowMul * clear);
    this.main.render(since / SPIN_PERIOD, 0.09 + since / PHASE_PERIOD);
    const orbit = this.sats.map((s) => {
      const a = (since / s.period + s.offset) * TAU;
      const ox = Math.cos(a) * R * s.dist, oy = Math.sin(a) * R * s.dist * s.flat;
      return { x: x + ox * Math.cos(s.tilt) - oy * Math.sin(s.tilt), y: y + ox * Math.sin(s.tilt) + oy * Math.cos(s.tilt), r: s.r * (1 + Math.sin(a) * 0.18), front: Math.sin(a) > 0 };
    });
    const sat = (o) => ctx.drawImage(this.satGlobe.canvas, o.x - o.r, o.y - o.r, o.r * 2, o.r * 2);
    orbit.filter((o) => !o.front).forEach(sat);
    if (p.rings) this.ring(ctx, x, y, false);
    ctx.drawImage(this.main.canvas, x - R, y - R, R * 2, R * 2);
    if (p.rings) this.ring(ctx, x, y, true);
    for (const o of orbit.filter((q) => q.front)) {
      // l'ombre portée du satellite glisse sur la géante
      if (Math.hypot(o.x - x, o.y - y) < R * 0.9) {
        const sx = o.x + o.r * 1.5, sy = o.y + o.r * 1.1;
        if (Math.hypot(sx - x, sy - y) < R - o.r) {
          ctx.fillStyle = 'rgba(0,6,10,0.42)';
          ctx.beginPath(); ctx.arc(sx, sy, o.r * 0.9, 0, TAU); ctx.fill();
        }
      }
      sat(o);
    }
    ctx.__raw = raw; // la brume, elle, prend la teinte du monde
    // atmosphère : près de l'horizon, la brume avale les astres
    glow(ctx, [52, 104, 102], x, hz, R * 3.4, 0.2 * clamp((y / hz - 0.4) * 2), R * 1.5);
    return u;
  }

  drawMeteor(ctx, dt, clear) {
    const { W, hz, u } = this.G;
    this.meteorIn -= dt;
    if (this.meteorIn <= 0 && !this.meteor) {
      this.meteorIn = waitTime(35, 110);
      if (clear > 0.45) this.meteor = { x: rand(W * 0.1, W * 0.9), y: rand(hz * 0.04, hz * 0.4), vx: rand(160, 330) * u * (Math.random() < 0.5 ? -1 : 1), vy: rand(60, 150) * u, age: 0, len: rand(0.7, 1.5) };
    }
    const m = this.meteor;
    if (!m) return;
    m.age += dt;
    if (m.age > m.len) { this.meteor = null; return; }
    m.x += m.vx * dt; m.y += m.vy * dt;
    const a = Math.sin(Math.PI * (m.age / m.len)) * clear;
    const gr = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 0.24, m.y - m.vy * 0.24);
    gr.addColorStop(0, rgba([226, 244, 240], a * 0.85));
    gr.addColorStop(1, rgba([150, 200, 200], 0));
    ctx.strokeStyle = gr;
    ctx.lineWidth = 1.1 * u;
    ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x - m.vx * 0.24, m.y - m.vy * 0.24); ctx.stroke();
    glow(ctx, [196, 236, 230], m.x, m.y, 6 * u, a * 0.7);
  }

  drawIsles(ctx, t, dt, windX) {
    const { W } = this.G;
    for (const s of this.isles) {
      const span = W + s.w;
      s.x = (((s.x + ((s.speed * (1 + windX) * dt) / span)) % 1) + 1) % 1;
      const x = s.x * span - s.w, y = s.y + Math.sin(t * 0.16 + s.ph) * 7 * this.G.u - s.h * 0.34;
      ctx.drawImage(s.canvas, x, y, s.w, s.h);
    }
  }
}
