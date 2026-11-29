// Végétation vivante. Chaque organisme a son rythme, sa raideur et sa réaction à la pluie.
import { TAU, clamp, lerp, approach, mulberry32, noise1, rgba, mix, glow, taper, bezierPoint, rand, waitTime, smooth } from './util.js';

const CYAN = [112, 228, 205];
const PALE = [172, 238, 190];
const TEAL = [64, 184, 176];
const SILVER = [188, 222, 214];

class Plant {
  constructor(R, o) {
    Object.assign(this, o);
    this.ph = R() * TAU;
    this.ph2 = R() * TAU;
    this.f1 = 0.22 + R() * 0.34;
    this.f2 = 0.55 + R() * 0.6;
    this.seed = R() * 100;
    this.bend = 0;
    this.open = 0.35 + R() * 0.5;
    this.openTarget = this.open;
    this.openIn = 20 + R() * 120;
    this.lum = 0;
    this.ax = 0; this.ay = 0;
  }
  // Raideur propre : la plante poursuit sa cible avec retard, jamais à l'unisson.
  sway(e, amp) {
    const push = e.windX * (0.62 + 0.38 * Math.sin(e.t * this.f1 + this.ph));
    const breath = Math.sin(e.t * this.f2 * 0.55 + this.ph2) * 0.09 + noise1(e.t * 0.11 + this.seed) * 0.08;
    const patter = e.rain * noise1(e.t * 7 + this.seed * 3) * 0.14;
    this.bend = approach(this.bend, (push + breath + patter) * amp, 0.45 + this.f1, e.dt);
    return this.bend;
  }
  breathe(e, rainShy = 0) {
    this.openIn -= e.dt;
    if (this.openIn <= 0) {
      this.openTarget = Math.random();
      this.openIn = waitTime(30, 90);
    }
    const target = clamp(this.openTarget - e.rain * rainShy + (rainShy < 0 ? 0 : 0));
    this.open = approach(this.open, target, 9 + this.f1 * 14, e.dt);
    return this.open;
  }
  light(e, x, y, rainBoost) {
    const own = 0.62 + 0.28 * Math.sin(e.t * this.f1 * 0.7 + this.ph) + 0.1 * noise1(e.t * 0.23 + this.seed);
    this.lum = own * (0.55 + 0.45 * e.bio + rainBoost * e.damp) * e.glow * (1 + e.bloomAt(x, y) * 1.6);
    return this.lum;
  }
}

