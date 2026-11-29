// L'heure de NYM : des lueurs sortent de la brume, se rassemblent, puis se dispersent.
// Au repos, il n'en reste qu'une inscription à peine visible dans l'eau.
import { TAU, clamp, lerp, rand, smooth, approach, makeCanvas, glow } from './util.js';

const FONT = '-apple-system, "SF Pro Display", "Helvetica Neue", "Segoe UI", Roboto, sans-serif';

export class Clock {
  constructor() {
    this.pinned = false;
    this.timer = 0;
    this.p = 0;
    this.t = 0;
    this.motes = [];
    this.text = '';
    this.key = '';
  }

  show(seconds = 6.5) { this.timer = seconds; }
  get visible() { return this.p > 0.02; }

  layout(G) {
    const size = Math.min(G.W * 0.235, G.H * 0.15, 108 * G.u);
    return { cx: G.W / 2, cy: G.land ? G.hz * 0.5 : G.hz * 0.69, size };
  }

  // Échantillonne les chiffres en une nuée de points.
  build(G, text) {
    const { cx, cy, size } = this.layout(G);
    const w = Math.ceil(size * 3.4), h = Math.ceil(size * 1.3);
    const c = makeCanvas(w, h);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.font = `200 ${size}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#d9f2e8';
    g.fillText(text, w / 2, h / 2);
    this.glyphs = c;
    const data = g.getImageData(0, 0, w, h).data;
    const step = Math.max(2, Math.round(size / 34));
    const pts = [];
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        if (data[(y * w + x) * 4 + 3] > 120) pts.push([cx - w / 2 + x + rand(-0.8, 0.8), cy - h / 2 + y + rand(-0.8, 0.8)]);
      }
    }
    const old = this.motes;
    this.motes = pts.map(([x, y], i) => {
      const prev = old.length ? old[(i * 3) % old.length] : null;
      const a = rand(TAU), r = rand(20, 120) * G.u;
      return {
        x, y,
        sx: x + Math.cos(a) * r, sy: y + Math.abs(Math.sin(a)) * r * 0.9 + rand(10, 50) * G.u,
        // d'une minute à l'autre, les points glissent vers leur nouvelle place
        px: prev ? prev.x : x, py: prev ? prev.y : y,
        delay: rand(0, 0.42), ph: rand(TAU), f: rand(0.6, 1.8), r: rand(0.6, 1.3), halo: i % 11 === 0,
      };
    });
    this.morph = old.length ? 0 : 1;
  }

  refresh(G) {
    const now = new Date();
    const text = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const key = `${text}|${G.W}x${G.H}`;
    if (key === this.key) return;
    if (!this.key.endsWith(`|${G.W}x${G.H}`)) this.motes = [];
    this.key = key;
    this.text = text;
    this.date = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
    this.build(G, text);
  }

  spaced(ctx, str, cx, y, gap) {
    const widths = [...str].map((ch) => ctx.measureText(ch).width);
    let x = cx - (widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1)) / 2;
    ctx.textAlign = 'left';
    [...str].forEach((ch, i) => { ctx.fillText(ch, x, y); x += widths[i] + gap; });
  }

  // Inscription dans l'eau, ondulée par la surface.
  drawAmbient(ctx, G, t, alpha) {
    if (alpha < 0.005) return;
    const src = this.glyphs;
    const k = 0.52;
    const w = src.width * k, h = src.height * k;
    const x = G.W / 2 - w / 2, y = G.hz + (G.H - G.hz) * 0.22;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    const strip = 2;
    for (let i = 0; i < h; i += strip) {
      const off = Math.sin(i * 0.33 - t * 1.4) * 1.8 * G.u + Math.sin(i * 0.11 + t * 0.7) * 1.2 * G.u;
      ctx.drawImage(src, 0, (i / h) * src.height, src.width, (strip / h) * src.height, x + off, y + i * 0.82, w, strip * 0.82);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  draw(ctx, G, dt, view) {
    this.refresh(G);
    this.t += dt;
    this.timer = Math.max(0, this.timer - dt);
    const wanted = this.pinned || this.timer > 0;
    this.p = clamp(this.p + dt * (wanted ? 0.62 : -0.5));
    this.morph = clamp((this.morph ?? 1) + dt / 1.8);
    // lisible à la demande, même quand le paysage est presque éteint
    const lumin = clamp(0.34 + 0.66 * view.brightness) * (view.night ? 0.68 : 1) * (view.discreet ? 0.82 : 1);
    this.drawAmbient(ctx, G, this.t, (1 - this.p) * 0.085 * view.brightness * (view.night ? 0.6 : 1));
    if (this.p <= 0) return;

    const { cx, cy, size } = this.layout(G);
    // épinglée, l'heure reste plus effacée tant qu'on ne touche pas l'écran
    this.rest = approach(this.rest ?? 1, this.pinned && this.timer <= 0 ? 0.62 : 1, 1.5, dt);
    const a = lumin * this.rest;
    const tone = view.night ? [200, 205, 172] : [214, 244, 232];
    const col = `rgb(${tone.join(',')})`;
    const p = this.p;

    // poche d'ombre puis lueur diffuse, pour détacher les chiffres du ciel
    ctx.save();
    ctx.translate(cx, cy + size * 0.1);
    ctx.scale(1, 0.46);
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 2);
    shade.addColorStop(0, `rgba(0,6,8,${0.5 * smooth(0, 0.8, p)})`);
    shade.addColorStop(1, 'rgba(0,6,8,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(-size * 2, -size * 2, size * 4, size * 4);
    ctx.restore();
    glow(ctx, view.night ? [96, 104, 82] : [72, 150, 136], cx, cy, size * 1.9, 0.2 * smooth(0, 1, p) * a, size * 0.78);

    const solid = smooth(0.5, 1, p) * smooth(0.45, 1, this.morph);
    ctx.globalAlpha = solid * a * 0.5;
    ctx.drawImage(this.glyphs, cx - this.glyphs.width / 2, cy - this.glyphs.height / 2);

    ctx.fillStyle = col;
    const dust = 1 - solid * 0.2;
    for (const m of this.motes) {
      const k = smooth(m.delay, m.delay + 0.55, p);
      if (k <= 0) continue;
      const mk = smooth(0, 1, this.morph);
      const hx = lerp(m.px, m.x, mk), hy = lerp(m.py, m.y, mk);
      const drift = (1 - k) * 8 + 0.5;
      const x = lerp(m.sx, hx, k) + Math.sin(this.t * m.f + m.ph) * drift;
      const y = lerp(m.sy, hy, k) + Math.cos(this.t * m.f * 0.8 + m.ph) * drift;
      const tw = 0.55 + 0.45 * Math.sin(this.t * m.f * 1.7 + m.ph * 3);
      if (m.halo) glow(ctx, tone, x, y, 5.5 * G.u, k * a * tw * 0.35);
      ctx.globalAlpha = k * a * tw * dust * 0.85;
      ctx.beginPath(); ctx.arc(x, y, m.r * G.u * 0.85, 0, TAU); ctx.fill();
    }

    ctx.globalAlpha = smooth(0.7, 1, p) * a * 0.82;
    ctx.fillStyle = col;
    ctx.font = `300 ${Math.max(10.5, size * 0.108)}px ${FONT}`;
    ctx.textBaseline = 'middle';
    this.spaced(ctx, this.date, cx, cy + size * 0.64, size * 0.028);
    ctx.globalAlpha = 1;
  }
}
