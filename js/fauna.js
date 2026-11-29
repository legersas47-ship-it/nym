// La faune de NYM. Chaque animal a une place, un rythme, des besoins et une raison de partir.
import { TAU, clamp, lerp, approach, rand, randInt, pick, chance, noise1, waitTime, weighted, rgba, mix, glow, taper, smooth } from './util.js';

const BODY = '#0a1f1d';
const RIM = 'rgba(130,188,172,0.46)';

// ───────────── A. Organismes lumineux ─────────────
const SWARM_KINDS = {
  lumes:      { color: [152, 240, 204], core: [222, 255, 232], n: [5, 11], size: 1,    speed: 1 },
  braisilles: { color: [96, 204, 214],  core: [206, 244, 250], n: [3, 6],  size: 1.45, speed: 0.6 },
  poussins:   { color: [190, 232, 170], core: [236, 255, 214], n: [9, 16], size: 0.65, speed: 1.5 },
};

class Swarm {
  constructor(F, kind) {
    const { G } = F;
    this.F = F;
    this.kind = kind;
    this.k = SWARM_KINDS[kind];
    this.anchor = F.pickAttractor();
    const edge = chance(0.5);
    this.x = this.anchor && chance(0.5) ? this.anchor.ax : edge ? -20 : G.W + 20;
    this.y = this.anchor ? this.anchor.ay - rand(10, 60) * G.u : rand(G.hz, G.H * 0.85);
    this.vx = 0; this.vy = 0;
    this.age = 0;
    this.life = rand(55, 190);
    this.moveIn = rand(14, 45);
    this.fade = 0;
    this.near = chance(0.55);
    this.leaving = false;
    this.m = Array.from({ length: randInt(...this.k.n) }, () => ({
      x: this.x + rand(-30, 30), y: this.y + rand(-30, 30), vx: 0, vy: 0, p: rand(TAU), f: rand(0.5, 1.7) * F.genes.tempo, s: rand(0.7, 1.25) * F.genes.size, seed: rand(100),
    }));
  }
  update(e, dt) {
    const { G } = this.F;
    const u = G.u, sim = this.F.sim;
    this.age += dt;
    this.moveIn -= dt;
    if (this.moveIn <= 0) {
      this.anchor = chance(0.8) ? this.F.pickAttractor() : null;
      if (!this.anchor) this.wander = { x: rand(G.W * 0.1, G.W * 0.9), y: rand(G.hz - 40 * u, G.H * 0.82) };
      this.moveIn = rand(14, 50);
    }
    const windy = smooth(0.38, 0.75, Math.abs(sim.windX) + sim.rain * 0.4);
    if (this.age > this.life || windy > 0.7) this.leaving = true;
    this.fade = clamp(this.fade + (this.leaving ? -dt / (windy > 0.7 ? 3.5 : 9) : dt / 5));
    const goal = this.anchor ? { x: this.anchor.ax, y: this.anchor.ay - 22 * u } : this.wander || { x: this.x, y: this.y };
    this.vx = approach(this.vx, clamp((goal.x - this.x) / (6 * u), -17, 17) * u * this.k.speed, 3, dt);
    this.vy = approach(this.vy, clamp((goal.y - this.y) / (6 * u), -13, 13) * u * this.k.speed, 3, dt);
    this.x += (this.vx + sim.windX * windy * 90 * u) * dt;
    this.y += (this.vy - (this.leaving ? 6 * u : 0)) * dt;
    const spread = (30 + windy * 120) * u;
    for (const f of this.m) {
      // vol irrégulier : impulsions, pauses, rappel élastique vers le groupe
      const jx = noise1(e.t * f.f * 1.3 + f.seed) * 70 * u;
      const jy = noise1(e.t * f.f * 1.1 + f.seed + 31) * 60 * u;
      const dx = this.x - f.x, dy = this.y - f.y;
      const d = Math.hypot(dx, dy);
      const pull = d > spread ? 2.4 : 0.55;
      f.vx += (jx * this.k.speed + dx * pull + sim.windX * windy * 140 * u) * dt;
      f.vy += (jy * this.k.speed + dy * pull) * dt;
      const damp = Math.exp(-dt * 1.5);
      f.vx *= damp; f.vy *= damp;
      f.x += f.vx * dt; f.y += f.vy * dt;
    }
  }
  get dead() { return this.leaving && this.fade <= 0; }
  draw(ctx, e) {
    const u = e.u;
    for (const f of this.m) {
      const blink = Math.pow(0.5 + 0.5 * Math.sin(e.t * f.f * 1.9 + f.p), 2.2);
      const a = this.fade * (0.2 + 0.8 * blink) * e.glow;
      const s = this.k.size * f.s * (this.near ? 1.15 : 0.8) * u;
      glow(ctx, this.k.color, f.x, f.y, 7.5 * s, 0.75 * a);
      ctx.fillStyle = rgba(this.k.core, 0.9 * a);
      ctx.beginPath(); ctx.arc(f.x, f.y, 0.95 * s, 0, TAU); ctx.fill();
      if (this.near && this.kind !== 'poussins') {
        // ailes membraneuses à peine perceptibles
        const flap = Math.sin(e.t * 23 + f.p) * 0.6;
        ctx.strokeStyle = rgba(this.k.core, 0.2 * this.fade * e.glow);
        ctx.lineWidth = 0.6 * u;
        ctx.beginPath();
        ctx.moveTo(f.x, f.y); ctx.lineTo(f.x - 3.6 * s, f.y - (1 + flap * 2.4) * s);
        ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + 3.6 * s, f.y - (1 + flap * 2.4) * s);
        ctx.stroke();
      }
      this.F.atmo.reflect(ctx, this.k.color, f.x, 2 * (this.F.G.hz + (f.y - this.F.G.hz) * 0.5 + 60 * u) - f.y, 3.4 * s, 0.35 * a);
    }
  }
}

