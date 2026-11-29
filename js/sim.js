// Moteur de l'écosystème : climat, variables couplées, événements.
// Aucune dépendance au rendu : il peut aussi « rattraper » le temps écoulé hors écran.
import { clamp, approach, rand, chance, noise1, waitTime, weighted, smooth } from './util.js';

export const STATES = {
  calm:    { label: 'calme',          rain: 0,    wind: 0.05, cloud: 0.18, fog: 0.26, storm: 0, dur: [150, 420] },
  breeze:  { label: 'brise légère',   rain: 0,    wind: 0.25, cloud: 0.34, fog: 0.2,  storm: 0, dur: [90, 250] },
  wind:    { label: 'vent soutenu',   rain: 0,    wind: 0.68, cloud: 0.6,  fog: 0.1,  storm: 0, dur: [60, 170] },
  mist:    { label: 'brume dense',    rain: 0,    wind: 0.04, cloud: 0.3,  fog: 0.95, storm: 0, dur: [140, 340] },
  drizzle: { label: 'pluie fine',     rain: 0.3,  wind: 0.2,  cloud: 0.66, fog: 0.42, storm: 0, dur: [90, 250] },
  rain:    { label: 'pluie forte',    rain: 0.9,  wind: 0.42, cloud: 0.9,  fog: 0.48, storm: 0, dur: [75, 220] },
  storm:   { label: 'orage lointain', rain: 0.5,  wind: 0.55, cloud: 0.96, fog: 0.32, storm: 1, dur: [90, 210] },
};

// La pluie devient d'autant plus probable que l'air est chargé d'humidité.
function nextState(s, h, wet, bias) {
  const T = {
    calm:    [['breeze', 4], ['mist', 1.2 + h * 2 + wet * 2], ['drizzle', 0.4 + h * 2.2]],
    breeze:  [['calm', 3.5], ['wind', 1.6], ['drizzle', 0.7 + h * 2], ['mist', 0.5]],
    wind:    [['breeze', 4], ['drizzle', 0.8 + h * 1.6], ['storm', 0.25 + h * 0.8], ['calm', 0.5]],
    mist:    [['calm', 3], ['breeze', 1.5], ['drizzle', 0.5 + h]],
    drizzle: [['rain', 1.8 + h], ['calm', 1.6], ['mist', 1.6], ['breeze', 0.9]],
    rain:    [['drizzle', 5], ['storm', 0.9]],
    storm:   [['rain', 2.4], ['drizzle', 2.2]],
  };
  return weighted(T[s].map(([k, w]) => [k, w * (bias[k] || 1)]));
}

const duration = (s) => {
  const [a, b] = STATES[s].dur;
  // distribution asymétrique : parfois de longues accalmies.
  return a + Math.pow(Math.random(), 1.4) * (b - a) * (chance(0.08) ? 1.8 : 1);
};

export class Sim {
  constructor() {
    this.listeners = {};
    this.bias = {}; // tempérament climatique du monde visité
    this.reset();
  }

  reset() {
    this.t = 0;
    this.state = 'calm';
    this.remaining = rand(70, 140);
    this.rain = 0; this.wind = 0.1; this.cloud = 0.22; this.fog = 0.32; this.storm = 0;
    this.wet = 0.18; this.humidity = 0.52; this.water = 0.28;
    this.light = 0.6; this.bio = 0.5; this.fauna = 0.4;
    this.after = 0; this.damp = 0.18;
    this.gust = 0; this.gustPeak = 0; this.gustT = 0; this.gustLen = 1;
    this.windX = 0.1; this.dir = 1;
    this.flash = 0; this.flickers = [];
    this.lightningIn = 30; this.thunders = [];
    this.bloom = null;
    this.eventIn = { bloom: waitTime(70, 200), sporeburst: waitTime(60, 190), resonance: waitTime(240, 600), call: waitTime(35, 90) };
    this.rareRate = 1;
  }

  on(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, data) { for (const fn of this.listeners[name] || []) fn(data); }

  setState(s, dur) {
    this.state = s;
    this.remaining = dur ?? duration(s);
    this.emit('weather', s);
  }

  // Variables lentes, communes au temps réel et au rattrapage.
  climate(dt) {
    this.t += dt;
    this.remaining -= dt;
    if (this.remaining <= 0) this.setState(nextState(this.state, this.humidity, this.wet, this.bias));
    const T = STATES[this.state];
    this.rain = approach(this.rain, T.rain, T.rain > this.rain ? 32 : 26, dt);
    if (this.rain < 0.004 && T.rain === 0) this.rain = 0;
    this.wind = approach(this.wind, T.wind, 20, dt);
    this.cloud = approach(this.cloud, T.cloud, 42, dt);
    this.storm = approach(this.storm, T.storm, 25, dt);

    if (this.rain > 0.03) this.wet = clamp(this.wet + (this.rain * dt) / 55);
    else this.wet = clamp(this.wet - (dt / 420) * (0.6 + this.wind));
    this.humidity = approach(this.humidity, clamp(0.38 + this.wet * 0.55 + this.rain * 0.3), 200, dt);
    this.water = clamp(this.water + (this.rain * dt) / 500 - ((this.water - 0.15) * dt) / 2400);

    // Après la pluie : la brume se lève au-dessus de l'eau, les insectes sortent.
    this.after = clamp(this.wet * 1.25 * (1 - smooth(0.04, 0.35, this.rain)));
    const rising = this.after * (1 - smooth(0.12, 0.45, this.wind)) * 0.38;
    this.fog = approach(this.fog, clamp(T.fog + rising), 75, dt);
    this.damp = clamp(Math.max(this.wet, this.rain));

    // « Marée de lumière » : le crépuscule respire sur une vingtaine de minutes.
    this.light = clamp(0.58 + 0.26 * Math.sin((this.t / 1380) * Math.PI * 2) + 0.12 * noise1(this.t / 311) - this.cloud * 0.22);
    this.bio = clamp(0.3 + this.humidity * 0.34 + this.after * 0.22 + (1 - this.light) * 0.2 + noise1(this.t / 97) * 0.1);
    this.fauna = clamp(0.28 + this.after * 0.5 + this.humidity * 0.24 - this.rain * 0.25 - this.wind * 0.3 + noise1(this.t / 143 + 8) * 0.15);
  }

