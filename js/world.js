// Compose les plans dans l'ordre de profondeur et applique l'étalonnage (nuit, luminosité).
import { clamp, lerp, approach, rand, glow, clearGlow } from './util.js';
import { instrument, setTheme } from './theme.js';
import { Sky } from './sky.js';
import { describeWorld } from './journey.js';
import { createGeometry, buildScene } from './scene.js';
import { Flora } from './flora.js';
import { Atmosphere } from './atmosphere.js';
import { Fauna } from './fauna.js';

export class World {
  constructor(canvas, sim) {
    this.canvas = canvas;
    this.ctx = instrument(canvas.getContext('2d', { alpha: false }));
    this.desc = describeWorld(0, 0);
    this.arrivedAt = Date.now();
    this.growth = 0;
    setTheme(this.desc.palette);
    this.sim = sim;
    this.t = rand(100, 900);
    this.nightK = 0;
    this.quietK = 0;
    this.view = { night: false, brightness: 1, discreet: false, eco: false, reduced: false };
    this.fauna = new Fauna(sim);
    this.onDrip = () => {};
    this.flora = null;
    this.vignette = null;
    this.maxDpr = 2; // abaissé automatiquement si l'appareil peine

    sim.on('lightning', (ev) => this.atmo?.lightning(ev));
    sim.on('sporeburst', () => this.sporeBurst());
    sim.on('resonance', () => this.atmo?.startResonance());
  }

  // Ce qu'il faut retenir pour rouvrir exactement la même scène.
  memory() {
    return this.flora ? { creatures: this.fauna.snapshot(), t: this.t, scroll: this.atmo.scroll } : null;
  }

  // Change de planète. La scène est reconstruite au prochain resize().
  setDestination(desc, arrivedAt, growth = 0) {
    this.desc = desc;
    this.arrivedAt = arrivedAt;
    this.growth = growth;
    this.savedPlants = null;
    this.resume = null;
    this.flora = null;
    setTheme(desc.palette);
    clearGlow();
    this.sim.bias = desc.weather;
  }

  composeReflection(glowMul) {
    const { refl, sky, far, mid } = this.layers;
    const g = refl.getContext('2d');
    const k = refl.width / this.W;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(sky, 0, 0, refl.width, refl.height);
    g.setTransform(k, 0, 0, k, 0, 0);
    this.sky.drawBodies(g, glowMul);
    g.drawImage(far, 0, 0, this.W, this.H);
    this.sky.drawIsles(g, this.t, 0, 0);
    g.drawImage(mid, 0, 0, this.W, this.H);
  }

  // Lumière du matin, calée sur l'heure réelle.
  dawn() {
    const now = new Date();
    const h = now.getHours() + now.getMinutes() / 60;
    return Math.max(0, 1 - Math.abs(h - 7.5) / 2.7);
  }

  resize(W, H, force = false) {
    const dpr = Math.min(window.devicePixelRatio || 1, this.view.eco ? 1.25 : this.maxDpr);
    if (!force && this.flora && W === this.W && H === this.H && dpr === this.dpr) return;
    const saved = this.flora?.save();
    // une rotation d'écran ne doit pas faire disparaître les animaux
    const living = this.flora ? { creatures: this.fauna.snapshot(), away: 0, t: this.t, scroll: this.atmo.scroll } : this.resume;
    this.W = W; this.H = H; this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
    this.G = createGeometry(W, H, this.desc);
    // iOS limite la mémoire des canvas : on libère les anciens plans avant d'en peindre d'autres.
    for (const c of Object.values(this.layers || {})) c.width = c.height = 0;
    this.layers = buildScene(this.G, dpr, this.desc);
    this.sky = new Sky(this.G, this.desc, this.arrivedAt, dpr);
    this.reflIn = 0;
    this.flora = new Flora(this.G, this.desc);
    this.flora.setGrowth(this.growth);
    this.flora.load(saved || this.savedPlants);
    this.atmo = new Atmosphere(this.G, this.view.eco ? 0.55 : 1);
    this.fauna.setWorld(this.G, this.flora, this.atmo, this.desc);
    if (living) {
      if (Number.isFinite(living.t)) this.t = living.t + (living.away || 0);
      if (Array.isArray(living.scroll) && living.scroll.every(Number.isFinite)) this.atmo.scroll = [...living.scroll];
      this.fauna.restore(living.creatures, living.away);
    }
    this.resume = null;
    this.atmo.prime(this.sim);
    const v = this.ctx.createRadialGradient(W / 2, H * 0.47, Math.min(W, H) * 0.35, W / 2, H * 0.52, Math.hypot(W, H) * 0.62);
    v.addColorStop(0, 'rgba(0,4,6,0)');
    v.addColorStop(1, 'rgba(0,3,5,0.5)');
    this.vignette = v;
  }

