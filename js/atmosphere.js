// Eau, reflets, ondulations, nuages, brume, pluie, gouttes, spores et éclairs.
import { TAU, clamp, lerp, mulberry32, noise1, rgba, glow, makeCanvas, rand, chance, smooth } from './util.js';
import { mapRGB } from './theme.js';

// Bruit fractal raccordable horizontalement, avec enveloppe verticale douce.
function noiseTexture(w, h, color, seed, sharp = 1.4) {
  color = mapRGB(color);
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const R = mulberry32(seed);
  const octaves = [[4, 3, 0.52], [8, 6, 0.27], [16, 11, 0.14], [32, 21, 0.07]].map(([cx, cy, a]) => ({
    cx, cy, a, v: Float32Array.from({ length: cx * (cy + 1) }, () => R()),
  }));
  for (let y = 0; y < h; y++) {
    const env = Math.pow(Math.sin(Math.PI * ((y + 0.5) / h)), 1.3);
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (const o of octaves) {
        const fx = (x / w) * o.cx, fy = (y / h) * (o.cy - 1);
        const ix = fx | 0, iy = fy | 0;
        let tx = fx - ix, ty = fy - iy;
        tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        const a = o.v[iy * o.cx + ix], b = o.v[iy * o.cx + ((ix + 1) % o.cx)];
        const d = o.v[(iy + 1) * o.cx + ix], e = o.v[(iy + 1) * o.cx + ((ix + 1) % o.cx)];
        n += lerp(lerp(a, b, tx), lerp(d, e, tx), ty) * o.a;
      }
      const i = (y * w + x) * 4;
      img.data[i] = color[0]; img.data[i + 1] = color[1]; img.data[i + 2] = color[2];
      img.data[i + 3] = 255 * clamp((n - 0.36) * sharp * 2) * env;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

export class Atmosphere {
  constructor(G, quality = 1) {
    this.G = G;
    this.quality = quality;
    this.cloudDark = noiseTexture(256, 128, [3, 13, 17], 11, 1.9);
    this.cloudLit = noiseTexture(256, 128, [70, 112, 114], 11, 1.4);
    this.mistA = noiseTexture(256, 96, [96, 146, 142], 23, 1.5);
    this.mistB = noiseTexture(256, 96, [132, 176, 168], 47, 1.35);
    this.scroll = [rand(1000), rand(1000), rand(1000), rand(1000), rand(1000), rand(1000)];
    this.ripples = [];
    this.drops = [];
    this.drips = [];
    this.spores = [];
    this.splashes = [];
    this.tips = [];
    this.bolt = null;
    this.flashX = 0.5;
    this.resonance = null;
    this.moon = { x: G.W * 0.7, k: 1 };
    const R = mulberry32(404);
    const { W, u, hz, H } = G;
    this.twinkles = Array.from({ length: 26 }, () => ({ x: R() * W, y: R() * R() * hz * 0.75, s: 0.6 + R() * 0.9, f: 0.3 + R(), p: R() * TAU }));
    this.glints = Array.from({ length: 90 }, () => ({ d: Math.pow(R(), 1.5), ox: (R() - 0.5), p: R() * TAU, f: 0.4 + R() * 1.1 }));
    this.puddles = [];
    for (let i = 0; i < 40 && this.puddles.length < 9; i++) {
      const x = R() * W, y = G.groundY(x) + (18 + R() * 70) * u;
      if (y < H - 6) this.puddles.push({ x, y, rx: (14 + R() * 34) * u, p: R() * TAU });
    }
  }

  // ── ciel ───────────────────────────────────────────────────────
  drawSkyFx(ctx, sim, t) {
    const { W, u, hz } = this.G;
    const clear = 1 - sim.cloud * 0.85;
    for (const s of this.twinkles) {
      const a = (0.2 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(t * s.f + s.p), 3)) * clear;
      ctx.fillStyle = rgba([215, 238, 234], a);
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    // lueur d'horizon qui suit la marée de lumière
    glow(ctx, [62, 128, 118], W * (0.58 + 0.12 * noise1(sim.t / 500)), hz, W * 0.9, 0.04 + sim.light * 0.16, hz * 0.22);
  }

  drawClouds(ctx, sim, dt) {
    const { W, hz } = this.G;
    const speed = 1.6 + Math.abs(sim.windX) * 22;
    const dir = sim.dir;
    const band = (i, tex, y, h, sw, k, a) => {
      if (a <= 0.01) return;
      this.scroll[i] += dt * speed * k * dir;
      const o = ((this.scroll[i] % sw) + sw) % sw;
      ctx.globalAlpha = clamp(a);
      for (let x = -o; x < W; x += sw) ctx.drawImage(tex, x, y, sw + 1, h);
    };
    const s = Math.max(W, 520);
    band(0, this.cloudLit, hz * 0.28, hz * 0.62, s * 1.7, 0.4, 0.1 + sim.cloud * 0.16 + sim.flash * 0.5);
    band(1, this.cloudDark, -hz * 0.12, hz * 0.7, s * 1.5, 0.75, 0.12 + sim.cloud * 0.9);
    band(2, this.cloudDark, hz * 0.14, hz * 0.58, s * 2.1, 1.1, smooth(0.25, 0.95, sim.cloud) * 0.92);
    band(3, this.cloudLit, -hz * 0.02, hz * 0.5, s * 1.15, 1.35, smooth(0.45, 1, sim.cloud) * 0.12 + sim.flash * 0.3);
    ctx.globalAlpha = 1;
  }

  lightning(ev) {
    const { W, hz, u } = this.G;
    this.flashX = ev.x;
    if (!ev.bolt) return;
    const pts = [[W * ev.x, hz * rand(0.2, 0.4)]];
    while (pts[pts.length - 1][1] < hz - 20 * u) {
      const [x, y] = pts[pts.length - 1];
      pts.push([x + rand(-11, 11) * u, y + rand(8, 20) * u]);
    }
    this.bolt = pts;
  }

  drawLightningSky(ctx, sim) {
    if (sim.flash <= 0.01) { if (sim.flickers.length === 0) this.bolt = null; return; }
    const { W, hz, u } = this.G;
    glow(ctx, [150, 196, 206], W * this.flashX, hz * 0.4, W * 0.75, sim.flash * 0.5, hz * 0.55);
    if (this.bolt && sim.flash > 0.2) {
      ctx.strokeStyle = rgba([210, 236, 238], sim.flash * 0.75);
      ctx.lineWidth = 0.9 * u;
      ctx.beginPath();
      this.bolt.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  }

  // ── eau ────────────────────────────────────────────────────────
  drawWater(ctx, sim, t, refl, glowMul) {
    const { W, H, u, hz, depth } = this.G;
    const k = refl.width / W;
    const rough = Math.abs(sim.windX) * 1.3 + sim.rain * 0.7;
    ctx.fillStyle = '#04100f';
    ctx.fillRect(0, hz, W, H - hz);
    let y = hz;
    while (y < H) {
      const d = depth(y);
      const step = 1.5 + d * 1.8 * (this.quality < 1 ? 1.6 : 1);
      const srcY = clamp(hz - (y - hz) * 0.94 - step, 0, hz - 1);
      const amp = (0.35 + d * (2.2 + rough * 7)) * u;
      const off = Math.sin(y * (0.3 - d * 0.21) / u - t * 1.35) * amp + Math.sin(y * 0.093 / u + t * 0.62) * amp * 0.8 + noise1(y * 0.21 / u + t * 0.8) * amp * rough * 0.7;
      const pad = 18 * u;
      ctx.drawImage(refl, 0, srcY * k, refl.width, Math.max(1, step * k), off - pad, y, W + pad * 2, step + 0.8);
      y += step;
    }
    const shade = ctx.createLinearGradient(0, hz, 0, H);
    shade.addColorStop(0, 'rgba(4,24,26,0.04)');
    shade.addColorStop(0.35, 'rgba(3,18,20,0.26)');
    shade.addColorStop(0.72, 'rgba(2,12,14,0.68)');
    shade.addColorStop(1, 'rgba(1,8,10,0.86)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, hz, W, H - hz);

    // reflet brisé de la lune
    const mx = this.moon.x;
    const clear = (1 - sim.cloud * 0.9) * glowMul * this.moon.k;
    ctx.lineCap = 'round';
    for (const g of this.glints) {
      const gy = hz + 3 + g.d * (H - hz) * 0.8;
      const a = Math.pow(0.5 + 0.5 * Math.sin(t * g.f + g.p), 4) * (1 - g.d * 0.75) * 0.55 * clear;
      if (a < 0.02) continue;
      const spread = (14 + g.d * 80 + rough * 40) * u;
      const x = mx + g.ox * spread + Math.sin(t * 0.7 + g.p) * 3 * u;
      const len = (2 + g.d * 15) * u * (1 - Math.abs(g.ox));
      ctx.strokeStyle = rgba([158, 206, 194], a);
      ctx.lineWidth = (0.6 + g.d * 0.7) * u;
      ctx.beginPath(); ctx.moveTo(x - len, gy); ctx.lineTo(x + len, gy); ctx.stroke();
    }
    // risées du vent
    const w = Math.abs(sim.windX);
    if (w > 0.12) {
      ctx.strokeStyle = rgba([120, 170, 165], (w - 0.12) * 0.18);
      ctx.lineWidth = 0.7 * u;
      ctx.beginPath();
      for (let i = 0; i < 46; i++) {
        const d = ((i * 0.618) % 1) ** 1.3;
        const yy = hz + 5 + d * (H - hz) * 0.85;
        const x = ((((i * 137.7 * u + t * sim.windX * (30 + d * 80) * u) % (W + 100)) + W + 100) % (W + 100)) - 50;
        const len = (6 + d * 34) * u;
        ctx.moveTo(x, yy); ctx.lineTo(x + len, yy + 0.5);
      }
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    // ligne de rive de l'horizon
    ctx.fillStyle = 'rgba(96,150,142,0.17)';
    ctx.fillRect(0, hz, W, 0.8);

    if (this.resonance) {
      const r = this.resonance;
      const p = r.age / r.len;
      ctx.strokeStyle = rgba([140, 232, 212], Math.sin(Math.PI * p) * 0.2 * glowMul);
      ctx.lineWidth = u;
      for (let i = 0; i < 3; i++) {
        const rr = Math.max(0, p - i * 0.1) * W * 0.75;
        ctx.beginPath(); ctx.ellipse(r.x, r.y, rr, rr * 0.16, 0, 0, TAU); ctx.stroke();
      }
    }
  }

  // Reflet étiré d'une source lumineuse proche de l'eau.
  reflect(ctx, color, x, y, r, alpha) {
    if (y < this.G.hz || y > this.G.groundY(x)) return;
    glow(ctx, color, x, y, r * 0.55, alpha * 0.55, r * 2.2);
  }

  // ── ondulations ────────────────────────────────────────────────
  ripple(x, y, size = 1, str = 1) {
    const { G } = this;
    if (y <= G.hz + 1 || y >= G.groundY(x) - 2) return false;
    if (this.ripples.length > 150) this.ripples.shift();
    const sc = 0.18 + G.depth(y) * 0.95;
    this.ripples.push({ x, y, age: 0, life: 0.9 + size * 0.8, max: (7 + size * 17) * sc * G.u, str, rings: size > 1.2 ? 3 : 1 });
    return true;
  }

  drawRipples(ctx, dt) {
    const u = this.G.u;
    ctx.lineWidth = 0.8 * u;
    for (const r of this.ripples) {
      r.age += dt;
      const p = r.age / r.life;
      if (p >= 1) continue;
      for (let i = 0; i < r.rings; i++) {
        const q = p - i * 0.17;
        if (q <= 0) continue;
        const rr = r.max * Math.pow(q, 0.62);
        ctx.strokeStyle = rgba([150, 202, 194], (1 - p) * 0.42 * r.str);
        ctx.beginPath(); ctx.ellipse(r.x, r.y, rr, rr * 0.24, 0, 0, TAU); ctx.stroke();
      }
    }
    this.ripples = this.ripples.filter((r) => r.age < r.life);
  }

  // ── brume ──────────────────────────────────────────────────────
  mist(ctx, i, tex, y, h, alpha, speed, sw, dt, sim) {
    const { W } = this.G;
    this.scroll[i] += dt * (speed + sim.windX * speed * 5);
    if (alpha <= 0.01) return;
    const o = ((this.scroll[i] % sw) + sw) % sw;
    ctx.globalAlpha = clamp(alpha);
    for (let x = -o; x < W; x += sw) ctx.drawImage(tex, x, y, sw + 1, h);
    ctx.globalAlpha = 1;
  }

  drawHorizonMist(ctx, sim, dt) {
    const { W, u, hz } = this.G;
    const s = Math.max(W, 500);
    this.mist(ctx, 4, this.mistA, hz - 78 * u, 126 * u, 0.17 + sim.fog * 0.65, 3.2, s * 1.35, dt, sim);
    if (sim.fog > 0.3) {
      const a = (sim.fog - 0.3) * 0.7;
      const gr = ctx.createLinearGradient(0, hz - 220 * u, 0, hz + 130 * u);
      gr.addColorStop(0, 'rgba(48,86,86,0)');
      gr.addColorStop(0.62, `rgba(58,98,96,${a * 0.75})`);
      gr.addColorStop(1, 'rgba(48,86,86,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(0, hz - 220 * u, W, 350 * u);
    }
  }

  drawLowMist(ctx, sim, dt) {
    const { W, H, u, hz } = this.G;
    const s = Math.max(W, 500);
    const wh = H - hz;
    this.mist(ctx, 5, this.mistB, hz + wh * 0.07, 92 * u, sim.fog * 0.36, -4.4, s * 1.65, dt, sim);
    ctx.save();
    ctx.translate(W, 0); ctx.scale(-1, 1);
    this.mist(ctx, 3, this.mistA, hz + wh * 0.34, 130 * u, smooth(0.34, 0.95, sim.fog) * 0.32, 2.2, s * 2.1, 0, sim);
    ctx.restore();
  }

  // ── pluie ──────────────────────────────────────────────────────
  spawnDrop(anywhere) {
    const { W, H, hz, u } = this.G;
    const r = Math.random();
    const z = r < 0.48 ? 0 : r < 0.84 ? 1 : 2;
    const floor = z === 0 ? hz + 3 + Math.pow(Math.random(), 1.5) * (H - hz) * 0.25 : z === 1 ? hz + (H - hz) * rand(0.22, 0.7) : rand(hz + (H - hz) * 0.68, H * 1.06);
    return {
      z, floor, x: rand(-W * 0.2, W * 1.2),
      y: anywhere ? rand(-30, floor) : rand(-H * 0.25, -10),
      v: [430, 640, 900][z] * u * rand(0.88, 1.12),
      len: [7, 13, 23][z] * u * rand(0.8, 1.2),
    };
  }

  rainTarget(sim) {
    const { W, H } = this.G;
    return Math.round(Math.pow(sim.rain, 1.25) * 460 * this.quality * clamp((W * H) / 330000, 0.8, 1.8));
  }

  // S'il pleuvait déjà, la pluie est là dès la première image.
  prime(sim) {
    this.drops = Array.from({ length: this.rainTarget(sim) }, () => this.spawnDrop(true));
  }

  updateRain(ctx, sim, dt) {
    const { H } = this.G;
    const target = this.rainTarget(sim);
    // les premières gouttes arrivent une à une
    for (let i = 0; i < 6 && this.drops.length < target; i++) this.drops.push(this.spawnDrop(false));
    const slant = sim.windX * 0.34;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.y += d.v * dt;
      d.x += d.v * slant * dt;
      if (d.y >= d.floor) {
        if (d.floor < H && chance([0.45, 0.6, 0.75][d.z])) {
          if (!this.ripple(d.x, d.floor, d.z * 0.22, 0.55 + d.z * 0.2) && d.z > 0 && this.splashes.length < 40) this.splashes.push({ x: d.x, y: Math.max(d.floor, this.G.groundY(d.x)), age: 0 });
        }
        if (this.drops.length > target) this.drops.splice(i, 1);
        else this.drops[i] = this.spawnDrop(false);
      }
    }
    return slant;
  }

  drawRain(ctx, layers, slant) {
    const u = this.G.u;
    for (const z of layers) {
      ctx.strokeStyle = ['rgba(142,186,188,0.17)', 'rgba(158,202,202,0.23)', 'rgba(176,216,214,0.27)'][z];
      ctx.lineWidth = [0.55, 0.75, 1.05][z] * u;
      ctx.beginPath();
      for (const d of this.drops) {
        if (d.z !== z) continue;
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * slant, d.y - d.len);
      }
      ctx.stroke();
    }
  }

  drawSplashes(ctx, dt) {
    const u = this.G.u;
    ctx.fillStyle = 'rgba(170,214,208,0.45)';
    for (const s of this.splashes) {
      s.age += dt;
      const p = s.age / 0.22;
      if (p >= 1) continue;
      for (const dx of [-1, 0.25, 1]) ctx.fillRect(s.x + dx * p * 5 * u, s.y - Math.sin(p * Math.PI) * 5 * u, u, u);
    }
    this.splashes = this.splashes.filter((s) => s.age < 0.22);
  }

  // ── gouttes retenues par les feuilles ──────────────────────────
  updateDrips(ctx, sim, dt, onDrip) {
    const { G } = this;
    const u = G.u;
    const tips = this.tips;
    if (sim.damp > 0.08 && tips.length) {
      ctx.fillStyle = rgba([196, 232, 224], clamp(sim.damp * 0.8));
      const n = Math.min(tips.length, Math.floor(tips.length * clamp(sim.damp * 1.3)));
      for (let i = 0; i < n; i++) {
        const p = tips[(i * 7) % tips.length];
        ctx.beginPath(); ctx.arc(p.x, p.y + 1.4 * u, 0.85 * u, 0, TAU); ctx.fill();
      }
      // le feuillage continue de goutter longtemps après l'averse
      const rate = sim.wet * (sim.rain > 0.05 ? 2.4 : 1.35);
      if (this.drips.length < 30 && chance(rate * dt)) {
        const p = tips[(Math.random() * tips.length) | 0];
        let floor = p.floor;
        if (floor === undefined) {
          const ground = G.groundY(p.x);
          floor = ground < G.H ? Math.max(p.y + 4, ground + rand(2, 20) * u) : Math.max(G.hz + (G.H - G.hz) * rand(0.15, 0.6), p.y + 30 * u);
        }
        this.drips.push({ x: p.x, y: p.y, vy: 0, floor });
      }
    }
    ctx.strokeStyle = 'rgba(190,228,220,0.6)';
    ctx.lineWidth = 1.1 * u;
    ctx.beginPath();
    for (const d of this.drips) {
      d.vy += 520 * u * dt;
      d.y += d.vy * dt;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x, d.y - Math.min(6 * u, d.vy * 0.016));
      if (d.y >= d.floor) {
        d.done = true;
        const wet = this.ripple(d.x, d.floor, 0.55, 0.9);
        if (d.floor < G.H) onDrip(d.x / G.W, wet);
      }
    }
    ctx.stroke();
    this.drips = this.drips.filter((d) => !d.done);
  }

  drawPuddles(ctx, sim, sink, t, dt) {
    const { u, W } = this.G;
    const level = clamp((sim.water - 0.18) * 1.5 + sim.wet * 0.45);
    if (level < 0.03) return;
    for (const p of this.puddles) {
      const rx = p.rx * (0.35 + level * 0.75), ry = rx * 0.17, y = p.y + sink;
      ctx.fillStyle = rgba([38, 82, 82], level * 0.4);
      ctx.beginPath(); ctx.ellipse(p.x, y, rx, ry, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba([140, 194, 184], level * (0.2 + 0.08 * Math.sin(t * 0.5 + p.p)));
      ctx.lineWidth = 0.7 * u;
      ctx.beginPath(); ctx.ellipse(p.x, y, rx * 0.86, ry * 0.8, 0, Math.PI * 1.1, Math.PI * 1.75); ctx.stroke();
      if (sim.rain > 0.08) {
        const phase = (t * 1.7 + p.p) % 1;
        ctx.strokeStyle = rgba([160, 208, 198], (1 - phase) * sim.rain * 0.45);
        const ox = noise1(Math.floor(t * 1.7 + p.p) * 3.7 + p.x) * rx * 0.55;
        ctx.beginPath(); ctx.ellipse(p.x + ox, y, rx * 0.35 * phase, ry * 0.4 * phase, 0, 0, TAU); ctx.stroke();
      }
    }
  }

  drawShore(ctx, sim, sink, t) {
    const { W, H, u, groundY } = this.G;
    ctx.lineWidth = (0.8 + sim.water * 1.6) * u;
    ctx.strokeStyle = rgba([112, 170, 160], 0.1 + sim.water * 0.16);
    ctx.beginPath();
    let pen = false;
    for (let x = -4; x <= W + 4; x += 6) {
      const y = groundY(x) + sink - 1;
      if (y > H) { pen = false; continue; }
      const yy = y + Math.sin(t * 1.1 + x * 0.05) * 0.8 * u;
      if (pen) ctx.lineTo(x, yy); else ctx.moveTo(x, yy);
      pen = true;
    }
    ctx.stroke();
  }

  // ── spores ─────────────────────────────────────────────────────
  emitSpores(x, y, n) {
    for (let i = 0; i < n && this.spores.length < 150 * this.quality; i++) {
      this.spores.push({ x: x + rand(-8, 8), y: y + rand(-5, 5), vx: rand(-3, 3), vy: rand(-11, -2), age: -rand(0, 2.5), life: rand(9, 22), p: rand(TAU), s: rand(0.7, 1.7) });
    }
  }

  drawSpores(ctx, sim, t, dt, glowMul) {
    const u = this.G.u;
    for (const s of this.spores) {
      s.age += dt;
      if (s.age < 0) continue;
      s.x += (s.vx + sim.windX * 52 + Math.sin(t * 0.7 + s.p) * 5) * u * dt;
      s.y += (s.vy + Math.cos(t * 0.9 + s.p) * 3 + sim.rain * 26) * u * dt;
      s.vy *= 1 - dt * 0.08;
      const a = Math.sin(Math.PI * clamp(s.age / s.life)) * (0.55 + 0.45 * Math.sin(t * 1.3 + s.p * 3));
      glow(ctx, [150, 236, 200], s.x, s.y, s.s * 4.2 * u, a * 0.6 * glowMul);
      ctx.fillStyle = rgba([208, 250, 224], a * 0.65 * glowMul);
      ctx.fillRect(s.x - 0.5 * u, s.y - 0.5 * u, s.s * u * 0.8, s.s * u * 0.8);
    }
    this.spores = this.spores.filter((s) => s.age < s.life && s.x > -40 && s.x < this.G.W + 40);
  }

  startResonance() {
    const { W, H, hz } = this.G;
    this.resonance = { x: rand(W * 0.2, W * 0.8), y: hz + (H - hz) * rand(0.15, 0.45), age: 0, len: rand(8, 12) };
  }

  update(dt) {
    if (this.resonance && (this.resonance.age += dt) > this.resonance.len) this.resonance = null;
  }
}