// ── Campanules géantes translucides ───────────────────────────────
class BellPlant extends Plant {
  draw(ctx, e) {
    const u = e.u, s = this.s * u;
    const bx = this.x, by = this.y + e.sink;
    const open = this.breathe(e, 0.28);
    const b = this.sway(e, 26 * s / (1 + this.s * 0.25));
    const hx = bx + this.lean * s + b, hy = by - this.h * s + Math.abs(b) * 0.22;
    const dir = this.lean >= 0 ? 1 : -1;
    const stalk = [bx, by, bx - dir * 10 * s, by - this.h * s * 0.55, bx + dir * 2 * s + b * 0.3, hy - 38 * s, hx - dir * 6 * s, hy - 20 * s];
    ctx.fillStyle = '#05201d';
    taper(ctx, stalk, 5.4 * s, 1.8 * s, 20);
    ctx.strokeStyle = 'rgba(80,150,134,0.34)';
    ctx.lineWidth = 0.8 * u;
    ctx.beginPath();
    ctx.moveTo(stalk[0], stalk[1]);
    ctx.bezierCurveTo(stalk[2], stalk[3], stalk[4], stalk[5], stalk[6], stalk[7]);
    ctx.quadraticCurveTo(hx + dir * 2 * s, hy - 26 * s, hx, hy - 14 * s);
    ctx.stroke();

    const lum = this.light(e, hx, hy, 0.55);
    const w = (13 + open * 11) * s, hgt = (36 - open * 7) * s;
    const top = hy - 15 * s;
    const tilt = b * 0.006 + Math.sin(e.t * this.f2 + this.ph) * 0.035;
    this.ax = hx; this.ay = hy + 12 * s;

    glow(ctx, TEAL, hx, hy + 10 * s, 52 * s, 0.17 * lum);
    ctx.save();
    ctx.translate(hx, top);
    ctx.rotate(tilt);

    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(w * 0.72, hgt * 0.02, w * 0.52, hgt * 0.66, w, hgt);
      ctx.quadraticCurveTo(w * 0.66, hgt * 0.89, w * 0.34, hgt * 1.03);
      ctx.quadraticCurveTo(0, hgt * 0.87, -w * 0.34, hgt * 1.03);
      ctx.quadraticCurveTo(-w * 0.66, hgt * 0.89, -w, hgt);
      ctx.bezierCurveTo(-w * 0.52, hgt * 0.66, -w * 0.72, hgt * 0.02, 0, 0);
    };
    const gr = ctx.createLinearGradient(0, 0, 0, hgt);
    gr.addColorStop(0, 'rgba(24,74,70,0.78)');
    gr.addColorStop(0.55, `rgba(46,126,114,${0.24 + lum * 0.1})`);
    gr.addColorStop(1, `rgba(130,224,196,${0.14 + lum * 0.34})`);
    shape();
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.strokeStyle = `rgba(150,222,202,${0.2 + lum * 0.22})`;
    ctx.lineWidth = 0.8 * u;
    ctx.stroke();
    // nervures
    ctx.strokeStyle = `rgba(150,230,206,${0.1 + lum * 0.17})`;
    ctx.lineWidth = 0.6 * u;
    ctx.beginPath();
    for (let i = -3; i <= 3; i++) {
      ctx.moveTo(0, 2 * s);
      ctx.bezierCurveTo(i * w * 0.19, hgt * 0.15, i * w * 0.15, hgt * 0.66, i * w * 0.3, hgt * 0.95);
    }
    ctx.stroke();
    glow(ctx, PALE, 0, hgt * 0.68, w * 0.85, 0.5 * lum, hgt * 0.42);
    ctx.fillStyle = rgba([214, 250, 220], 0.25 + lum * 0.55);
    ctx.beginPath(); ctx.ellipse(0, hgt * 0.62, 2.3 * s, 4.4 * s, 0, 0, TAU); ctx.fill();
    // filaments pendants
    ctx.strokeStyle = 'rgba(120,196,176,0.36)';
    ctx.lineWidth = 0.6 * u;
    for (let i = -1; i <= 1; i++) {
      const len = (21 + i * 7 + open * 8) * s;
      const wv = Math.sin(e.t * (0.8 + i * 0.17) + this.ph + i) * 4 * s + b * 0.2;
      const ex = i * 5 * s + wv, ey = hgt * 0.7 + len;
      ctx.beginPath(); ctx.moveTo(i * 2 * s, hgt * 0.68);
      ctx.quadraticCurveTo(i * 5 * s, hgt * 0.68 + len * 0.55, ex, ey);
      ctx.stroke();
      glow(ctx, CYAN, ex, ey, 4.5 * s, 0.7 * lum);
    }
    ctx.restore();
    e.tip(hx - w, top + hgt);
    e.tip(hx + w, top + hgt);
    if (open > 0.5 && Math.random() < e.dt * 0.012 * (0.4 + e.bio)) e.spores(hx, top + hgt, 3 + (Math.random() * 7) | 0);
  }
}