  update(dt, calmFactor = 1) {
    this.climate(dt);

    // rafales
    if (this.gustT > 0) {
      this.gustT -= dt;
      this.gust = Math.sin(Math.PI * clamp(1 - this.gustT / this.gustLen)) * this.gustPeak;
    } else {
      this.gust = 0;
      if (this.wind > 0.18 && chance(dt * 0.045 * this.wind)) {
        this.gustLen = rand(2.5, 7);
        this.gustT = this.gustLen;
        this.gustPeak = rand(0.18, 0.55) * this.wind + 0.08;
        this.emit('gust', { strength: this.gustPeak, len: this.gustLen });
      }
    }
    this.dir = noise1(this.t / 400 + 3) > -0.35 ? 1 : -1;
    const target = (this.wind * (0.82 + 0.3 * noise1(this.t * 0.23)) + this.gust) * this.dir;
    this.windX = approach(this.windX, target, 1.6, dt);

    // éclairs puis tonnerre retardé par la distance
    this.flash = Math.max(0, this.flash - dt * 4.2);
    if (this.storm > 0.35) {
      this.lightningIn -= dt;
      if (this.lightningIn <= 0) {
        this.lightningIn = waitTime(9, 24);
        this.strike();
      }
    }
    for (const f of this.flickers) {
      f.in -= dt;
      if (f.in <= 0) this.flash = Math.max(this.flash, f.v);
    }
    this.flickers = this.flickers.filter((f) => f.in > 0);
    for (const th of this.thunders) {
      th.in -= dt;
      if (th.in <= 0) this.emit('thunder', th);
    }
    this.thunders = this.thunders.filter((th) => th.in > 0);

    // événements discrets, espacés irrégulièrement
    const ev = this.eventIn;
    ev.bloom -= dt / calmFactor;
    if (ev.bloom <= 0) {
      ev.bloom = waitTime(90, 220);
      this.bloom = { x: rand(0.05, 0.95), y: rand(0.55, 0.95), r: rand(0.2, 0.42), age: 0, len: rand(14, 28) };
    }
    if (this.bloom) {
      this.bloom.age += dt;
      if (this.bloom.age > this.bloom.len) this.bloom = null;
    }
    ev.sporeburst -= dt / calmFactor;
    if (ev.sporeburst <= 0) {
      ev.sporeburst = waitTime(80, 220);
      this.emit('sporeburst', {});
    }
    ev.resonance -= dt / calmFactor / this.rareRate;
    if (ev.resonance <= 0) {
      ev.resonance = waitTime(300, 700);
      if (this.rain < 0.35) this.emit('resonance', {});
    }
    ev.call -= dt / calmFactor;
    if (ev.call <= 0) {
      ev.call = waitTime(30, 100);
      if (this.rain < 0.6) this.emit('distantcall', {});
    }
  }

  strike() {
    const near = Math.random();
    const v = 0.35 + near * 0.55;
    this.flickers.push({ in: 0.001, v });
    this.flickers.push({ in: rand(0.1, 0.2), v: v * rand(0.4, 0.9) });
    if (chance(0.4)) this.flickers.push({ in: rand(0.3, 0.55), v: v * 0.5 });
    this.thunders.push({ in: 2.2 + (1 - near) * 6, near });
    this.emit('lightning', { x: rand(0.08, 0.92), near, bolt: near > 0.55 && chance(0.7) });
  }

  // Quand l'application était fermée : on estime ce qui s'est passé, à gros pas.
  catchUp(seconds) {
    let left = Math.min(seconds, 6 * 3600);
    const log = { rained: false };
    while (left > 0) {
      const dt = Math.min(5, left);
      this.climate(dt);
      if (this.rain > 0.15) log.rained = true;
      left -= dt;
    }
    return log;
  }

  serialize() {
    const keys = ['t', 'state', 'remaining', 'rain', 'wind', 'cloud', 'fog', 'storm', 'wet', 'humidity', 'water', 'windX', 'dir'];
    return Object.fromEntries(keys.map((k) => [k, this[k]]));
  }

  restore(d) {
    if (!d || !STATES[d.state]) return false;
    for (const [k, v] of Object.entries(d)) {
      if (k === 'state' || (k in this && Number.isFinite(v))) this[k] = v;
    }
    return true;
  }
}