// Méduses aériennes : montent par contractions, dérivent avec l'air.
class Jelly {
  constructor(F) {
    const { G } = F;
    this.F = F;
    this.dir = F.sim.dir;
    this.x = this.dir > 0 ? -30 : G.W + 30;
    this.y = rand(G.H * 0.3, G.H * 0.68);
    this.base = this.y;
    this.vy = 0;
    this.r = rand(7, 17) * G.u * F.genes.size;
    this.p = rand(TAU);
    this.rate = rand(1.0, 1.5) * F.genes.tempo;
    this.speed = rand(4, 9) * G.u;
    this.near = this.r > 11 * G.u;
    this.fade = 0;
    this.age = 0;
  }
  update(e, dt) {
    this.age += dt;
    this.fade = clamp(this.fade + dt / 6);
    const beat = Math.sin(e.t * this.rate + this.p);
    if (beat > 0.65) this.vy -= 16 * this.F.G.u * dt;
    this.vy += ((this.base - this.y) * 0.03 + 3.4 * this.F.G.u) * dt;
    this.vy *= Math.exp(-dt * 0.7);
    this.y += this.vy * dt;
    this.x += (this.dir * this.speed + this.F.sim.windX * 46 * this.F.G.u) * dt;
  }
  get dead() { return this.age > 20 && (this.x < -80 || this.x > this.F.G.W + 80); }
  draw(ctx, e) {
    const u = e.u;
    const beat = Math.sin(e.t * this.rate + this.p);
    const w = this.r * (1 - 0.17 * Math.max(0, beat)), h = this.r * (0.82 + 0.2 * Math.max(0, beat)) * this.F.genes.stretch;
    const a = this.fade * e.glow * (0.72 + 0.28 * Math.sin(e.t * 0.37 + this.p));
    const { x, y } = this;
    glow(ctx, [110, 214, 210], x, y - h * 0.2, this.r * 3.2, 0.2 * a);
    const lean = clamp(this.F.sim.windX + this.dir * 0.12, -1, 1);
    ctx.lineWidth = 0.65 * u;
    const strandsN = this.F.genes.tendrils;
    for (let i = 0; i < strandsN; i++) {
      const k = i / (strandsN - 1) - 0.5;
      const len = this.r * (2.1 + ((i * 37) % 11) / 6);
      ctx.strokeStyle = rgba([166, 232, 220], 0.26 * a);
      ctx.beginPath();
      ctx.moveTo(x + k * w * 1.5, y);
      for (let j = 1; j <= 8; j++) {
        const t = j / 8;
        ctx.lineTo(x + k * w * 1.5 * (1 - t * 0.4) + Math.sin(e.t * 1.6 - t * 4 + i + this.p) * 3.2 * u * t - lean * len * t * t * 0.7, y + len * t);
      }
      ctx.stroke();
    }
    const gr = ctx.createLinearGradient(x, y - h, x, y + 2);
    gr.addColorStop(0, rgba([178, 236, 226], 0.34 * this.fade * (0.4 + 0.6 * e.glow)));
    gr.addColorStop(1, rgba([70, 160, 160], 0.08 * this.fade));
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.bezierCurveTo(x - w, y - h * 1.35, x + w, y - h * 1.35, x + w, y);
    ctx.quadraticCurveTo(x + w * 0.5, y - h * 0.2, x, y + h * 0.04);
    ctx.quadraticCurveTo(x - w * 0.5, y - h * 0.2, x - w, y);
    ctx.fill();
    ctx.strokeStyle = rgba([188, 244, 232], 0.4 * a);
    ctx.stroke();
    glow(ctx, [192, 250, 220], x, y - h * 0.48, this.r * 0.55, 0.65 * a);
    this.F.atmo.reflect(ctx, [110, 214, 210], x, this.F.G.H * 1.5 - y * 0.75, this.r, 0.2 * a);
  }
}