// ── Fougères à crosses ────────────────────────────────────────────
class Fern extends Plant {
  constructor(R, o) {
    super(R, o);
    this.fronds = Array.from({ length: o.n }, (_, i) => ({
      a: -Math.PI / 2 + ((i + 0.5) / o.n - 0.5) * 2.5 + (R() - 0.5) * 0.28,
      len: 0.55 + R() * 0.55,
      curl: R() < 0.28,
      ph: R() * TAU,
    }));
  }
  draw(ctx, e) {
    const u = e.u, s = this.s * u;
    const bx = this.x, by = this.y + e.sink;
    const b = this.sway(e, 15 * s);
    const col = this.col;
    for (const f of this.fronds) {
      const len = this.h * s * f.len;
      const w = b * f.len + Math.sin(e.t * this.f2 + f.ph) * 1.6 * s;
      const ex = bx + Math.cos(f.a) * len * 0.94 + w;
      const ey = by + Math.sin(f.a) * len * 0.74 + Math.abs(Math.cos(f.a)) * len * 0.3;
      const p = [bx, by, bx + Math.cos(f.a) * len * 0.2, by + Math.sin(f.a) * len * 0.55, bx + Math.cos(f.a) * len * 0.62 + w * 0.5, by + Math.sin(f.a) * len * 0.98, ex, ey];
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      let prev = [bx, by];
      for (let i = 1; i <= 17; i++) {
        const t = i / 18;
        const q = bezierPoint(p, t);
        const ang = Math.atan2(q[1] - prev[1], q[0] - prev[0]);
        prev = q;
        const l = Math.sin(t * Math.PI * 0.92 + 0.12) * len * 0.15;
        for (const side of [-1, 1]) {
          const a = ang + side * (0.95 - t * 0.2);
          const tx = q[0] + Math.cos(a) * l, ty = q[1] + Math.sin(a) * l + l * 0.2;
          ctx.moveTo(q[0], q[1]);
          ctx.quadraticCurveTo(q[0] + Math.cos(a - side * 0.4) * l * 0.62, q[1] + Math.sin(a - side * 0.4) * l * 0.62, tx, ty);
          ctx.quadraticCurveTo(q[0] + Math.cos(a + side * 0.36) * l * 0.45, q[1] + Math.sin(a + side * 0.36) * l * 0.45, q[0], q[1]);
        }
      }
      ctx.fill();
      ctx.strokeStyle = 'rgba(96,164,142,0.2)';
      ctx.lineWidth = 0.65 * u;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]); ctx.stroke();
      if (f.curl) {
        const dir = Math.cos(f.a) >= 0 ? 1 : -1;
        ctx.strokeStyle = 'rgba(70,130,112,0.7)';
        ctx.lineWidth = 1.2 * u;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        let x = ex, y = ey, a = Math.atan2(ey - p[5], ex - p[4]);
        for (let i = 0; i < 20; i++) {
          a += dir * (0.2 + i * 0.016);
          x += Math.cos(a) * (3.1 - i * 0.12) * s; y += Math.sin(a) * (3.1 - i * 0.12) * s;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
        glow(ctx, PALE, x, y, 5 * s, 0.4 * this.light(e, x, y, 0.3));
      }
      e.tip(ex, ey);
    }
  }
}

// ── Champignons bioluminescents ───────────────────────────────────
class Mushrooms extends Plant {
  constructor(R, o) {
    super(R, o);
    this.caps = Array.from({ length: o.n }, () => ({
      dx: (R() - 0.5) * 38, h: 4 + R() * 18, r: 2.4 + R() * R() * 7, ph: R() * TAU, tilt: (R() - 0.5) * 0.5,
    })).sort((a, b) => b.h - a.h);
  }
  draw(ctx, e) {
    const u = e.u, s = this.s * u;
    const y0 = this.y + (this.fixed ? 0 : e.sink);
    const lum = this.light(e, this.x, y0, 0.75);
    this.ax = this.x; this.ay = y0 - 14 * s;
    glow(ctx, CYAN, this.x, y0 - 8 * s, 40 * s, 0.1 * lum, 25 * s);
    for (const c of this.caps) {
      const pulse = lum * (0.78 + 0.22 * Math.sin(e.t * 0.5 + c.ph));
      const bx = this.x + c.dx * s, cx = bx + c.tilt * c.h * s, cy = y0 - c.h * s;
      const r = c.r * s * (1 + e.damp * 0.08);
      ctx.strokeStyle = 'rgba(58,112,98,0.8)';
      ctx.lineWidth = Math.max(0.8, r * 0.24);
      ctx.beginPath(); ctx.moveTo(bx, y0 + 2); ctx.quadraticCurveTo(bx, cy + c.h * s * 0.4, cx, cy); ctx.stroke();
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(c.tilt * 0.7);
      glow(ctx, PALE, 0, r * 0.16, r * 1.7, 0.42 * pulse, r * 0.9);
      ctx.fillStyle = rgba(mix([8, 34, 30], [40, 112, 96], pulse * 0.75), 1);
      ctx.beginPath();
      ctx.moveTo(-r, r * 0.12);
      ctx.bezierCurveTo(-r * 0.8, -r * 0.72, r * 0.8, -r * 0.72, r, r * 0.12);
      ctx.quadraticCurveTo(0, -r * 0.1, -r, r * 0.12);
      ctx.fill();
      ctx.strokeStyle = rgba(PALE, 0.18 + pulse * 0.55);
      ctx.lineWidth = 0.8 * u;
      ctx.beginPath(); ctx.moveTo(-r * 0.92, r * 0.1); ctx.quadraticCurveTo(0, r * 0.34, r * 0.92, r * 0.1); ctx.stroke();
      ctx.fillStyle = rgba(SILVER, 0.12 + pulse * 0.3);
      ctx.fillRect(-r * 0.35, -r * 0.34, u, u);
      ctx.fillRect(r * 0.18, -r * 0.28, u, u);
      ctx.restore();
    }
    if (Math.random() < e.dt * 0.006 * (0.5 + e.damp * 2)) e.spores(this.x, y0 - 12 * s, 2 + (Math.random() * 5) | 0);
  }
}

