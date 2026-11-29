// Le voyage : chaque matin, un autre monde. La première escale est toujours NYM.
// Un monde est entièrement décrit par la graine du voyage et son numéro d'escale.
import { mulberry32, clamp } from './util.js';

const DAWN_HOUR = 5;

// Identifiant de la « nuit » en cours : il change à 5 h du matin, heure locale.
export function nightId(now = new Date()) {
  const d = new Date(now.getTime() - DAWN_HOUR * 3600 * 1000);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

const NYM_LOOK = { ambient: 0, accent: 0, sat: 1 };
// Dans cet ordre, ciels froids et chauds alternent d'un matin à l'autre.
const PALETTES = [
  { sky: 'indigo', ambient: 38, accent: 68, sat: 1.05 },
  { sky: 'rouille', ambient: -158, accent: 6, sat: 0.82 },
  { sky: 'givre', ambient: 24, accent: 16, sat: 0.36 },
  { sky: 'améthyste', ambient: 98, accent: -128, sat: 0.84 },
  { sky: 'mousse', ambient: -72, accent: -104, sat: 0.85 },
  { sky: 'cendre rose', ambient: 150, accent: 178, sat: 0.6 },
  { sky: 'encre', ambient: 52, accent: -70, sat: 0.9 },
  { sky: 'lie-de-vin', ambient: 126, accent: 34, sat: 0.7 },
];

// Couleurs des géantes du ciel : [ombre, ton moyen, clair, halo]
const NYM_PLANET = { kind: 'gas', colors: [[44, 80, 82], [110, 146, 138], [196, 216, 200]], halo: [110, 170, 160] };
const PLANETS = [
  { kind: 'gas', colors: [[92, 58, 40], [168, 122, 82], [226, 196, 150]], halo: [180, 130, 90] },
  { kind: 'gas', colors: [[50, 42, 92], [112, 96, 158], [198, 180, 220]], halo: [130, 110, 180] },
  { kind: 'rock', colors: [[62, 34, 32], [134, 76, 62], [196, 142, 112]], halo: [150, 86, 70] },
  { kind: 'rock', colors: [[72, 78, 84], [138, 146, 150], [214, 220, 218]], halo: [150, 166, 176] },
  { kind: 'ocean', colors: [[16, 46, 74], [40, 106, 124], [200, 226, 218]], halo: [70, 140, 170] },
  { kind: 'gas', colors: [[108, 74, 82], [178, 138, 136], [232, 210, 198]], halo: [190, 140, 140] },
  { kind: 'ocean', colors: [[36, 52, 34], [92, 118, 70], [208, 214, 168]], halo: [120, 150, 90] },
];

const HORIZONS = ['ombelles', 'aiguilles', 'domes', 'arches', 'flottants'];

const SYL_A = ['Ve', 'Ob', 'Ith', 'Sa', 'Ou', 'Ky', 'Ael', 'Mor', 'Ys', 'Tha', 'Lu', 'En', 'Zé', 'Ro', 'Ca', 'Ner'];
const SYL_B = ['hl', 'ra', 'ume', 'iss', 'ori', 'aan', 'eth', 'ul', 'ix', 'ée', 'om', 'ïa', 'dun', 'vèr', 'sha'];

const WEATHERS = [
  { label: 'monde des pluies', bias: { drizzle: 2.2, rain: 1.8, storm: 1.2 } },
  { label: 'monde des brumes', bias: { mist: 3.2, wind: 0.4 } },
  { label: 'monde venteux', bias: { breeze: 1.8, wind: 2.4, mist: 0.4 } },
  { label: 'monde paisible', bias: { calm: 2, wind: 0.4, storm: 0.3 } },
  { label: 'monde orageux', bias: { storm: 3, wind: 1.4, rain: 1.3 } },
];

const mixSeed = (seed, n) => (Math.imul(seed ^ 0x9e3779b9, 2654435761) + Math.imul(n + 1, 40503)) >>> 0;

// Lignée des espèces : de petites mutations s'additionnent d'une escale à l'autre.
function lineage(seed, index) {
  const g = { size: 1, tempo: 1, crest: 0, legs: 4, segments: 7, tendrils: 7, stretch: 1 };
  for (let i = 1; i <= index; i++) {
    const R = mulberry32(mixSeed(seed, 5000 + i));
    g.size = clamp(g.size + (R() - 0.5) * 0.2, 0.72, 1.4);
    g.tempo = clamp(g.tempo + (R() - 0.5) * 0.18, 0.72, 1.35);
    g.stretch = clamp(g.stretch + (R() - 0.5) * 0.42, 0.62, 1.75);
    g.segments = clamp(g.segments + Math.round((R() - 0.5) * 2.8), 4, 11);
    g.tendrils = clamp(g.tendrils + Math.round((R() - 0.5) * 4.4), 4, 13);
    g.crest = clamp(g.crest + (R() - 0.42) * 0.5, 0, 1);
    if (R() < 0.28) g.legs = g.legs === 4 ? 6 : 4;
  }
  return g;
}

export function describeWorld(seed, index) {
  if (index <= 0) {
    return {
      index: 0, seed: 7321, name: 'NYM', character: 'le premier marécage', home: true,
      palette: NYM_LOOK, planet: { ...NYM_PLANET, radius: 43, rings: false, satellites: 1 },
      moons: [{ radius: 9, period: 11 * 60, offset: 0.16, height: 0.13, color: [170, 205, 196] }],
      aurora: false, horizon: 'ombelles', midStyle: 'roots', mirror: false, horizonShift: 0,
      trees: [1, 1], flora: { bells: 1, blooms: 1, ferns: 1, shrooms: 1, pads: 1, reeds: 1, lianas: 1, scale: 1 },
      weather: {}, fauna: { swarm: 1, jelly: 1, frog: 1, shoal: 1 }, genes: lineage(seed, 0),
    };
  }
  const R = mulberry32(mixSeed(seed, index));
  const pick = (list) => list[Math.floor(R() * list.length)];
  // un pas fixe dans chaque liste garantit que deux matins de suite diffèrent
  const cycle = (list, step, shift) => list[(index * step + (seed % 97) + shift) % list.length];
  const between = (a, b) => a + R() * (b - a);
  const moons = Array.from({ length: 1 + Math.floor(R() * 3) }, (_, i) => ({
    radius: between(5, i ? 12 : 17), period: between(6, 17) * 60, offset: R(), height: between(0.1, 0.46),
    color: pick([[190, 206, 200], [214, 188, 160], [170, 178, 214], [206, 168, 168]]),
  }));
  const horizon = cycle(HORIZONS, 1, 0);
  const weather = cycle(WEATHERS, 2, 3);
  // seize débuts parcourus de cinq en cinq : un nom ne revient pas avant longtemps
  const name = SYL_A[(index * 5 + (seed % 16)) % SYL_A.length] + pick(SYL_B);
  const palette = cycle(PALETTES, 1, 5);
  return {
    index, seed: mixSeed(seed, index), name: name.toUpperCase(),
    character: `${weather.label}, ciel ${palette.sky}`, home: false,
    palette, planet: { ...cycle(PLANETS, 2, 3), radius: between(36, 86), rings: R() < 0.45, satellites: Math.floor(R() * 3) },
    moons, aurora: R() < 0.4, horizon, midStyle: (index + seed) % 3 === 0 ? 'bulbs' : 'roots', mirror: R() < 0.5,
    horizonShift: between(-0.04, 0.035), trees: [between(0.62, 1.1), R() < 0.18 ? 0 : between(0.65, 1.3)],
    flora: {
      bells: between(0, 1.6), blooms: between(0.2, 2.2), ferns: between(0.35, 1.5), shrooms: between(0.4, 2.1),
      pads: between(0.35, 1.4), reeds: between(0.4, 1.7), lianas: between(0.2, 1.3), scale: between(0.8, 1.22),
    },
    weather: weather.bias,
    fauna: { swarm: between(0.5, 1.7), jelly: between(0.3, 2.4), frog: between(0.4, 1.6), shoal: between(0.5, 2) },
    genes: lineage(seed, index),
  };
}

export const newJourney = () => ({
  seed: (Math.random() * 4294967295) >>> 0, index: 0, night: nightId(), arrivedAt: Date.now(), growth: 0, seenArrival: true, stay: false,
});

export function validJourney(j) {
  return !!j && Number.isFinite(j.seed) && Number.isInteger(j.index) && typeof j.night === 'string' && Number.isFinite(j.arrivedAt);
}

export function travel(journey) {
  return { ...journey, index: journey.index + 1, night: nightId(), arrivedAt: Date.now(), growth: 0, seenArrival: false };
}

// La vie pousse avec le temps, bien plus vite quand tout est mouillé. 1 unité ≈ 1 heure sèche.
export const growthRate = (wet) => (1 + wet * 3) / 3600;