// ───────────── B. Amphibiens : les mirelles ─────────────
class Mirelle {
  constructor(F, grand = false) {
    this.F = F;
    this.grand = grand;
    this.size = (grand ? 1.5 : rand(0.82, 1.08)) * F.genes.size;
    this.perch = F.freePerch(null, Infinity);
    this.state = this.perch ? 'emerge' : 'gone';
    this.k = 0;
    this.dir = chance(0.5) ? 1 : -1;
    this.timer = rand(5, 14);
    this.life = rand(50, 200);
    this.age = 0;
    this.sac = 0; this.calls = 0; this.callIn = 0;
    this.look = 0; this.lookTarget = 0;
    this.blink = 0;
    this.x = this.perch?.x ?? 0;
    this.y = this.perch?.y ?? 0;
    this.lift = 0; this.stretch = 0; this.alpha = 1;
    if (this.perch) F.atmo.ripple(this.x, this.y + 3 * F.G.u, 1, 0.8);
  }
  get dead() { return this.state === 'gone'; }
  hop(to) {
    this.from = { x: this.x, y: this.y };
    this.to = to;
    this.perch = to;
    this.dir = to.x >= this.x ? 1 : -1;
    this.state = 'hop';
    this.k = 0;
    this.dur = 0.4 + Math.hypot(to.x - this.x, to.y - this.y) / (420 * this.F.G.u);
  }
  dive() {
    if (this.state === 'dive' || this.state === 'gone') return;
    const u = this.F.G.u;
    this.from = { x: this.x, y: this.y };
    this.to = { x: clamp(this.x + this.dir * rand(24, 55) * u, 12, this.F.G.W - 12), y: this.y + rand(4, 16) * u };
    if (this.to.y > this.F.G.groundY(this.to.x) - 8) this.to = { x: this.x, y: this.y - 3 };
    this.perch = null;
    this.state = 'dive';
    this.k = 0; this.dur = 0.55;
  }
  startle() {
    if (this.state !== 'sit') return;
    if (chance(0.45)) this.dive();
    else { this.timer = rand(6, 14); this.calls = 0; }
  }
  update(e, dt) {
    const { sim, atmo, G } = this.F;
    const u = G.u;
    this.age += dt;
    this.sac = approach(this.sac, 0, 0.1, dt);
    this.blink = Math.max(0, this.blink - dt);
    if (this.state === 'emerge') {
      this.k += dt / 2.2;
      this.y = this.perch.y;
      if (this.k >= 1) this.state = 'sit';
    } else if (this.state === 'sit') {
      // suit son perchoir (un nénuphar dérive)
      if (this.perch.pad) { this.x = approach(this.x, this.perch.pad.cx ?? this.x, 0.2, dt); this.y = (this.perch.pad.cy ?? this.y) - 1; }
      else this.y = this.perch.y - e.rise * 0.2;
      if (chance(dt * 0.22)) this.blink = 0.16;
      if (chance(dt * 0.16)) this.lookTarget = rand(-1, 1);
      this.look = approach(this.look, this.lookTarget, 0.5, dt);
      if (this.calls > 0) {
        this.callIn -= dt;
        if (this.callIn <= 0) {
          this.calls--;
          this.callIn = this.grand ? 0.85 : rand(0.3, 0.55);
          this.sac = 1;
          this.F.sound('croak', this.x, { low: this.grand, depth: G.depth(this.y) });
        }
      } else if (chance(dt * (0.012 + sim.after * 0.04 + sim.rain * 0.015))) {
        this.calls = randInt(1, this.grand ? 3 : 4);
        this.callIn = 0;
      }
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = rand(4, 19);
        const seekShelter = sim.rain > 0.7 || Math.abs(sim.windX) > 0.55;
        const leaving = this.age > this.life || (sim.after < 0.1 && sim.rain < 0.05 && chance(0.12));
        if (leaving || chance(0.07)) this.dive();
        else if (seekShelter) {
          if (!this.perch.shelter) {
            const s = this.F.freePerch(this, Infinity, true);
            if (s) this.hop(s); else this.dive();
          } else this.timer = rand(14, 30);
        } else if (chance(0.62)) {
          const next = this.F.freePerch(this, 170 * u);
          if (next) this.hop(next);
        } else this.dir *= -1;
      }
    } else if (this.state === 'hop' || this.state === 'dive') {
      this.k = Math.min(1, this.k + dt / this.dur);
      const k = this.k;
      const tx = this.to.pad ? this.to.pad.cx ?? this.to.x : this.to.x;
      this.x = lerp(this.from.x, tx, k);
      this.y = lerp(this.from.y, this.to.y, k);
      this.lift = Math.sin(Math.PI * k) * (this.state === 'dive' ? 24 : 34) * u * (0.4 + G.depth(this.y));
      this.stretch = Math.sin(Math.PI * k);
      this.alpha = this.state === 'dive' ? 1 - smooth(0.88, 1, k) : 1;
      if (k >= 1) {
        this.lift = 0; this.stretch = 0;
        if (this.state === 'dive') {
          atmo.ripple(this.x, this.y, 2.1, 1.1);
          this.F.sound('plop', this.x, { big: this.grand });
          this.state = 'gone';
        } else {
          atmo.ripple(this.x, this.y + 2 * u, 0.8, 0.6);
          this.state = 'sit';
          this.timer = rand(5, 17);
        }
      }
    }
  }
  draw(ctx, e) {
    if (this.state === 'gone') return;
    const u = e.u;
    const s = this.size * (0.52 + e.G.depth(this.y) * 0.9) * u * 1.16;
    ctx.save();
    ctx.globalAlpha = this.alpha;
    if (this.state === 'emerge') {
      ctx.beginPath(); ctx.rect(this.x - 40 * s, this.y - 40 * s, 80 * s, 41 * s); ctx.clip();
      ctx.translate(0, (1 - smooth(0, 1, this.k)) * 15 * s);
    }
    ctx.translate(this.x, this.y - this.lift);
    ctx.scale(this.dir * s, s * clamp(this.F.genes.stretch, 0.8, 1.3));
    if (this.state === 'hop') ctx.rotate(lerp(-0.5, 0.35, this.k));
    if (this.state === 'dive') ctx.rotate(lerp(-0.5, 1.15, this.k));
    const st = this.stretch;
    const head = this.look * 0.9;
    // pattes arrière repliées ou détendues
    ctx.strokeStyle = BODY;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-5, -4);
    ctx.lineTo(lerp(-12, -17, st), lerp(-9, 0, st));
    ctx.lineTo(lerp(-9, -25, st), lerp(0, 4, st));
    ctx.lineTo(lerp(-3, -30, st), lerp(0.5, 3, st));
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(6, -5); ctx.lineTo(lerp(9, 15, st), lerp(0, 1, st)); ctx.lineTo(lerp(12.5, 18, st), lerp(0, 3, st));
    ctx.stroke();
    // corps
    ctx.fillStyle = BODY;
    ctx.beginPath();
    ctx.moveTo(-12, -3);
    ctx.bezierCurveTo(-10, -11, -1, -14, 5, -12 + head * 0.4);
    ctx.bezierCurveTo(8, -16 + head, 14, -14 + head, 15, -10 + head);
    ctx.bezierCurveTo(15.5, -7 + head * 0.7, 10, -5, 7, -4);
    ctx.bezierCurveTo(1, 0, -9, 0.5, -12, -3);
    ctx.fill();
    ctx.strokeStyle = RIM;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(-10.5, -6);
    ctx.bezierCurveTo(-7, -12, -1, -14, 5, -12 + head * 0.4);
    ctx.bezierCurveTo(8, -16 + head, 14, -14 + head, 15, -10 + head);
    ctx.stroke();
    // sac vocal translucide
    if (this.sac > 0.04) {
      ctx.fillStyle = rgba([150, 220, 188], 0.16 + this.sac * 0.3);
      ctx.beginPath(); ctx.ellipse(10.5, -4 + head * 0.5, 2.6 + this.sac * 3.4, 1.6 + this.sac * 3, 0, 0, TAU); ctx.fill();
    }
    const crest = this.grand ? 1 : this.F.genes.crest;
    if (crest > 0.3) {
      ctx.strokeStyle = 'rgba(124,190,170,0.55)';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) { ctx.moveTo(-6 + i * 2.6, -11.4 - i * 0.2); ctx.quadraticCurveTo(-8 + i * 2.6, -12 - 4 * crest, -10 + i * 2.8, -12 - (5 + Math.sin(i * 1.2) * 2) * crest); }
      ctx.stroke();
    }
    // œil
    if (this.blink <= 0) {
      ctx.fillStyle = 'rgba(190,240,206,0.92)';
      ctx.beginPath(); ctx.ellipse(10.8, -12 + head, 1.7, 1.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#02100d';
      ctx.fillRect(10.7 + this.look * 0.5, -13.2 + head, 0.7, 2.4);
    }
    glow(ctx, [150, 230, 190], 10.8, -12 + head, 5, 0.35 * e.glow * this.alpha);
    const pulse = (0.5 + 0.5 * Math.sin(e.t * 1.4 + this.size * 9)) * e.glow * this.alpha;
    for (let i = 0; i < 4; i++) {
      glow(ctx, [104, 220, 196], -7 + i * 3.3, -9.6 - Math.sin((i + 0.5) * 0.8) * 1.6, 2.4, 0.75 * pulse);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

// Bancs de lueurs sous la surface, vifs quand il pleut.
class Shoal {
  constructor(F) {
    const { G } = F;
    this.F = F;
    this.dir = chance(0.5) ? 1 : -1;
    this.x = this.dir > 0 ? -50 : G.W + 50;
    this.y = rand(G.hz + (G.H - G.hz) * 0.1, G.hz + (G.H - G.hz) * 0.62);
    this.base = this.y;
    this.speed = rand(7, 17) * G.u;
    this.seed = rand(100);
    this.m = Array.from({ length: randInt(3, 8) }, () => ({ ox: rand(-42, 42), oy: rand(-11, 11), p: rand(TAU), s: rand(0.7, 1.3) }));
    this.age = 0;
  }
  update(e, dt) {
    const { sim, G, atmo } = this.F;
    this.age += dt;
    const lively = 1 + sim.rain * 1.6;
    this.x += this.dir * this.speed * lively * (0.75 + 0.45 * noise1(e.t * 0.3 + this.seed)) * dt;
    this.y = this.base + noise1(e.t * 0.11 + this.seed) * 26 * G.u;
    if (chance(dt * 0.025 * lively)) {
      const m = pick(this.m);
      atmo.ripple(this.x + m.ox * G.u, this.y + m.oy * G.u * 0.5, 0.7, 0.6);
    }
  }
  get dead() { return this.age > 10 && (this.x < -90 || this.x > this.F.G.W + 90); }
  draw(ctx, e) {
    const u = e.u, sim = this.F.sim;
    const sc = 0.4 + e.G.depth(this.y) * 0.9;
    for (const m of this.m) {
      const x = this.x + (m.ox + Math.sin(e.t * 0.8 + m.p) * 7) * u * sc;
      const y = this.y + (m.oy + Math.sin(e.t * 1.1 + m.p * 2) * 3) * u * sc;
      if (y > e.G.groundY(x) - 3 || y < e.G.hz + 2) continue;
      const a = (0.16 + sim.rain * 0.28 + sim.bio * 0.1) * (0.6 + 0.4 * Math.sin(e.t * 1.7 + m.p)) * e.glow;
      glow(ctx, [76, 200, 186], x, y, 9 * u * sc * m.s, a, 3.2 * u * sc);
      ctx.strokeStyle = rgba([160, 232, 214], a * 1.2);
      ctx.lineWidth = 1.1 * u * sc;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x - this.dir * 5 * u * sc, y + Math.sin(e.t * 6 + m.p) * 2 * u * sc, x - this.dir * 9 * u * sc, y);
      ctx.stroke();
    }
  }
}

// ───────────── C. Créatures terrestres ─────────────
// L'Arpenteur traverse les hauts-fonds et passe derrière les grands arbres.
class Strider {
  constructor(F) {
    const { G } = F;
    this.F = F;
    this.dir = chance(0.5) ? 1 : -1;
    this.s = rand(0.8, 1.12) * G.u * F.genes.size;
    this.long = F.genes.stretch;
    this.x = this.dir > 0 ? -55 * this.s : G.W + 55 * this.s;
    this.y = G.hz + (G.H - G.hz) * rand(0.07, 0.12);
    this.speed = rand(7.5, 11) * G.u * F.genes.tempo;
    const stance = F.genes.legs === 6
      ? [[-28, false], [-17, true], [-5, false], [8, true], [19, false], [30, true]]
      : [[-26, false], [-11, true], [13, false], [27, true]];
    this.legs = stance.map(([off, back]) => ({
      off, back, foot: this.x + off * this.s * this.dir, from: 0, to: 0, k: 1, lift: 0,
    }));
    this.alert = 0;
    this.pauseIn = rand(7, 22);
    this.neck = 0;
    this.age = 0;
  }
  startle(len = rand(4, 10)) { this.alert = Math.max(this.alert, len); }
  update(e, dt) {
    this.age += dt;
    this.pauseIn -= dt;
    if (this.pauseIn <= 0) { this.startle(rand(3, 9)); this.pauseIn = rand(14, 40); this.graze = chance(0.55); }
    if (this.alert > 0) this.alert -= dt;
    else this.graze = false;
    const moving = this.alert <= 0;
    this.v = approach(this.v ?? this.speed, moving ? this.speed : 0, 0.7, dt);
    this.x += this.dir * this.v * dt;
    this.neck = approach(this.neck, this.alert > 0 ? (this.graze ? 1 : -1) : 0, 1.1, dt);
    const busy = this.legs.filter((l) => l.k < 1).length;
    let started = 0;
    for (const l of this.legs) {
      const rest = this.x + l.off * this.s * this.dir;
      if (l.k >= 1) {
        const lag = (rest - l.foot) * this.dir;
        if (lag > 11 * this.s && busy + started < (this.legs.length > 4 ? 2 : 1)) { l.from = l.foot; l.to = rest + 12 * this.s * this.dir; l.k = 0; started++; }
      } else {
        l.k = Math.min(1, l.k + dt / 0.75);
        l.foot = lerp(l.from, l.to, smooth(0, 1, l.k));
        l.lift = Math.sin(Math.PI * l.k) * 11 * this.s;
        if (l.k >= 1) { l.lift = 0; this.F.atmo.ripple(l.foot, this.y + (l.back ? -2 : 2) * this.s, 0.75, 0.65); }
      }
    }
  }
  get dead() { return this.age > 15 && (this.x < -90 * this.s || this.x > this.F.G.W + 90 * this.s); }
  paint(ctx, e, ref) {
    const s = this.s, d = this.dir;
    const by = this.y - 47 * s + Math.sin(e.t * 1.7) * 0.8 * s + (this.graze && this.alert > 0 ? 3 * s : 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const l of this.legs) {
      const hipX = this.x + l.off * 0.38 * s * d, hipY = by + 2 * s;
      const fx = l.foot, fy = this.y - l.lift + (l.back ? -2 : 2) * s;
      const kx = (hipX + fx) / 2 + (l.off > 0 ? 1 : -1) * d * 10 * s;
      const ky = Math.min(hipY, fy) - 8 * s + (fy - hipY) * 0.12;
      ctx.strokeStyle = l.back ? '#0b2022' : '#061514';
      ctx.lineWidth = 2.5 * s;
      ctx.beginPath(); ctx.moveTo(hipX, hipY); ctx.lineTo(kx, ky); ctx.stroke();
      ctx.lineWidth = 1.35 * s;
      ctx.beginPath(); ctx.moveTo(kx, ky); ctx.quadraticCurveTo(lerp(kx, fx, 0.6) + d * 2 * s, lerp(ky, fy, 0.5), fx, fy); ctx.stroke();
    }
    ctx.fillStyle = '#061615';
    ctx.beginPath();
    ctx.moveTo(this.x - d * 21 * s, by + 2 * s);
    ctx.bezierCurveTo(this.x - d * 15 * s, by - 14 * s, this.x + d * 9 * s, by - 13 * s, this.x + d * 17 * s, by - 2 * s);
    ctx.bezierCurveTo(this.x + d * 7 * s, by + 8 * s, this.x - d * 11 * s, by + 8 * s, this.x - d * 21 * s, by + 2 * s);
    ctx.fill();
    const hx = this.x + d * (34 + this.neck * 4) * s;
    const hy = by - (21 * this.long - this.neck * (this.neck > 0 ? 33 + 21 * this.long : 11)) * s;
    ctx.fillStyle = '#061615';
    taper(ctx, [this.x + d * 12 * s, by - 3 * s, this.x + d * 25 * s, by - 4 * s, hx - d * 12 * s, hy + (this.neck > 0.4 ? -14 : 10) * s, hx, hy], 6.5 * s, 2.6 * s, 12);
    ctx.beginPath(); ctx.ellipse(hx + d * 3 * s, hy, 5.8 * s, 2.7 * s, d * (0.25 + Math.max(0, this.neck) * 0.8), 0, TAU); ctx.fill();
    if (ref) return;
    ctx.strokeStyle = 'rgba(122,180,166,0.45)';
    ctx.lineWidth = 0.8 * s;
    ctx.beginPath();
    ctx.moveTo(this.x - d * 18 * s, by - 3 * s);
    ctx.bezierCurveTo(this.x - d * 11 * s, by - 13 * s, this.x + d * 8 * s, by - 13 * s, this.x + d * 16 * s, by - 4 * s);
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const px = this.x - d * (15 - i * 6.5) * s;
      ctx.moveTo(px, by - 8.5 * s);
      ctx.quadraticCurveTo(px - d * 4 * s, by - 18 * s, px - d * (7 + Math.sin(e.t * 1.2 + i) * 1.5) * s - this.F.sim.windX * 4 * s, by - 19 * s);
    }
    ctx.stroke();
    // les veilleuses s'éteignent quand il se fige, inquiet
    const calm = this.alert > 0 && !this.graze ? 0.25 : 1;
    for (let i = 0; i < 4; i++) glow(ctx, [136, 232, 206], this.x - d * (10 - i * 6.4) * s, by + 1.5 * s, 3.2 * s, 0.75 * e.glow * calm * (0.65 + 0.35 * Math.sin(e.t * 1.1 - i)));
    glow(ctx, [206, 252, 224], hx + d * 5 * s, hy - 0.4 * s, 3.4 * s, 0.85 * e.glow);
  }
  draw(ctx, e) {
    ctx.save();
    ctx.translate(0, this.y * 1.72);
    ctx.scale(1, -0.72);
    ctx.globalAlpha = 0.24;
    this.paint(ctx, e, true);
    ctx.restore();
    this.paint(ctx, e, false);
    ctx.lineCap = 'butt';
  }
}