// ── Fleurs inconnues à filaments ─────────────────────────────────
class FilamentBloom extends Plant {
  draw(ctx, e) {
    const u = e.u, s = this.s * u;
    const bx = this.x, by = this.y + e.sink;
    const open = this.breathe(e, 0.55);
    const b = this.sway(e, 17 * s);
    const hx = bx + this.lean * s + b, hy = by - this.h * s;
    ctx.fillStyle = '#061c19';
    taper(ctx, [bx, by, bx + this.lean * s * 0.1, by - this.h * s * 0.45, hx - this.lean * s * 0.5, hy + this.h * s * 0.3, hx, hy], 3.6 * s, 1.5 * s, 14);
    const lum = this.light(e, hx, hy, 0.35);
    this.ax = hx; this.ay = hy;
    glow(ctx, TEAL, hx, hy, (16 + open * 18) * s, 0.2 * lum);
    const n = 15;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1) - 0.5;
      const a = -Math.PI / 2 + k * (0.7 + open * 3.9) + Math.sin(e.t * 0.4 + i + this.ph) * 0.07;
      const len = (15 + 13 * open + Math.sin(i * 2.7 + this.seed) * 5) * s;
      const mx = hx + Math.cos(a) * len * 0.65, my = hy + Math.sin(a) * len * 0.65;
      const curl = (1 - open) * -k * 2.2 + open * k * 1.1;
      const tx = mx + Math.cos(a + curl) * len * 0.45 + b * 0.12, ty = my + Math.sin(a + curl) * len * 0.45;
      ctx.strokeStyle = rgba(mix([40, 108, 96], [140, 214, 190], lum * 0.6), 0.55);
      ctx.lineWidth = 0.75 * u;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.quadraticCurveTo(mx, my, tx, ty); ctx.stroke();
      ctx.fillStyle = rgba(SILVER, 0.2 + lum * 0.5);
      ctx.fillRect(tx - 0.8 * u, ty - 0.8 * u, 1.6 * u, 1.6 * u);
      if (i % 3 === 0) glow(ctx, CYAN, tx, ty, 4.5 * s, 0.55 * lum);
      if (i % 5 === 0) e.tip(tx, ty);
    }
    ctx.fillStyle = '#12463d';
    ctx.beginPath(); ctx.ellipse(hx, hy, 3.8 * s, 3 * s, 0, 0, TAU); ctx.fill();
    glow(ctx, PALE, hx, hy, 6.5 * s, 0.55 * lum * (0.4 + open));
    if (open > 0.68 && Math.random() < e.dt * 0.008) e.spores(hx, hy - 6 * s, 4 + (Math.random() * 6) | 0);
  }
}

