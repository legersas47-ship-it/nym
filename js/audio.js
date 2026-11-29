// Paysage sonore entièrement synthétisé : aucune boucle enregistrée.
// Quatre couches (fond, environnement, faune, événements rares) pilotées par la simulation.
import { clamp, rand, randInt, pick, chance, noise1, waitTime, smooth } from './util.js';

export class NymAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.7;
    this.ambience = 0.7;
    this.quiet = false;
    this.t = 0;
    this.next = { trill: 6, tick: 11, whistle: 24, chorus: 18, lap: 2, rustle: 1 };
  }

  get ready() { return !!this.ctx && this.ctx.state === 'running'; }

  // À appeler depuis un geste tactile (règle de lecture automatique d'iOS).
  start() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      // joue même quand l'interrupteur silencieux est activé (Safari récent)
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* non pris en charge */ }
      this.ctx = new AC();
      this.build();
    }
    this.resume();
    return true;
  }

  resume() {
    if (this.ctx && this.enabled && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }
  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }

  noiseBuffer(seconds, color) {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const n = Math.floor(seconds * rate), fade = Math.floor(0.5 * rate);
    const buf = ctx.createBuffer(2, n, rate);
    for (let ch = 0; ch < 2; ch++) {
      const raw = new Float32Array(n + fade);
      let b0 = 0, b1 = 0, b2 = 0, last = 0;
      for (let i = 0; i < raw.length; i++) {
        const w = Math.random() * 2 - 1;
        if (color === 'pink') {
          b0 = 0.99765 * b0 + w * 0.099046;
          b1 = 0.963 * b1 + w * 0.2965164;
          b2 = 0.57 * b2 + w * 1.0526913;
          raw[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16;
        } else if (color === 'brown') {
          last = (last + 0.02 * w) / 1.02;
          raw[i] = last * 3.2;
        } else raw[i] = w * 0.5;
      }
      // fondu de raccord pour une boucle sans clic
      const out = buf.getChannelData(ch);
      for (let i = 0; i < n; i++) {
        if (i < fade) {
          const k = i / fade;
          out[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k);
        } else out[i] = raw[i];
      }
    }
    return buf;
  }

  impulse(seconds) {
    const ctx = this.ctx, n = Math.floor(seconds * ctx.sampleRate);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        lp += (Math.random() * 2 - 1 - lp) * 0.35;
        d[i] = lp * Math.pow(1 - i / n, 2.8);
      }
    }
    return buf;
  }

  gain(v, dest) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    if (dest) g.connect(dest);
    return g;
  }
  filter(type, freq, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    return f;
  }
  panner(pan, dest) {
    if (!this.ctx.createStereoPanner) return dest;
    const p = this.ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    p.connect(dest);
    return p;
  }

  // Nappe continue : bruit → filtres → gain. Deux lectures décalées évitent toute répétition audible.
  bed(buffer, filters, dest) {
    const out = this.gain(0, dest);
    let head = out;
    for (let i = filters.length - 1; i >= 0; i--) { filters[i].connect(head); head = filters[i]; }
    for (const rate of [1, 0.917]) {
      const s = this.ctx.createBufferSource();
      s.buffer = buffer; s.loop = true;
      s.playbackRate.value = rate;
      s.connect(head);
      s.start(0, rand(0, buffer.duration - 0.1));
    }
    return { gain: out.gain, filters };
  }

  build() {
    const ctx = this.ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 5;
    comp.attack.value = 0.012; comp.release.value = 0.4;
    comp.connect(ctx.destination);
    this.master = this.gain(0, comp);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(3.8);
    this.reverb.connect(this.gain(0.9, this.master));
    this.send = this.gain(1, this.reverb);

    this.busBed = this.gain(0.7, this.master);
    this.busEnv = this.gain(1, this.master);
    this.busFauna = this.gain(0.8, this.master);
    this.busRare = this.gain(1, this.master);

    this.white = this.noiseBuffer(7.3, 'white');
    this.pink = this.noiseBuffer(11.9, 'pink');
    this.brown = this.noiseBuffer(14.3, 'brown');

    this.floor = this.bed(this.brown, [this.filter('lowpass', 190)], this.busBed);
    this.air = this.bed(this.pink, [this.filter('bandpass', 430, 0.45)], this.busBed);
    this.windL = this.bed(this.pink, [this.filter('bandpass', 320, 0.9), this.filter('lowpass', 1300)], this.busEnv);
    this.howl = this.bed(this.pink, [this.filter('bandpass', 920, 7)], this.busEnv);
    this.rustle = this.bed(this.white, [this.filter('bandpass', 3600, 0.8), this.filter('lowpass', 6200)], this.busEnv);
    this.waterL = this.bed(this.brown, [this.filter('bandpass', 520, 1.4)], this.busEnv);
    this.rainHiss = this.bed(this.white, [this.filter('highpass', 1400), this.filter('lowpass', 6800)], this.busEnv);
    this.rainBody = this.bed(this.pink, [this.filter('bandpass', 640, 0.6)], this.busEnv);

    // bourdon organique : quatre voix désaccordées qui enflent chacune à leur rythme
    this.drone = [55, 82.6, 110.4, 164.2].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 1 ? 'triangle' : 'sine';
      o.frequency.value = f;
      const g = this.gain(0, this.busBed);
      o.connect(g);
      g.connect(this.gain(0.35, this.send));
      o.start();
      return { o, g: g.gain, f, i, level: [0.05, 0.016, 0.014, 0.006][i] };
    });
  }

  to(param, v, tau = 1.2) { param.setTargetAtTime(v, this.ctx.currentTime, tau); }

  applyMix(tau = 0.25) {
    if (!this.ctx) return;
    const v = this.enabled ? Math.pow(this.volume, 1.5) * 1.5 * (this.quiet ? 0.65 : 1) : 0;
    this.to(this.master.gain, v, tau);
    this.to(this.busBed.gain, 0.15 + this.ambience * 0.95, tau);
    this.to(this.busFauna.gain, 0.3 + this.ambience * 0.75, tau);
  }

  update(sim, fauna, dt) {
    if (!this.ready || !this.enabled) return;
    this.t += dt;
    const t = this.t;
    const wind = clamp(Math.abs(sim.windX) * 1.1);
    const rain = sim.rain;

    this.to(this.floor.gain, 0.2 + noise1(t * 0.05) * 0.05 + sim.fog * 0.04);
    this.to(this.air.gain, 0.07 + noise1(t * 0.071 + 5) * 0.035);
    this.to(this.air.filters[0].frequency, 430 + noise1(t * 0.037 + 9) * 170, 2);
    for (const d of this.drone) {
      const swell = Math.pow(clamp(0.5 + noise1(t * (0.045 + d.i * 0.017) + d.i * 11) * 0.7), 1.6);
      this.to(d.g, d.level * swell * (0.5 + sim.bio * 0.6), 2.5);
      this.to(d.o.frequency, d.f * (1 + noise1(t * 0.03 + d.i * 7) * 0.006), 3);
    }

    this.to(this.windL.gain, 0.015 + Math.pow(wind, 1.35) * 0.72, 0.5);
    this.to(this.windL.filters[0].frequency, 230 + wind * 460 + noise1(t * 0.31) * 90, 0.6);
    this.to(this.howl.gain, smooth(0.45, 0.95, wind) * 0.09 * (0.6 + noise1(t * 0.4) * 0.4), 0.8);
    this.to(this.howl.filters[0].frequency, 820 + noise1(t * 0.19 + 2) * 240 + wind * 260, 0.7);

    this.next.rustle -= dt;
    if (this.next.rustle <= 0) {
      this.next.rustle = rand(0.12, 0.7);
      this.to(this.rustle.gain, Math.pow(wind, 1.2) * rand(0.01, 0.14), 0.18);
    }
    this.next.lap -= dt;
    if (this.next.lap <= 0) {
      this.next.lap = rand(0.5, 2.6);
      this.to(this.waterL.gain, rand(0.015, 0.1) * (0.6 + wind + sim.water * 0.3), rand(0.25, 0.7));
      this.to(this.waterL.filters[0].frequency, rand(330, 760), 0.5);
    }

    this.to(this.rainHiss.gain, Math.pow(rain, 1.5) * 0.2, 0.8);
    this.to(this.rainBody.gain, Math.pow(rain, 1.2) * 0.36, 0.8);
    // crépitement : chaque grain est une goutte distincte
    let drops = Math.pow(rain, 1.2) * 34 * dt;
    while (drops > 0 && (drops >= 1 || chance(drops))) {
      drops--;
      if (chance(0.78)) this.grain(rand(1300, 5200), rand(0.012, 0.05), rand(0.012, 0.07), rand(-0.9, 0.9), rand(0, 0.06));
      else this.plic(rand(-0.8, 0.8), rand(0.012, 0.05), rand(0, 0.08));
    }

    // insectes : plus présents après la pluie, muets sous l'averse ou le vent
    const hush = (1 - smooth(0.15, 0.6, rain)) * (1 - smooth(0.35, 0.75, wind));
    const insects = clamp(0.15 + sim.after * 0.75 + (fauna.insects || 0) / 45) * hush;
    for (const k of ['trill', 'tick', 'whistle']) {
      this.next[k] -= dt * (0.25 + insects);
      if (this.next[k] <= 0) {
        this.next[k] = waitTime(...{ trill: [2.5, 7], tick: [3.5, 10], whistle: [10, 24] }[k]);
        if (insects > 0.08) this[k](insects);
      }
    }
    this.next.chorus -= dt * (0.2 + sim.after + sim.humidity * 0.3);
    if (this.next.chorus <= 0) {
      this.next.chorus = waitTime(7, 22);
      if (rain < 0.6) {
        const pan = rand(-0.8, 0.8), f = rand(190, 420);
        for (let i = 0, n = randInt(1, 4); i < n; i++) this.voiceCroak(pan, f * rand(0.97, 1.03), 0.045, i * rand(0.32, 0.5), 0.9);
      }
    }
  }

  // ── briques sonores ────────────────────────────────────────────
  env(g, at, peak, attack, release) {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + release);
  }

  out(pan, bus, wet = 0) {
    const g = this.gain(0);
    const p = this.panner(pan, bus);
    g.connect(p);
    if (wet > 0) g.connect(this.gain(wet, this.send));
    return g;
  }

  tone(type, f0, f1, at, peak, attack, release, dest) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + attack + release);
    this.env(dest, at, peak, attack, release);
    o.connect(dest);
    o.start(at);
    o.stop(at + attack + release + 0.05);
    return o;
  }

  burst(buffer, filt, at, peak, attack, release, dest, rate = 1) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.playbackRate.value = rate;
    this.env(dest, at, peak, attack, release);
    s.connect(filt);
    filt.connect(dest);
    s.start(at, rand(0, buffer.duration - 0.2));
    s.stop(at + attack + release + 0.05);
  }

  grain(freq, dur, peak, pan, delay) {
    const at = this.ctx.currentTime + delay + 0.01;
    this.burst(this.white, this.filter('bandpass', freq, 3), at, peak, 0.002, dur, this.out(pan, this.busEnv, 0.15));
  }

  // goutte dans l'eau : une bulle dont la hauteur monte
  plic(pan, peak = 0.06, delay = 0) {
    const at = this.ctx.currentTime + delay + 0.01;
    const f = rand(520, 1350);
    this.tone('sine', f, f * rand(1.6, 2.3), at, peak, 0.004, rand(0.05, 0.11), this.out(pan, this.busEnv, 0.45));
  }

  trill(level) {
    const at = this.ctx.currentTime + 0.05;
    const f = pick([3150, 3870, 4620, 5230]) * rand(0.97, 1.03);
    const dest = this.out(rand(-0.9, 0.9), this.busFauna, 0.4);
    const n = randInt(7, 22), step = rand(0.034, 0.062), peak = rand(0.006, 0.019) * (0.5 + level);
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, at);
    o.frequency.linearRampToValueAtTime(f * rand(0.95, 1.04), at + n * step);
    dest.gain.setValueAtTime(0, at);
    for (let i = 0; i < n; i++) {
      const s = at + i * step, a = peak * Math.sin(Math.PI * (i + 0.6) / (n + 0.2));
      dest.gain.setValueAtTime(0, s);
      dest.gain.linearRampToValueAtTime(a, s + step * 0.3);
      dest.gain.linearRampToValueAtTime(0, s + step * 0.78);
    }
    o.connect(dest);
    o.start(at); o.stop(at + n * step + 0.1);
  }

  tick(level) {
    const pan = rand(-0.9, 0.9), f = rand(1900, 2900);
    let at = this.ctx.currentTime + 0.05;
    for (let i = 0, n = randInt(2, 6); i < n; i++) {
      this.tone('triangle', f, f * 0.72, at, rand(0.008, 0.022) * (0.5 + level), 0.003, 0.035, this.out(pan, this.busFauna, 0.5));
      at += rand(0.09, 0.24);
    }
  }

  whistle2(pan, f, peak, at) {
    this.tone('sine', f, f * rand(1.18, 1.34), at, peak, 0.09, 0.28, this.out(pan, this.busFauna, 0.9));
    this.tone('sine', f * 1.5, f * 1.22, at + 0.34, peak * 0.7, 0.07, 0.42, this.out(pan, this.busFauna, 0.9));
  }

  voiceCroak(pan, f, peak, delay, dist = 0.4) {
    const ctx = this.ctx;
    const at = ctx.currentTime + delay + 0.02;
    const len = rand(0.16, 0.3);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 0.5, at);
    o.frequency.linearRampToValueAtTime(f * 0.58, at + len * 0.4);
    o.frequency.linearRampToValueAtTime(f * 0.44, at + len);
    const formant = this.filter('bandpass', f * 2.6, 5);
    formant.frequency.setValueAtTime(f * 2, at);
    formant.frequency.exponentialRampToValueAtTime(f * 3.4, at + len);
    const am = this.gain(0.55);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rand(26, 44);
    const depth = this.gain(0.45);
    lfo.connect(depth); depth.connect(am.gain);
    const dest = this.out(pan, this.busFauna, 0.2 + dist * 0.9);
    this.env(dest, at, peak * 2.1, 0.025, len);
    o.connect(formant); formant.connect(am); am.connect(dest);
    o.start(at); lfo.start(at);
    o.stop(at + len + 0.1); lfo.stop(at + len + 0.1);
  }

  moanVoice(pan, f, peak, dur, delay = 0) {
    const at = this.ctx.currentTime + delay + 0.05;
    for (const [mult, level, type] of [[1, 1, 'sine'], [1.504, 0.42, 'sine'], [2.01, 0.2, 'triangle']]) {
      const o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f * mult, at);
      o.frequency.linearRampToValueAtTime(f * mult * 1.16, at + dur * 0.35);
      o.frequency.linearRampToValueAtTime(f * mult * 0.82, at + dur);
      const vib = this.ctx.createOscillator();
      vib.frequency.value = rand(3.2, 5.5);
      const vg = this.gain(f * mult * 0.012);
      vib.connect(vg); vg.connect(o.frequency);
      const dest = this.out(pan, this.busRare, 1.3);
      this.env(dest, at, peak * level, dur * 0.38, dur * 0.62);
      o.connect(dest);
      o.start(at); vib.start(at);
      o.stop(at + dur + 0.1); vib.stop(at + dur + 0.1);
    }
  }

  // ── événements venus de l'écosystème ───────────────────────────
  // x : position à l'écran de 0 à 1.
  play(type, x = 0.5, o = {}) {
    if (!this.ready || !this.enabled) return;
    const pan = (x - 0.5) * 1.5;
    const now = this.ctx.currentTime;
    if (type === 'drip') this.plic(pan, o.wet ? rand(0.035, 0.085) : 0.014);
    else if (type === 'croak') this.voiceCroak(pan, (o.low ? 150 : 340) * rand(0.9, 1.15), 0.05 + (o.depth || 0) * 0.07, 0);
    else if (type === 'plop') {
      const f = o.big ? 150 : 250;
      this.tone('sine', f, f * 2.4, now + 0.01, 0.16, 0.008, 0.13, this.out(pan, this.busEnv, 0.5));
      this.burst(this.white, this.filter('bandpass', 1700, 1.1), now + 0.01, 0.07, 0.006, 0.19, this.out(pan, this.busEnv, 0.4));
      this.plic(pan, 0.04, 0.2);
      this.plic(pan, 0.025, 0.31);
    } else if (type === 'gust') {
      const f = this.filter('bandpass', 280, 1.1);
      f.frequency.setValueAtTime(260, now);
      f.frequency.linearRampToValueAtTime(420 + o.strength * 700, now + o.len * 0.5);
      f.frequency.linearRampToValueAtTime(240, now + o.len);
      this.burst(this.pink, f, now + 0.05, 0.12 + o.strength * 0.55, o.len * 0.48, o.len * 0.6, this.out(pan, this.busRare, 0.2));
    } else if (type === 'thunder') {
      const near = o.near, p = rand(-0.6, 0.6), dur = 5 + near * 3 + rand(0, 2);
      const low = this.filter('lowpass', 110 + near * 260);
      low.frequency.exponentialRampToValueAtTime(60, now + dur);
      this.burst(this.brown, low, now + 0.05, 0.35 + near * 0.65, 0.5 - near * 0.38, dur, this.out(p, this.busRare, 0.8));
      for (let i = 0, n = randInt(2, 5); i < n; i++) {
        this.burst(this.brown, this.filter('lowpass', 90 + near * 160), now + rand(0.4, dur * 0.6), rand(0.1, 0.45) * (0.5 + near), rand(0.1, 0.35), rand(0.8, 2.4), this.out(p + rand(-0.3, 0.3), this.busRare, 0.6), rand(0.7, 1.1));
      }
    } else if (type === 'distantcall') {
      if (chance(0.55)) this.whistle2(rand(-0.9, 0.9), rand(480, 980), 0.028, now + 0.1);
      else this.moanVoice(rand(-0.8, 0.8), rand(230, 390), 0.022, rand(1.6, 2.8));
    } else if (type === 'resonance') {
      // partiels inharmoniques, comme un grand cristal touché au loin
      const base = pick([146.8, 174.6, 196, 220]);
      [1, 2.76, 4.07, 5.43].forEach((m, i) => {
        this.tone('sine', base * m, base * m * 0.996, now + i * rand(0.35, 0.8), 0.032 / (i + 1), 1.8, rand(5, 8), this.out(rand(-0.7, 0.7), this.busRare, 1.4));
      });
    } else if (type === 'moan') {
      this.moanVoice(pan, rand(62, 84), 0.1, rand(4, 6));
      if (chance(0.5)) this.moanVoice(pan, rand(78, 96), 0.06, 3.2, 4.6);
    } else if (type === 'song') {
      this.moanVoice(pan, rand(290, 360), 0.032, 3.4);
      this.moanVoice(pan, rand(410, 470), 0.022, 2.6, 2.1);
    } else if (type === 'rumble') {
      this.moanVoice(pan, 43, 0.18, 6.5);
      this.burst(this.brown, this.filter('lowpass', 130), now + 0.3, 0.22, 2.2, 4, this.out(pan, this.busRare, 0.7));
    }
  }

  whistle(level) {
    this.whistle2(rand(-0.9, 0.9), rand(1150, 1900), 0.008 + level * 0.008, this.ctx.currentTime + 0.05);
  }
}