// Le Brouteur : dos annelé, pores lumineux, flâne entre les plantes de la berge.
class Grazer {
  constructor(F) {
    const { G } = F;
    this.F = F;
    this.left = chance(0.6);
    this.edge = this.left ? -45 * G.u : G.W + 45 * G.u;
    this.x = this.edge;
    this.dir = this.left ? 1 : -1;
    const span = () => (this.left ? G.W * rand(0.12, 0.43) : G.W * rand(0.62, 0.9));
    this.goals = Array.from({ length: randInt(2, 4) }, span);
    this.goals.push(this.edge);
    this.pause = 0;
    this.alert = 0;
    this.walk = 0;
    this.head = 0;
    this.s = rand(1.15, 1.45) * G.u;
    this.done = false;
    this.y = G.groundY(this.x < 0 ? 0 : G.W) + 14 * G.u;
  }
  startle() { this.alert = rand(5, 12); }
  update(e, dt) {
    const goal = this.goals[0];
    if (this.alert > 0) this.alert -= dt;
    else if (this.pause > 0) {
      this.pause -= dt;
      if (chance(dt * 0.025)) this.startle();
    } else if (goal !== undefined) {
      if (Math.abs(goal - this.x) < 3) {
        this.goals.shift();
        this.pause = rand(6, 22);
        if (!this.goals.length) this.done = true;
      } else {
        this.dir = Math.sign(goal - this.x);
        // avance par à-coups, comme un animal qui hésite
        const step = 0.55 + 0.45 * Math.max(0, Math.sin(this.walk * 0.9));
        this.x += this.dir * 8.5 * this.F.G.u * step * dt;
        this.walk += dt * 4.2;
      }
    }
    this.head = approach(this.head, this.pause > 0 && this.alert <= 0 ? 1 : 0, 0.8, dt);
    const gx = clamp(this.x, 4, this.F.G.W - 4);
    const ground = Math.min(this.F.G.groundY(gx), this.F.G.H - 20 * this.F.G.u);
    this.y = approach(this.y, ground + 13 * this.F.G.u + e.sink, 0.5, dt);
    this.curl = approach(this.curl || 0, this.alert > 0 ? 1 : 0, this.alert > 0 ? 0.18 : 1.4, dt);
  }
  get dead() { return this.done; }
  draw(ctx, e) {
    const s = this.s, c = this.curl || 0;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(this.dir * s, s);
    const N = this.F.genes.segments;
    const long = 44 * Math.sqrt(N / 7);
    const seg = [];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      seg.push({
        x: (t - 0.5) * long * (1 - c * 0.38),
        y: -7 - Math.sin(t * Math.PI) * (8 + c * 7) - Math.sin(this.walk - i * 0.9) * 0.8,
        rx: 6 + Math.sin(t * Math.PI) * 3.4, ry: 5 + Math.sin(t * Math.PI) * 4,
      });
    }
    ctx.strokeStyle = '#04100f';
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < N - 1; i++) {
      const sw = Math.sin(this.walk - i * 1.25) * 3.2 * (1 - c);
      ctx.moveTo(seg[i].x, seg[i].y + 3);
      ctx.quadraticCurveTo(seg[i].x + sw + 3, -3, seg[i].x + sw, 1);
    }
    ctx.stroke();
    // tête et palpes
    const hx = seg[N - 1].x + 7 - c * 6, hy = seg[N - 1].y + 1 + this.head * (4.5 + Math.sin(e.t * 5) * 0.8);
    ctx.fillStyle = BODY;
    ctx.beginPath(); ctx.ellipse(hx, hy, 5.4, 3.8, 0.2 + this.head * 0.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = RIM;
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    for (const k of [0, 1]) {
      const wv = Math.sin(e.t * (1.9 + k * 0.7) + k * 2) * 3 * (1 - c);
      ctx.moveTo(hx + 3, hy - 2);
      ctx.quadraticCurveTo(hx + 11, hy - 11 - k * 4 + c * 9, hx + 17 - c * 12 + k * 2, hy - 7 - k * 6 + wv + c * 7);
    }
    ctx.stroke();
    seg.forEach((q, i) => {
      ctx.fillStyle = i % 2 ? '#0b2320' : '#091d1c';
      ctx.beginPath(); ctx.ellipse(q.x, q.y, q.rx, q.ry, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = RIM;
      ctx.beginPath(); ctx.ellipse(q.x, q.y, q.rx, q.ry, 0, Math.PI * 1.08, Math.PI * 1.88); ctx.stroke();
      const a = (1 - c * 0.93) * e.glow * (0.5 + 0.5 * Math.sin(e.t * 1.3 - i * 0.75));
      glow(ctx, [128, 236, 196], q.x - 1, q.y - q.ry * 0.38, 4.4, 0.85 * a);
      ctx.fillStyle = rgba([210, 255, 228], 0.65 * a);
      ctx.fillRect(q.x - 1.5, q.y - q.ry * 0.38 - 0.5, 1.2, 1.2);
    });
    glow(ctx, [200, 250, 214], hx + 2.5, hy - 0.6, 2.8, 0.8 * e.glow * (1 - c));
    ctx.restore();
    ctx.lineCap = 'butt';
  }
}