// ── Roseaux à bulbes (dans l'eau) ────────────────────────────────
class Reeds extends Plant {
  constructor(R, o) {
    super(R, o);
    this.stems = Array.from({ length: o.n }, () => ({ dx: (R() - 0.5) * 34, h: 0.35 + R() * 0.75, lean: (R() - 0.5) * 20, bulb: R() < 0.34, ph: R() * TAU }));
  }
  draw(ctx, e) {
    const u = e.u, s = this.s * u;
    const b = this.sway(e, 13 * s);
    const y0 = this.y - e.rise * 0.3;
    const lum = this.light(e, this.x, y0, 0.25);
    for (const st of this.stems) {
      const x = this.x + st.dx * s, h = st.h * this.h * s;
      const tx = x + st.lean * s + b * st.h + Math.sin(e.t * this.f2 + st.ph) * 1.5 * s;
      const ty = y0 - h;
      ctx.strokeStyle = '#0a2a26';
      ctx.lineWidth = 1.35 * s;
      ctx.beginPath(); ctx.moveTo(x, y0); ctx.quadraticCurveTo(x, y0 - h * 0.6, tx, ty); ctx.stroke();
      ctx.strokeStyle = 'rgba(40,98,88,0.2)';
      ctx.lineWidth = 0.9 * s;
      ctx.beginPath(); ctx.moveTo(x, y0 + 1); ctx.quadraticCurveTo(x, y0 + h * 0.26, x + (tx - x) * 0.7 + Math.sin(e.t * 1.7 + st.ph) * 2, y0 + h * 0.56); ctx.stroke();
      if (st.bulb) {
        ctx.fillStyle = rgba(mix([14, 50, 43], [96, 178, 148], lum * 0.55), 1);
        ctx.beginPath(); ctx.ellipse(tx, ty, 1.7 * s, 4.1 * s, (tx - x) * 0.015, 0, TAU); ctx.fill();
        glow(ctx, PALE, tx, ty, 8 * s, 0.34 * lum);
        glow(ctx, PALE, x + (tx - x) * 0.7, y0 + h * 0.56, 4 * s, 0.16 * lum, 9 * s);
      }
      e.tip(tx, ty, y0);
    }
  }
}

// ── Végétation flottante ─────────────────────────────────────────
class Pad extends Plant {
  draw(ctx, e) {
    const u = e.u;
    const sc = 0.35 + e.G.depth(this.y) * 0.9;
    const r = this.r * u * sc;
    const dx = Math.sin(e.t * 0.13 + this.ph) * 3.5 * u + this.sway(e, 5 * u);
    const dy = Math.sin(e.t * this.f2 + this.ph2) * (0.7 + e.rain * 1.1) * u - e.rise * 0.5;
    const x = this.x + dx, y = this.y + dy;
    this.cx = x; this.cy = y;
    ctx.fillStyle = 'rgba(1,10,10,0.55)';
    ctx.beginPath(); ctx.ellipse(x, y + 2 * u, r * 1.04, r * 0.3, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = this.dark ? '#082220' : '#0c2d27';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.29, 0, this.notch + 0.2, this.notch + TAU - 0.2);
    ctx.lineTo(x, y);
    ctx.fill();
    ctx.strokeStyle = `rgba(122,184,165,${0.17 + e.damp * 0.2})`;
    ctx.lineWidth = 0.7 * u;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.29, 0, Math.PI * 1.05, Math.PI * 1.85); ctx.stroke();
    ctx.strokeStyle = 'rgba(96,158,138,0.15)';
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = this.notch + 0.8 + i * 1.12;
      ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.23);
    }
    ctx.stroke();
    if (this.bud) {
      const open = this.breathe(e, 0.4);
      const lum = this.light(e, x, y, 0.4);
      const by = y - r * 0.16;
      ctx.fillStyle = rgba(mix([18, 62, 52], [150, 220, 184], lum * 0.55), 0.92);
      for (let i = -2; i <= 2; i++) {
        ctx.save(); ctx.translate(x + r * 0.2, by);
        ctx.rotate(i * (0.17 + open * 0.34));
        ctx.beginPath(); ctx.ellipse(0, -r * 0.2, r * 0.05, r * 0.22, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
      glow(ctx, PALE, x + r * 0.2, by - r * 0.16, r * 0.65, 0.4 * lum);
      glow(ctx, PALE, x + r * 0.2, y + r * 0.42, r * 0.38, 0.17 * lum, r * 0.5);
    }
    if (e.damp > 0.2) {
      ctx.fillStyle = rgba(SILVER, e.damp * 0.5);
      ctx.fillRect(x - r * 0.42, y - r * 0.08, u, u);
      ctx.fillRect(x + r * 0.52, y + r * 0.05, u, u);
    }
  }
}