  sporeBurst() {
    if (!this.flora) return;
    const src = this.flora.attractors();
    if (!src.length) return;
    const p = src[(Math.random() * src.length) | 0];
    this.atmo.emitSpores(p.ax, p.ay, 18 + ((Math.random() * 22) | 0));
  }

  render(dt) {
    const { ctx, sim, G, layers, flora, atmo, fauna } = this;
    const { W, H, hz } = G;
    const view = this.view;
    this.nightK = approach(this.nightK, view.night ? 1 : 0, 0.9, dt);
    this.quietK = approach(this.quietK, view.discreet ? 1 : 0, 1.4, dt);
    // en mode discret ou en réduction des animations, le temps visuel ralentit
    const pace = lerp(1, 0.45, this.quietK) * (view.reduced ? 0.6 : 1);
    const vdt = dt * pace;
    this.t += vdt;
    const t = this.t;
    const glowMul = lerp(1, 0.46, this.nightK) * lerp(1, 0.62, this.quietK);

    atmo.tips.length = 0;
    const bloom = sim.bloom;
    const env = {
      t, dt: vdt, G, u: G.u,
      windX: sim.windX * (view.reduced ? 0.5 : 1),
      rain: sim.rain, damp: sim.damp, bio: sim.bio, glow: glowMul,
      sink: (sim.water - 0.25) * 9 * G.u,
      rise: (sim.water - 0.25) * 7 * G.u,
      bloomAt(x, y) {
        if (!bloom) return 0;
        const d = Math.hypot(x / W - bloom.x, (y / H - bloom.y) * 1.4) / bloom.r;
        return d >= 1 ? 0 : (1 - d * d) * Math.sin(Math.PI * clamp(bloom.age / bloom.len));
      },
      tip(x, y, floor) { atmo.tips.push({ x, y, floor }); },
      spores: (x, y, n) => atmo.emitSpores(x, y, n),
    };

    fauna.update(env, vdt, dt);
    atmo.update(vdt);
    if (Math.abs(this.growth - flora.growth) > 0.004) flora.setGrowth(this.growth);
    const skyDome = this.sky;
    skyDome.locate();
    // le reflet sur l'eau suit la géante, plus vif quand elle est haute
    atmo.moon.x = clamp(skyDome.pos.x, -60, W + 60);
    atmo.moon.k = clamp((1 - skyDome.pos.y / hz) * 1.7, 0.15, 1.15) * clamp(skyDome.R / (43 * G.u), 0.7, 1.3);
    this.reflIn -= dt;
    if (this.reflIn <= 0) {
      this.reflIn = view.eco ? 3 : 1;
      this.composeReflection(glowMul);
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    // ciel
    ctx.drawImage(layers.sky, 0, 0, W, H);
    atmo.drawSkyFx(ctx, sim, t);
    const clear = 1 - sim.cloud * 0.85;
    skyDome.drawAurora(ctx, t, clear * glowMul);
    skyDome.drawBodies(ctx, glowMul, 1 - sim.cloud * 0.6);
    skyDome.drawMeteor(ctx, vdt, clear * glowMul);
    const dawn = this.dawn();
    if (dawn > 0.01) {
      ctx.__raw = true;
      glow(ctx, [190, 132, 96], W * 0.4, hz, W * 1.1, dawn * 0.2 * (1 - sim.cloud * 0.5), hz * 0.34);
      ctx.__raw = false;
    }
    atmo.drawClouds(ctx, sim, vdt);
    atmo.drawLightningSky(ctx, sim);
    fauna.drawSky(ctx, env);

    // lointains
    ctx.drawImage(layers.far, 0, 0, W, H);
    skyDome.drawIsles(ctx, t, vdt, sim.windX);
    fauna.drawHorizon(ctx, env);
    atmo.drawHorizonMist(ctx, sim, vdt);

    // eau
    atmo.drawWater(ctx, sim, t, layers.refl, glowMul);
    fauna.drawDeep(ctx, env);
    fauna.drawBehindTrees(ctx, env);

    // plan moyen
    ctx.drawImage(layers.mid, 0, 0, W, H);
    for (const m of flora.midGlow) {
      m.draw(ctx, env);
      atmo.reflect(ctx, [96, 214, 190], m.x, m.y + (m.y - m.ay) + 6 * G.u, 17 * G.u * m.s, m.lum * 0.5);
    }
    atmo.drawRipples(ctx, vdt);

    // végétation aquatique et créatures de surface, triées par profondeur
    const items = [];
    for (const p of flora.pads) items.push([p.y, p]);
    for (const r of flora.reeds) items.push([r.y, r]);
    for (const a of fauna.surfaceActors()) items.push([a.y + 0.5, a]);
    items.sort((a, b) => a[0] - b[0]);
    for (const [, it] of items) it.draw(ctx, env);

    atmo.drawLowMist(ctx, sim, vdt);
    const slant = atmo.updateRain(ctx, sim, vdt);
    atmo.drawRain(ctx, [0], slant);
    fauna.drawAir(ctx, env, false);

    // premier plan
    ctx.drawImage(layers.fore, 0, env.sink, W, H);
    atmo.drawPuddles(ctx, sim, env.sink, t, vdt);
    atmo.drawShore(ctx, sim, env.sink, t);
    const half = flora.fore.length - 2; // les deux grandes fougères proches masquent le Brouteur
    for (let i = 0; i < half; i++) flora.fore[i].draw(ctx, env);
    for (const p of flora.sprouted) p.draw(ctx, env);
    fauna.drawBank(ctx, env);
    flora.grass.draw(ctx, env);
    for (let i = half; i < flora.fore.length; i++) flora.fore[i].draw(ctx, env);
    atmo.drawRain(ctx, [1], slant);
    for (const l of flora.lianas) l.draw(ctx, env);

    atmo.updateDrips(ctx, sim, vdt, this.onDrip);
    atmo.drawSplashes(ctx, vdt);
    atmo.drawSpores(ctx, sim, t, vdt, glowMul);
    fauna.drawAir(ctx, env, true);
    atmo.drawRain(ctx, [2], slant);

    ctx.__raw = true; // l'étalonnage n'est jamais teinté
    this.grade(sim);
    ctx.__raw = false;
  }

  grade(sim) {
    const { ctx, W, H } = this;
    ctx.fillStyle = this.vignette;
    ctx.fillRect(0, 0, W, H);
    if (sim.flash > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(92,128,138,${sim.flash * 0.16})`;
      ctx.fillRect(0, 0, W, H);
    }
    const fill = (op, r, g, b) => {
      ctx.globalCompositeOperation = op;
      ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      ctx.fillRect(0, 0, W, H);
    };
    const n = this.nightK;
    if (n > 0.005) {
      // 1. écrêtage des hautes lumières  2. dominante chaude, moins de bleu  3. noirs adoucis
      fill('darken', lerp(255, 126, n), lerp(255, 140, n), lerp(255, 124, n));
      fill('multiply', lerp(255, 192, n), lerp(255, 176, n), lerp(255, 150, n));
      fill('lighten', 2 * n, 4 * n, 4 * n);
    }
    const dim = this.view.brightness * lerp(1, 0.72, this.quietK);
    if (dim < 0.995) {
      const v = 255 * Math.pow(dim, 1.08);
      fill('multiply', v, v, v);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