// ───────────── D. Espèces rares ─────────────
// Le Veilleur : colosse aux pattes interminables, loin derrière l'horizon.
class Watcher {
  constructor(F) {
    const { G } = F;
    this.F = F;
    this.dir = chance(0.5) ? 1 : -1;
    this.h = Math.min(G.hz * 0.66, 290 * G.u) * rand(0.85, 1.05);
    this.x = this.dir > 0 ? -this.h * 0.4 : G.W + this.h * 0.4;
    this.speed = rand(3.6, 5) * G.u;
    this.walk = 0;
    this.age = 0;
    this.moanIn = rand(14, 30);
  }
  update(e, dt) {
    this.age += dt;
    this.x += this.dir * this.speed * (0.72 + 0.28 * Math.abs(Math.sin(this.walk * 2))) * dt;
    this.walk += dt * 0.42;
    this.moanIn -= dt;
    if (this.moanIn <= 0) { this.moanIn = rand(28, 55); this.F.sound('moan', this.x, {}); }
  }
  get dead() { return this.age > 20 && (this.x < -this.h * 0.5 || this.x > this.F.G.W + this.h * 0.5); }
  draw(ctx, e) {
    const { hz, u } = e.G;
    const h = this.h, d = this.dir, x = this.x;
    const by = hz - h * 0.68 + Math.sin(this.walk * 4) * h * 0.007;
    const a = 0.74 * smooth(0, 14, this.age);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = ctx.fillStyle = '#0e2d31';
    ctx.lineCap = 'round';
    [[-0.15, 0], [-0.07, Math.PI], [0.08, Math.PI * 0.5], [0.16, Math.PI * 1.5]].forEach(([off, ph]) => {
      const cyc = this.walk + ph;
      const fx = x + (off * 1.55 + Math.sin(cyc) * 0.07) * h * d;
      const fy = hz + 3 - Math.max(0, Math.cos(cyc)) * h * 0.045;
      const hx = x + off * h * 0.7 * d;
      const kx = (hx + fx) / 2 + Math.sign(off) * d * h * 0.085, ky = lerp(by, fy, 0.42);
      ctx.lineWidth = h * 0.022;
      ctx.beginPath(); ctx.moveTo(hx, by); ctx.quadraticCurveTo(kx, ky - h * 0.06, kx, ky); ctx.stroke();
      ctx.lineWidth = h * 0.0105;
      ctx.beginPath(); ctx.moveTo(kx, ky); ctx.quadraticCurveTo(kx - d * h * 0.012, lerp(ky, fy, 0.55), fx, fy); ctx.stroke();
    });
    ctx.beginPath();
    ctx.moveTo(x - d * h * 0.23, by + h * 0.05);
    ctx.bezierCurveTo(x - d * h * 0.19, by - h * 0.13, x + d * h * 0.08, by - h * 0.16, x + d * h * 0.16, by - h * 0.035);
    ctx.bezierCurveTo(x + d * h * 0.08, by + h * 0.055, x - d * h * 0.1, by + h * 0.04, x - d * h * 0.23, by + h * 0.05);
    ctx.fill();
    const sway = Math.sin(this.walk * 0.7) * h * 0.018;
    const nx = x + d * h * 0.31 + sway, ny = by - h * 0.28;
    taper(ctx, [x + d * h * 0.12, by - h * 0.05, x + d * h * 0.25, by - h * 0.08, x + d * h * 0.18, ny - h * 0.02, nx, ny], h * 0.062, h * 0.018, 18);
    ctx.beginPath(); ctx.ellipse(nx + d * h * 0.035, ny + h * 0.007, h * 0.054, h * 0.018, d * 0.28, 0, TAU); ctx.fill();
    // voiles pendants
    ctx.lineWidth = 0.8 * u;
    ctx.beginPath();
    for (let i = 0; i < 22; i++) {
      const px = x + d * h * (-0.2 + i * 0.016);
      const len = h * (0.07 + Math.abs(noise1(i * 2.1)) * 0.2);
      const wv = Math.sin(e.t * 0.5 + i * 0.6) * h * 0.012 - d * h * 0.02;
      ctx.moveTo(px, by + h * 0.02);
      ctx.quadraticCurveTo(px, by + len * 0.65, px + wv, by + len);
    }
    ctx.stroke();
    ctx.restore();
    glow(ctx, [190, 238, 220], nx + d * h * 0.058, ny + h * 0.006, 5.5 * u, a * (0.5 + 0.4 * Math.sin(e.t * 0.45)) * e.glow);
    for (let i = 0; i < 6; i++) glow(ctx, [90, 190, 180], x + d * h * (-0.14 + i * 0.047), by - h * 0.012, 2.4 * u, a * 0.4 * e.glow * (0.5 + 0.5 * Math.sin(e.t * 0.8 - i * 0.9)));
  }
}