// ── Lianes suspendues ────────────────────────────────────────────
class Liana extends Plant {
  draw(ctx, e) {
    const u = e.u;
    const len = this.len * Math.min(e.G.H / 844, 1.15 * u) * 1;
    const b = this.sway(e, 24 * u);
    const N = 18;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      pts.push([
        this.x + this.drift * u * t + b * t * t + Math.sin(e.t * this.f2 * 0.7 + this.ph + t * 3.2) * 3.4 * u * t,
        this.y + len * t,
      ]);
    }
    ctx.strokeStyle = this.col;
    ctx.lineWidth = this.w * u;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= N; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    ctx.fillStyle = this.col;
    ctx.beginPath();
    for (let i = 1; i < N; i++) {
      const [x, y] = pts[i];
      const side = i % 2 ? 1 : -1;
      const l = (6 + (noise1(this.seed + i * 2.3) + 1) * 6) * u * (this.w / 1.8);
      const tx = x + side * l * 0.65 + b * 0.05, ty = y + l;
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + side * l * 0.72, y + l * 0.2, tx, ty);
      ctx.quadraticCurveTo(x + side * l * 0.1, y + l * 0.7, x, y);
    }
    ctx.fill();
    const lum = this.light(e, pts[N][0], pts[N][1], 0.45);
    if (this.beads) {
      for (let i = 7; i <= N; i += this.beads) {
        const p = 0.55 + 0.45 * Math.sin(e.t * 0.8 - i * 0.55 + this.ph);
        glow(ctx, CYAN, pts[i][0], pts[i][1], 6 * u, 0.6 * lum * p);
        ctx.fillStyle = rgba(SILVER, 0.5 * lum * p);
        ctx.fillRect(pts[i][0] - u * 0.7, pts[i][1] - u * 0.7, 1.4 * u, 1.4 * u);
      }
    }
    e.tip(pts[N][0], pts[N][1]);
  }
}

// ── Herbes ───────────────────────────────────────────────────────
class Grass {
  constructor(R, G) {
    this.blades = [];
    const add = (x, y, h, group) => this.blades.push({ x, y, h: h * G.u, lean: (R() - 0.5) * 18 * G.u, ph: R() * TAU, w: (0.8 + R() * 1.7) * G.u, group });
    const clumps = Math.round(34 + G.W / 22);
    for (let i = 0; i < clumps; i++) {
      const x = R() * G.W;
      const gy = G.groundY(x);
      if (gy > G.H) continue;
      const deep = R() < 0.4;
      const y = gy + (deep ? 16 + R() * 60 : 2 + R() * 9) * G.u;
      const n = 3 + Math.floor(R() * 9);
      const tall = 10 + R() * R() * 52;
      for (let k = 0; k < n; k++) add(x + (R() - 0.5) * 17 * G.u, y + R() * 4, tall * (0.4 + R() * 0.7), deep ? 2 : Math.floor(R() * 2));
    }
    this.cols = ['#0a2621', '#12392f', '#041210'];
  }
  draw(ctx, e) {
    for (let grp = 0; grp < 3; grp++) {
      ctx.fillStyle = this.cols[grp];
      ctx.beginPath();
      for (const b of this.blades) {
        if (b.group !== grp) continue;
        const y = b.y + e.sink;
        const wave = Math.sin(e.t * 0.9 - b.x * 0.018 + b.ph);
        const bend = (e.windX * (14 + wave * 9) + Math.sin(e.t * 0.6 + b.ph) * 1.6 + e.rain * Math.sin(e.t * 6.5 + b.ph * 5) * 1.1) * (b.h / (40 * e.u));
        const tx = b.x + b.lean + bend, ty = y - b.h + Math.abs(bend) * 0.25;
        ctx.moveTo(b.x - b.w, y);
        ctx.quadraticCurveTo(b.x - b.w * 0.4 + bend * 0.12, y - b.h * 0.66, tx, ty);
        ctx.quadraticCurveTo(b.x + b.w * 0.5 + bend * 0.2, y - b.h * 0.58, b.x + b.w, y);
      }
      ctx.fill();
    }
  }
}