// La Raie des brumes : immense planeur qui voile les étoiles.
class SkyRay {
  constructor(F) {
    const { G } = F;
    this.F = F;
    this.dir = chance(0.5) ? 1 : -1;
    this.span = Math.max(G.W, 390) * rand(0.34, 0.5);
    this.x = this.dir > 0 ? -this.span : G.W + this.span;
    this.y = G.hz * rand(0.3, 0.66);
    this.speed = rand(9, 14) * G.u;
    this.age = 0;
    this.songIn = rand(9, 20);
  }
  update(e, dt) {
    this.age += dt;
    this.x += this.dir * this.speed * dt;
    this.y -= dt * 0.7 * this.F.G.u;
    this.songIn -= dt;
    if (this.songIn <= 0) { this.songIn = rand(24, 50); this.F.sound('song', this.x, {}); }
  }
  get dead() { return this.age > 20 && (this.x < -this.span * 1.2 || this.x > this.F.G.W + this.span * 1.2); }
  draw(ctx, e) {
    const w = this.span / 2, d = this.dir;
    const flap = Math.sin(e.t * 0.62);
    const tip = -flap * w * 0.3, tip2 = -Math.sin(e.t * 0.62 - 0.9) * w * 0.17;
    ctx.save();
    ctx.translate(this.x, this.y + flap * 4 * e.u);
    ctx.rotate(-d * 0.07);
    ctx.scale(d, 1);
    ctx.fillStyle = 'rgba(2,13,18,0.6)';
    ctx.beginPath();
    ctx.moveTo(w * 0.52, 0);
    ctx.bezierCurveTo(w * 0.32, -w * 0.09, w * 0.1, -w * 0.12, -w * 0.18, -w * 0.28 + tip);
    ctx.bezierCurveTo(-w * 0.2, -w * 0.12 + tip * 0.3, -w * 0.28, -w * 0.05, -w * 0.46, -w * 0.015);
    ctx.quadraticCurveTo(-w * 0.9, w * 0.01 + tip2 * 0.4, -w * 1.5, w * 0.06 + tip2);
    ctx.quadraticCurveTo(-w * 0.9, w * 0.045 + tip2 * 0.4, -w * 0.45, w * 0.03);
    ctx.bezierCurveTo(-w * 0.25, w * 0.075, -w * 0.12, w * 0.09 + tip * 0.2, -w * 0.06, w * 0.2 + tip * 0.65);
    ctx.bezierCurveTo(w * 0.12, w * 0.09, w * 0.35, w * 0.08, w * 0.52, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,180,178,0.2)';
    ctx.lineWidth = 0.9 * e.u;
    ctx.beginPath();
    ctx.moveTo(w * 0.52, 0);
    ctx.bezierCurveTo(w * 0.32, -w * 0.09, w * 0.1, -w * 0.12, -w * 0.18, -w * 0.28 + tip);
    ctx.stroke();
    for (let i = 0; i < 9; i++) {
      const t = i / 9;
      glow(ctx, [112, 220, 206], lerp(w * 0.4, -w * 0.36, t), Math.sin(t * 3) * w * 0.012 + w * 0.012, 3 * e.u, 0.42 * e.glow * (0.5 + 0.5 * Math.sin(e.t * 0.9 - i * 0.7)));
    }
    ctx.restore();
  }
}

// Le Dormeur : une colline qui n'en était pas une.
class Sleeper {
  constructor(F) {
    const { G } = F;
    this.F = F;
    this.x = G.W * rand(0.34, 0.66);
    this.y = G.hz + (G.H - G.hz) * rand(0.035, 0.06);
    this.w = rand(62, 82) * G.u;
    this.age = 0;
    this.len = rand(50, 70);
    this.rippleIn = 0;
    this.called = false;
    this.drift = rand(-1.2, 1.2) * G.u;
  }
  update(e, dt) {
    this.age += dt;
    this.x += this.drift * dt;
    this.up = smooth(0, 17, this.age) * (1 - smooth(this.len - 15, this.len, this.age));
    this.rippleIn -= dt;
    if (this.rippleIn <= 0) {
      this.rippleIn = rand(1.6, 3.6);
      this.F.atmo.ripple(this.x + rand(-0.8, 0.8) * this.w, this.y + rand(1, 4), 2.6, 0.8);
    }
    if (!this.called && this.age > this.len * 0.45) { this.called = true; this.F.sound('rumble', this.x, {}); }
  }
  get dead() { return this.age >= this.len; }
  draw(ctx, e) {
    const w = this.w, u = e.u, x = this.x, y = this.y;
    const h = w * 0.43 * this.up * (1 + Math.sin(e.t * 0.7) * 0.025);
    if (h < 0.6) return;
    const hump = (dirY, k) => {
      ctx.beginPath();
      ctx.moveTo(x - w, y);
      ctx.bezierCurveTo(x - w * 0.72, y - h * 0.5 * dirY * k, x - w * 0.4, y - h * 1.18 * dirY * k, x + w * 0.04, y - h * dirY * k);
      ctx.bezierCurveTo(x + w * 0.38, y - h * 0.86 * dirY * k, x + w * 0.48, y - h * 0.26 * dirY * k, x + w * 0.63, y - h * 0.42 * dirY * k);
      ctx.bezierCurveTo(x + w * 0.82, y - h * 0.55 * dirY * k, x + w * 0.97, y - h * 0.22 * dirY * k, x + w * 1.03, y);
      ctx.closePath();
    };
    ctx.fillStyle = 'rgba(2,13,13,0.5)'; hump(-1, 0.7); ctx.fill();
    ctx.fillStyle = '#071b1c'; hump(1, 1); ctx.fill();
    ctx.strokeStyle = 'rgba(118,176,166,0.36)';
    ctx.lineWidth = 0.8 * u;
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 11; i++) {
      const t = i / 10;
      const px = x - w * 0.64 + t * w * 0.95;
      const py = y - h * (0.72 + Math.sin(t * Math.PI) * 0.22 - t * 0.12);
      ctx.moveTo(px, py + 3 * u);
      ctx.quadraticCurveTo(px - 2 * u, py - 6 * u * this.up, px - 7 * u * this.up, py - (6 + Math.sin(i * 2.2) * 4) * u * this.up);
    }
    ctx.stroke();
    const open = smooth(this.len * 0.4, this.len * 0.45, this.age) * (1 - smooth(this.len * 0.64, this.len * 0.67, this.age));
    const blink = Math.abs(this.age - this.len * 0.55) < 0.3 ? 0.1 : 1;
    if (open > 0.02) {
      for (const [ex, ey, r] of [[0.7, 0.28, 1], [0.86, 0.23, 0.72]]) {
        glow(ctx, [176, 240, 190], x + w * ex, y - h * ey, 8 * u * r, 0.8 * open * e.glow);
        ctx.fillStyle = rgba([214, 255, 214], open * (0.4 + 0.5 * e.glow));
        ctx.beginPath(); ctx.ellipse(x + w * ex, y - h * ey, 2.4 * u * r, 1.1 * u * r * open * blink, 0.1, 0, TAU); ctx.fill();
      }
    }
  }
}

const RARE = { veilleur: Watcher, raie: SkyRay, dormeur: Sleeper };

// Ce qu'on retient d'un animal : longueurs rapportées à la largeur, la hauteur ou l'échelle.
const SCALE = { x: 'w', drift: 'u', edge: 'w', y: 'h', base: 'h', s: 'u', r: 'u', speed: 'u', h: 'u', w: 'u', span: 'u' };
const KEEP = new Set(['kind', 'name', 'dir', 'age', 'life', 'moveIn', 'fade', 'near', 'leaving', 'p', 'rate', 'seed', 'grand', 'size', 'timer',
  'alert', 'pauseIn', 'neck', 'graze', 'left', 'pause', 'walk', 'head', 'done', 'moanIn', 'songIn', 'len', 'called', 'up', 'rippleIn']);

// ───────────── Orchestration ─────────────
export class Fauna {
  constructor(sim) {
    this.sim = sim;
    this.sound = () => {};
    this.seen = {};
    this.rareIn = waitTime(220, 330);
    this.lastRare = null;
    this.genes = { size: 1, tempo: 1, crest: 0, legs: 4, segments: 7, tendrils: 7, stretch: 1 };
    this.mix = { swarm: 1, jelly: 1, frog: 1, shoal: 1 };
    this.clear();
    sim.on('thunder', () => this.alarm(0.8));
    sim.on('gust', (g) => g.strength > 0.3 && this.alarm(0.45));
  }

  clear() {
    this.swarms = []; this.jellies = []; this.frogs = []; this.shoals = [];
    this.strider = null; this.grazer = null; this.rare = null;
    this.wait = { swarm: 5, jelly: waitTime(25, 70), frog: waitTime(6, 25), shoal: waitTime(8, 30), strider: waitTime(45, 120), grazer: waitTime(30, 100) };
  }

  setWorld(G, flora, atmo, desc = this.desc) {
    this.G = G; this.flora = flora; this.atmo = atmo;
    this.desc = desc;
    this.genes = desc.genes; this.mix = desc.fauna;
    this.clear();
    // le monde était déjà habité avant que l'on regarde
    const s = this.spawnSwarm('lumes');
    if (s) { s.fade = 1; s.age = 20; s.x = s.anchor?.ax ?? G.W * 0.2; for (const m of s.m) m.x = s.x + rand(-25, 25); }
  }

  mark(name) { this.seen[name] = (this.seen[name] || 0) + 1; }

  alarm(p) {
    for (const f of this.frogs) if (chance(p)) f.startle();
    if (this.strider && chance(p)) this.strider.startle();
    if (this.grazer && chance(p)) this.grazer.startle();
  }

  pickAttractor() {
    const list = this.flora.attractors();
    return list.length ? pick(list) : null;
  }

  perches() {
    const out = this.G.rocks.map((r, i) => ({ id: 'r' + i, x: r.x + r.r * 0.1, y: r.y - r.r * 0.46, shelter: r.shelter }));
    this.flora.pads.forEach((p, i) => {
      if (p.r > 13 && !p.bud && p.y < this.G.groundY(p.x) - 14) out.push({ id: 'p' + i, x: p.x, y: p.y - 1, pad: p, shelter: false });
    });
    return out;
  }

  freePerch(who, range, shelter = false) {
    const taken = new Set(this.frogs.filter((f) => f !== who && f.perch).map((f) => f.perch.id));
    if (who?.perch) taken.add(who.perch.id);
    const list = this.perches().filter((p) => !taken.has(p.id) && p.x > 8 && p.x < this.G.W - 8 &&
      (!shelter || p.shelter) && (!who || Math.hypot(p.x - who.x, p.y - who.y) < range));
    return list.length ? pick(list) : null;
  }

  spawnSwarm(kind) {
    const k = kind || weighted([['lumes', 6], ['braisilles', 1 + this.sim.after * 3], ['poussins', 0.5 + this.sim.after * 2.5]]);
    const s = new Swarm(this, k);
    this.swarms.push(s);
    this.mark(k);
    return s;
  }

  spawn(name) {
    if (name === 'jelly') { this.jellies.push(new Jelly(this)); this.mark('voiliers'); }
    else if (name === 'frog') {
      const grand = chance(0.07);
      const f = new Mirelle(this, grand);
      if (!f.dead) { this.frogs.push(f); this.mark(grand ? 'grande mirelle' : 'mirelles'); }
    } else if (name === 'shoal') { this.shoals.push(new Shoal(this)); this.mark('lueurs'); }
    else if (name === 'strider') { this.strider = new Strider(this); this.mark('arpenteur'); }
    else if (name === 'grazer') { this.grazer = new Grazer(this); this.mark('brouteur'); }
    else if (RARE[name]) { this.rare = new RARE[name](this); this.rare.name = name; this.lastRare = name; this.mark(name); }
    else if (SWARM_KINDS[name]) this.spawnSwarm(name);
  }

  populate(e, dt, calm) {
    const S = this.sim;
    const w = this.wait;
    for (const k in w) w[k] -= dt / calm;
    const windy = Math.abs(S.windX) > 0.5;
    if (w.swarm <= 0) {
      const target = windy || S.rain > 0.4 ? 0 : Math.round((0.6 + S.after * 2.6 + S.bio * 1.2) * this.mix.swarm);
      if (this.swarms.length < Math.min(4, target)) this.spawnSwarm();
      w.swarm = waitTime(7, 30 - S.after * 18);
    }
    if (w.jelly <= 0) {
      const room = Math.max(1, Math.round(3 * this.mix.jelly));
      if (this.jellies.length < room && !windy && S.rain < 0.25) {
        this.spawn('jelly');
        if (chance(0.3) && this.jellies.length < room) this.spawn('jelly');
      }
      w.jelly = waitTime(45, 120 - S.fog * 50) / this.mix.jelly;
    }
    if (w.frog <= 0) {
      const target = Math.round((0.4 + S.after * 2.8 + (S.rain > 0.05 && S.rain < 0.7 ? 1.6 : 0) + S.humidity * 0.7) * this.mix.frog);
      if (this.frogs.length < Math.min(4, target)) this.spawn('frog');
      w.frog = waitTime(6, 55 - S.after * 40);
    }
    if (w.shoal <= 0) {
      if (this.shoals.length < Math.round((1 + S.rain * 2) * this.mix.shoal)) this.spawn('shoal');
      w.shoal = waitTime(15, 75 - S.rain * 55);
    }
    if (w.strider <= 0 && !this.strider) {
      if (S.rain < 0.55 && S.storm < 0.4) this.spawn('strider');
      w.strider = waitTime(90, 230);
    }
    if (w.grazer <= 0 && !this.grazer) {
      if (S.rain < 0.6 && !windy) this.spawn('grazer');
      w.grazer = waitTime(70, 210 - S.damp * 80);
    }
  }