export class Flora {
  constructor(G, desc) {
    const R = mulberry32(desc.home ? 991 : desc.seed + 991);
    const mixOf = desc.flora;
    const { W, H, u, hz } = G;
    const wh = H - hz;
    const gy = (x, d = 8) => Math.min(G.baseGround(x), H - 6) + d * u;

    this.lianas = [
      [0.015, 250, 2.2, 8, 3], [0.085, 168, 1.6, -3, 0], [0.15, 315, 1.9, 16, 4], [0.225, 118, 1.3, 6, 0],
      [0.31, 196, 1.2, -9, 5], [0.93, 205, 1.9, -12, 3], [0.985, 296, 2.2, -4, 0], [0.865, 96, 1.2, 5, 4],
    ].map(([x, len, w, drift, beads], i) => new Liana(R, { x: W * x, y: -8, len, w, drift, beads, col: i % 3 === 1 ? '#071b1a' : '#02100f' }));

    // certaines contrées ont peu de lianes
    if (!desc.home) this.lianas = this.lianas.filter(() => R() < mixOf.lianas);

    this.pads = [];
    const clusters = [[0.30, 0.31, 6], [0.62, 0.215, 4], [0.76, 0.45, 5], [0.45, 0.60, 4], [0.14, 0.43, 4], [0.52, 0.11, 3]];
    for (const [fx, fy, n] of clusters) {
      const count = Math.round(n * mixOf.pads);
      for (let i = 0; i < count; i++) {
        this.pads.push(new Pad(R, {
          x: W * fx + (R() - 0.5) * 100 * u, y: hz + wh * fy + (R() - 0.5) * wh * 0.07,
          r: 8 + R() * 17, notch: R() * TAU, bud: R() < 0.15, dark: R() < 0.4,
        }));
      }
    }
    this.pads.sort((a, b) => a.y - b.y);

    this.reeds = [
      [0.37, 0.075, 5, 32, 0.45], [0.74, 0.12, 7, 46, 0.58], [0.235, 0.19, 8, 62, 0.7],
      [0.58, 0.335, 6, 68, 0.78], [0.955, 0.36, 10, 96, 0.94], [0.065, 0.50, 11, 108, 1.05], [0.66, 0.57, 7, 76, 0.9],
    ].map(([x, y, n, h, s]) => new Reeds(R, { x: W * x, y: hz + wh * y, n: Math.max(2, Math.round(n * mixOf.reeds)), h: h * (desc.home ? 1 : 0.75 + R() * 0.6), s }));
    this.reeds.sort((a, b) => a.y - b.y);

    // champignons accrochés aux racines des grands arbres
    this.midGlow = [
      new Mushrooms(R, { x: W * 0.085, y: hz + wh * 0.17, s: 0.58, n: 8, fixed: true }),
      new Mushrooms(R, { x: W * 0.895, y: hz + wh * 0.112, s: 0.44, n: 6, fixed: true }),
      new Mushrooms(R, { x: W * 0.61, y: hz + wh * 0.02, s: 0.32, n: 5, fixed: true }),
    ];

    // premier plan, du fond vers l'avant
    this.fore = [
      new Fern(R, { x: W * 0.02, y: gy(W * 0.02, 8), s: 1.12, h: 128, n: 8, col: '#07231f' }),
      new Fern(R, { x: W * 0.99, y: gy(W * 0.99, 10), s: 1.08, h: 118, n: 7, col: '#082521' }),
      new BellPlant(R, { x: W * 0.115, y: gy(W * 0.115), s: 1.12, h: 142, lean: 24 }),
      new BellPlant(R, { x: W * 0.205, y: gy(W * 0.205), s: 0.74, h: 126, lean: 16 }),
      new BellPlant(R, { x: W * 0.052, y: gy(W * 0.052, 20), s: 0.84, h: 100, lean: -9 }),
      new FilamentBloom(R, { x: W * 0.87, y: gy(W * 0.87), s: 1.05, h: 84, lean: -17 }),
      new FilamentBloom(R, { x: W * 0.945, y: gy(W * 0.945, 14), s: 0.72, h: 118, lean: -8 }),
      new FilamentBloom(R, { x: W * 0.335, y: gy(W * 0.335, 6), s: 0.52, h: 50, lean: 8 }),
      new Mushrooms(R, { x: W * 0.255, y: gy(W * 0.255, 25), s: 1.05, n: 9 }),
      new Mushrooms(R, { x: W * 0.79, y: gy(W * 0.79, 30), s: 0.9, n: 7 }),
      new Mushrooms(R, { x: W * 0.46, y: gy(W * 0.46, 22), s: 0.58, n: 5 }),
      new Fern(R, { x: W * 0.155, y: H + 12 * u, s: 0.95, h: 112, n: 7, col: '#041613' }),
      new Fern(R, { x: W * 0.875, y: H + 8 * u, s: 1.02, h: 108, n: 7, col: '#041613' }),
    ];
    if (!desc.home) {
      const share = new Map([[BellPlant, mixOf.bells], [FilamentBloom, mixOf.blooms], [Fern, mixOf.ferns], [Mushrooms, mixOf.shrooms]]);
      const near = this.fore.splice(-2); // les deux fougères proches restent au premier plan
      const varied = [];
      for (const p of this.fore) {
        const weight = share.get(p.constructor);
        const copies = Math.floor(weight) + (R() < weight % 1 ? 1 : 0);
        for (let i = 0; i < copies; i++) {
          const x = clamp(p.x + (R() - 0.5) * W * (i ? 0.2 : 0.07), 4, W - 4);
          const s = p.s * mixOf.scale * (0.82 + R() * 0.36) * (i ? 0.72 : 1);
          const opts = { x, y: gy(x, 6 + R() * 22), s, h: p.h, lean: (p.lean || 0) * (0.5 + R()), n: p.n, col: p.col };
          varied.push(new p.constructor(R, opts));
        }
      }
      this.fore = [...varied, ...near];
    }
    // miroir : tout ce qui est enraciné suit le relief retourné
    if (desc.mirror) {
      for (const p of [...this.fore, ...this.midGlow, ...this.reeds, ...this.pads]) {
        p.x = G.flip(p.x);
        if (p.lean) p.lean = -p.lean;
      }
      for (const l of this.lianas) { l.x = G.flip(l.x); l.drift = -l.drift; }
    }
    for (const p of this.fore) p.s0 = p.s;

    // Les pousses : elles percent au fil des heures et de la pluie.
    const S = mulberry32(desc.seed + 4242);
    const kinds = [
      [Mushrooms, mixOf.shrooms + 0.4, () => ({ n: 3 + Math.floor(S() * 6) }), 0.62],
      [FilamentBloom, mixOf.blooms, () => ({ h: 36 + S() * 60, lean: (S() - 0.5) * 24 }), 0.6],
      [BellPlant, mixOf.bells * 0.7, () => ({ h: 80 + S() * 70, lean: (S() - 0.5) * 40 }), 0.55],
    ];
    const total = kinds.reduce((n, k) => n + k[1], 0);
    this.seedlings = [];
    for (let i = 0; i < 80 && this.seedlings.length < 18; i++) {
      const x = 6 + S() * (W - 12);
      const ground = G.groundY(x);
      if (ground > H - 12 * u) continue;
      let r = S() * total;
      const kind = kinds.find((k) => (r -= k[1]) <= 0) || kinds[0];
      const plant = new kind[0](S, { x, y: ground + (6 + S() * 30) * u, s: 0.1, ...kind[2]() });
      const rank = this.seedlings.length;
      this.seedlings.push({ plant, full: kind[3] * (0.7 + S() * 0.6), born: 0.03 + Math.pow(rank / 18, 1.5) * 34 + S() * 0.12 });
    }
    this.sprouted = [];
    this.padBudAt = this.pads.map(() => (S() < 0.3 ? 0.6 + S() * 30 : Infinity));
    this.padBud = this.pads.map((p) => p.bud);

    this.grass = new Grass(R, G);
    this.G = G;
    this.setGrowth(0);
  }