  update(e, dt, realDt) {
    if (!this.G) return;
    const quiet = this.sim.rareRate; // < 1 en mode discret
    this.populate(e, dt, 1);
    if (!this.rare) {
      this.rareIn -= realDt * quiet;
      if (this.rareIn <= 0) {
        const S = this.sim;
        const options = [['veilleur', 1 + S.fog * 2], ['raie', 1 + (1 - S.cloud) * 1.6], ['dormeur', 0.7 + S.after + S.rain]]
          .filter(([n]) => n !== this.lastRare);
        this.spawn(weighted(options));
        this.rareIn = waitTime(540, 900);
      }
    }
    for (const list of [this.swarms, this.jellies, this.frogs, this.shoals]) {
      for (const c of list) c.update(e, dt);
      for (let i = list.length - 1; i >= 0; i--) if (list[i].dead) list.splice(i, 1);
    }
    for (const key of ['strider', 'grazer', 'rare']) {
      const c = this[key];
      if (!c) continue;
      c.update(e, dt);
      if (c.dead) this[key] = null;
    }
    // bourdonnement proportionnel aux insectes réellement présents
    this.insects = this.swarms.reduce((n, s) => n + s.m.length * s.fade, 0);
  }

  drawSky(ctx, e) { if (this.rare instanceof SkyRay) this.rare.draw(ctx, e); }
  drawHorizon(ctx, e) { if (this.rare instanceof Watcher) this.rare.draw(ctx, e); }
  drawDeep(ctx, e) {
    for (const s of this.shoals) s.draw(ctx, e);
    if (this.rare instanceof Sleeper) this.rare.draw(ctx, e);
  }
  drawBehindTrees(ctx, e) { this.strider?.draw(ctx, e); }
  surfaceActors() { return this.frogs; }
  drawAir(ctx, e, near) {
    for (const s of this.swarms) if (s.near === near) s.draw(ctx, e);
    for (const j of this.jellies) if (j.near === near) j.draw(ctx, e);
  }
  drawBank(ctx, e) { this.grazer?.draw(ctx, e); }

  // Photographie des animaux présents, indépendante de la taille de l'écran.
  snapshot() {
    if (!this.G) return null;
    const { W, H, u } = this.G;
    const pack = (c, extra = {}) => {
      const out = { ...extra };
      for (const [k, v] of Object.entries(c)) {
        if (k in SCALE && Number.isFinite(v)) out[k] = v / (SCALE[k] === 'w' ? W : SCALE[k] === 'h' ? H : u);
        else if (KEEP.has(k) && (Number.isFinite(v) || typeof v === 'boolean' || typeof v === 'string')) out[k] = v;
      }
      return out;
    };
    return {
      wait: { ...this.wait },
      swarms: this.swarms.map((s) => pack(s, { members: s.m.length })),
      jellies: this.jellies.map((j) => pack(j)),
      frogs: this.frogs.filter((c) => !c.dead && c.state !== 'dive' && c.perch).map((c) => pack(c, { perchId: c.perch.id })),
      shoals: this.shoals.map((s) => pack(s)),
      strider: this.strider ? pack(this.strider) : null,
      grazer: this.grazer ? pack(this.grazer, { goalsAt: this.grazer.goals.map((x) => x / W) }) : null,
      rare: this.rare ? pack(this.rare) : null,
    };
  }

  // Après une courte absence, chacun a poursuivi sa route ; après une longue,
  // les voyageurs sont partis et seules quelques mirelles sont restées, ailleurs.
  restore(snap, away = 0) {
    if (!snap || !this.G) return;
    const { W, H, u } = this.G;
    const unpack = (c, d) => {
      for (const [k, v] of Object.entries(d)) {
        if (k in SCALE) c[k] = v * (SCALE[k] === 'w' ? W : SCALE[k] === 'h' ? H : u);
        else if (KEEP.has(k)) c[k] = v;
      }
      return c;
    };
    const long = away > 600;
    this.clear();
    if (!long) {
      for (const k in this.wait) if (Number.isFinite(snap.wait?.[k])) this.wait[k] = Math.max(1, snap.wait[k] - away);
    }
    // les mirelles tiennent à leurs perchoirs
    const frogs = (snap.frogs || []).slice(0, long ? (away < 4 * 3600 ? 2 : 1) : 6);
    for (const d of frogs) {
      const frog = new Mirelle(this, !!d.grand);
      if (frog.dead) continue;
      const perch = (!long && away < 45 && this.perches().find((p) => p.id === d.perchId)) || frog.perch;
      unpack(frog, d);
      Object.assign(frog, { perch, x: perch.x, y: perch.y, state: 'sit', k: 1, lift: 0, stretch: 0, alpha: 1, calls: 0 });
      frog.age = long ? 0 : frog.age + away;
      this.frogs.push(frog);
    }
    this.atmo.ripples = [];
    if (long) {
      if (this.sim.fauna > 0.3) this.spawn('shoal');
      return;
    }
    const drift = (c, speed) => { c.x += (c.dir || 0) * speed * away; c.age += away; return c; };
    for (const d of snap.swarms || []) {
      if (!SWARM_KINDS[d.kind]) continue;
      const s = unpack(new Swarm(this, d.kind), d);
      s.age += away;
      s.moveIn -= away;
      s.m = s.m.slice(0, d.members || s.m.length);
      for (const m of s.m) { m.x = s.x + rand(-28, 28) * u; m.y = s.y + rand(-22, 22) * u; }
      if (s.age < s.life + 8) this.swarms.push(s);
    }
    for (const d of snap.jellies || []) this.jellies.push(drift(unpack(new Jelly(this), d), (d.speed || 0) * u));
    for (const d of snap.shoals || []) this.shoals.push(drift(unpack(new Shoal(this), d), (d.speed || 0) * u));
    if (snap.strider) {
      const s = unpack(new Strider(this), snap.strider);
      drift(s, s.alert > away ? 0 : s.speed * 0.9);
      s.alert = Math.max(0, (s.alert || 0) - away);
      for (const leg of s.legs) { leg.foot = s.x + leg.off * s.s * s.dir; leg.k = 1; leg.lift = 0; }
      this.strider = s;
    }
    if (snap.grazer) {
      const g = unpack(new Grazer(this), snap.grazer);
      g.goals = (snap.grazer.goalsAt || []).map((x) => x * W);
      g.edge = g.left ? -45 * u : W + 45 * u;
      g.pause = Math.max(0, g.pause - away);
      g.alert = Math.max(0, g.alert - away);
      const ground = Math.min(this.G.groundY(clamp(g.x, 4, W - 4)), H - 20 * u);
      g.y = ground + 13 * u;
      if (g.goals.length) this.grazer = g;
    }
    const kind = snap.rare && RARE[snap.rare.name];
    if (kind) {
      const r = unpack(new kind(this), snap.rare);
      r.name = snap.rare.name;
      drift(r, r.speed || 0);
      if (!r.dead) this.rare = r;
    }
    for (const key of ['jellies', 'shoals']) this[key] = this[key].filter((c) => !c.dead);
    if (this.strider?.dead) this.strider = null;
  }

  save() { return { seen: this.seen, rareIn: this.rareIn, lastRare: this.lastRare }; }
  load(d) {
    if (!d) return;
    if (d.seen && typeof d.seen === 'object') this.seen = d.seen;
    if (Number.isFinite(d.rareIn)) this.rareIn = Math.max(90, d.rareIn);
    this.lastRare = d.lastRare ?? null;
  }
}