  // Combien de pousses ont percé à un âge donné.
  sproutsAt(g) { return this.seedlings.filter((s) => g > s.born).length; }

  // L'âge du monde : les pousses grandissent, les plantes s'étoffent, des bourgeons éclosent.
  setGrowth(g) {
    this.growth = g;
    const vigor = 0.9 + 0.17 * smooth(0, 40, g);
    for (const p of this.fore) p.s = p.s0 * vigor;
    this.sprouted = [];
    for (const s of this.seedlings) {
      if (g <= s.born) continue;
      s.plant.s = s.full * (0.14 + 0.86 * smooth(0, 3.5, g - s.born));
      this.sprouted.push(s.plant);
    }
    this.pads.forEach((p, i) => { p.bud = this.padBud[i] || g > this.padBudAt[i]; });
  }

  // Points dont les insectes lumineux sont friands.
  attractors() {
    return [...this.fore, ...this.midGlow, ...this.sprouted].filter((p) => p.ax && !(p instanceof Fern));
  }

  // Conserve l'état des corolles d'une visite à l'autre.
  save() {
    return [...this.fore, ...this.pads].map((p) => Math.round(p.open * 100) / 100);
  }
  load(arr, jitter = 0) {
    if (!Array.isArray(arr)) return;
    [...this.fore, ...this.pads].forEach((p, i) => {
      if (Number.isFinite(arr[i])) p.open = p.openTarget = clamp(arr[i] + rand(-jitter, jitter));
    });
  }
}
