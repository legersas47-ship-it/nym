// Point d'entrée : boucle, mémoire du monde, gestes, interface et contraintes d'iOS.
import { World } from './world.js';
import { NymAudio } from './audio.js';
import { Clock } from './clock.js';
import { clamp, rand } from './util.js';
import { Sim, STATES } from './sim.js';
import { describeWorld, newJourney, validJourney, travel, nightId, growthRate } from './journey.js';

const KEY = 'nym.v1';
const $ = (id) => document.getElementById(id);

const DEFAULTS = {
  sound: true, volume: 0.7, ambience: 0.7, night: false, brightness: 1, discreet: false,
  eco: false, reduced: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false,
  pinned: false, awake: true, controls: true,
};

function readStore() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function writeStore(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* navigation privée ou stockage plein */ }
}

const stored = readStore();
const prefs = { ...DEFAULTS, ...(stored.prefs || {}) };

const canvas = $('world');
const sim = new Sim();
const world = new World(canvas, sim);
const audio = new NymAudio();
const clock = new Clock();
let entered = false;
let resetting = false;

// ── mémoire du voyage ────────────────────────────────────────────
const params = new URLSearchParams(location.search);
let journey = validJourney(stored.journey) ? stored.journey : newJourney();
// ?monde=3 visite une escale sans rien enregistrer
const preview = params.has('monde');
if (preview) journey = { ...journey, index: Math.max(0, parseInt(params.get('monde'), 10) || 0), arrivedAt: Date.now(), growth: 0, stay: true };

const away = Math.max(0, (Date.now() - (stored.savedAt || Date.now())) / 1000);
const newMorning = !preview && !journey.stay && journey.night !== nightId();
if (newMorning) journey = travel(journey);
let destination = describeWorld(journey.seed, journey.index);
world.setDestination(destination, journey.arrivedAt, journey.growth);
// ce qui s'est passé depuis la dernière visite, à raconter une fois
let news = null;

if (newMorning) {
  // on arrive au milieu de la vie de ce monde, pas à son commencement
  sim.catchUp(rand(200, 2400));
  world.fauna.load({ ...stored.fauna, rareIn: rand(150, 600) });
} else {
  if (!preview && stored.sim && sim.restore(stored.sim)) {
    const rainedBefore = sim.rain > 0.15;
    const log = sim.catchUp(away);
    news = { away, rained: log.rained || rainedBefore, since: journey.growth };
    // la végétation a continué de pousser pendant l'absence
    journey.growth += Math.min(away, 24 * 3600) * growthRate(sim.wet);
    world.growth = journey.growth;
    world.savedPlants = stored.plants;
    // mêmes animaux, même heure du monde
    if (stored.scene) world.resume = { ...stored.scene, away };
  }
  world.fauna.load(stored.fauna);
}

// Mode d'essai : ?meteo=orage force un climat, ?faune=raie convoque une espèce.
const FORCED = { calme: 'calm', brise: 'breeze', vent: 'wind', brume: 'mist', bruine: 'drizzle', pluie: 'rain', orage: 'storm' };
if (FORCED[params.get('meteo')]) {
  sim.setState(FORCED[params.get('meteo')], 900);
  sim.catchUp(75);
}

function save() {
  if (resetting || preview) return;
  writeStore({
    prefs, journey, sim: sim.serialize(), fauna: world.fauna.save(),
    plants: world.flora?.save(), scene: world.memory() || stored.scene, savedAt: Date.now(),
  });
}

// ── liens entre l'écosystème et le son ───────────────────────────
const at = (x) => clamp(x / (world.W || 1));
world.fauna.sound = (type, x, opts) => audio.play(type, at(x), opts);
world.onDrip = (x, wet) => { if (Math.random() < 0.7) audio.play('drip', x, { wet }); };
sim.on('gust', (g) => audio.play('gust', 0.5 - sim.dir * 0.25, g));
sim.on('thunder', (th) => audio.play('thunder', 0.5, th));
sim.on('distantcall', () => audio.play('distantcall'));
sim.on('resonance', () => audio.play('resonance'));

// ── préférences ──────────────────────────────────────────────────
function apply() {
  world.view.night = prefs.night;
  world.view.brightness = prefs.brightness;
  world.view.discreet = prefs.discreet;
  world.view.eco = prefs.eco;
  world.view.reduced = prefs.reduced;
  sim.rareRate = prefs.discreet ? 0.45 : 1;
  clock.pinned = prefs.pinned;
  audio.enabled = prefs.sound;
  audio.volume = prefs.volume;
  audio.ambience = prefs.ambience;
  audio.quiet = prefs.discreet;
  audio.applyMix();
  if (entered) {
    if (prefs.sound) audio.resume();
    else setTimeout(() => { if (!prefs.sound) audio.suspend(); }, 900);
  }
  document.body.classList.toggle('night', prefs.night);
  document.body.classList.toggle('no-controls', !prefs.controls);
  document.documentElement.style.setProperty('--ui', String(clamp(0.45 + prefs.brightness * 0.55) * (prefs.night ? 0.72 : 1)));
}

function syncPanel() {
  for (const el of document.querySelectorAll('[data-pref]')) {
    const k = el.dataset.pref;
    if (el.type === 'checkbox') el.checked = !!prefs[k];
    else el.value = Math.round(prefs[k] * 100);
  }
  $('btn-night').setAttribute('aria-pressed', String(prefs.night));
}

function setPref(k, v) {
  const rebuild = k === 'eco' && prefs.eco !== v;
  prefs[k] = v;
  apply();
  syncPanel();
  if (rebuild) resize(true);
  if (k === 'awake') wake();
  if (k === 'sound' && v && entered) { audio.start(); audio.applyMix(); }
  save();
}

for (const el of document.querySelectorAll('[data-pref]')) {
  const k = el.dataset.pref;
  if (el.type === 'checkbox') el.addEventListener('change', () => setPref(k, el.checked));
  else {
    el.addEventListener('input', () => {
      prefs[k] = Number(el.value) / 100;
      apply();
    });
    el.addEventListener('change', save);
  }
}

// ── d'un monde à l'autre ─────────────────────────────────────────
let travelling = false;
let arrivalTimer = 0;

function describePanel() {
  $('world-name').textContent = destination.name;
  $('world-info').textContent = destination.home ? destination.character : `escale ${journey.index} · ${destination.character}`;
  $('chk-stay').checked = journey.stay;
}

function announce() {
  if (!entered || travelling) return;
  const el = $('arrival');
  $('arrival-step').textContent = destination.home ? 'premier monde' : `escale ${journey.index}`;
  $('arrival-name').textContent = destination.name;
  $('arrival-info').textContent = destination.character;
  el.classList.add('show');
  clearTimeout(arrivalTimer);
  arrivalTimer = setTimeout(() => el.classList.remove('show'), 7500);
  journey.seenArrival = true;
  save();
}

// Le paysage se fond dans le noir, puis un autre monde apparaît.
function depart(showNow) {
  if (travelling) return;
  travelling = true;
  document.body.classList.add('voyage');
  setTimeout(() => {
    journey = travel(journey);
    destination = describeWorld(journey.seed, journey.index);
    sim.reset();
    sim.rareRate = prefs.discreet ? 0.45 : 1;
    world.setDestination(destination, journey.arrivedAt, 0);
    sim.catchUp(rand(200, 2400));
    world.fauna.rareIn = rand(150, 600);
    resize(true);
    describePanel();
    document.body.classList.remove('voyage');
    travelling = false;
    save();
    // à l'aube, l'annonce attend que quelqu'un touche l'écran
    if (showNow) setTimeout(announce, 1800);
  }, 2700);
}

function checkMorning(showNow) {
  if (!preview && !journey.stay && journey.night !== nightId()) {
    depart(showNow);
    return true;
  }
  return false;
}

$('chk-stay').addEventListener('change', () => {
  journey.stay = $('chk-stay').checked;
  // en reprenant la route, le départ se fera au prochain matin
  if (!journey.stay) journey.night = nightId();
  save();
});

let armedTravel = 0;
function disarmTravel() {
  clearTimeout(armedTravel);
  armedTravel = 0;
  $('btn-travel').textContent = 'Partir maintenant vers un autre monde';
}
$('btn-travel').addEventListener('click', () => {
  if (!armedTravel) {
    $('btn-travel').textContent = 'Sans retour possible : confirmer';
    armedTravel = setTimeout(disarmTravel, 4000);
    return;
  }
  disarmTravel();
  openPanel(false);
  depart(true);
});

// Une phrase discrète au retour : le monde a continué sans vous.
function tellNews() {
  const n = news;
  news = null;
  if (!n || n.away < 600 || !world.flora) return false;
  const hours = Math.floor(n.away / 3600), minutes = Math.floor((n.away % 3600) / 60);
  const span = hours >= 48 ? `${Math.floor(hours / 24)} jours` : hours ? `${hours} h ${String(minutes).padStart(2, '0')}` : `${minutes} min`;
  const parts = [];
  if (n.rained) parts.push('il a plu');
  const born = world.flora.sproutsAt(journey.growth) - world.flora.sproutsAt(n.since);
  if (born > 0) parts.push(born > 1 ? `${born} pousses ont percé` : 'une pousse a percé');
  else if (journey.growth - n.since > 0.5 && n.since < 40) parts.push('la végétation s’est étoffée');
  parts.push(`à présent : ${STATES[sim.state].label}`);
  toast(`En votre absence (${span})\n${parts.join(' · ')}`, 8000);
  return true;
}

// ── maintien de l'écran allumé ───────────────────────────────────
let lock = null;
let lockPending = false;
async function wake() {
  const status = $('wake-status');
  if (!('wakeLock' in navigator)) {
    status.textContent = 'Non disponible sur cet appareil : réglez le verrouillage automatique dans iOS.';
    return;
  }
  if (!prefs.awake || !entered || document.hidden) {
    lock?.release().catch(() => {});
    lock = null;
    status.textContent = prefs.awake ? '' : 'iOS mettra l’écran en veille selon vos réglages.';
    return;
  }
  if (lock || lockPending) return;
  lockPending = true;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
    status.textContent = 'Actif tant que NYM reste au premier plan.';
  } catch {
    status.textContent = 'Refusé pour l’instant (batterie faible ou mode économie d’énergie ?).';
  }
  lockPending = false;
}

// ── panneau et commandes ─────────────────────────────────────────
const panel = $('panel');
let idleTimer = 0;
function stir() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => document.body.classList.add('idle'), 7000);
}
function openPanel(open) {
  panel.classList.toggle('open', open);
  panel.inert = !open;
  document.body.classList.toggle('panel-open', open);
  if (!open) { disarmReset(); disarmTravel(); stir(); }
}
let toastTimer = 0;
function toast(msg, ms = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

$('btn-panel').addEventListener('click', () => { openPanel(!panel.classList.contains('open')); stir(); });
$('btn-close').addEventListener('click', () => openPanel(false));
$('btn-night').addEventListener('click', () => { setPref('night', !prefs.night); stir(); });
$('btn-hide').addEventListener('click', () => {
  setPref('controls', false);
  openPanel(false);
  toast('Commandes masquées. Appui long sur le paysage pour les retrouver.', 4200);
});

let armed = 0;
function disarmReset() {
  clearTimeout(armed);
  armed = 0;
  $('btn-reset').textContent = 'Tout recommencer depuis NYM';
}
$('btn-reset').addEventListener('click', () => {
  if (!armed) {
    $('btn-reset').textContent = 'Toucher à nouveau pour confirmer';
    armed = setTimeout(disarmReset, 4000);
    return;
  }
  resetting = true;
  writeStore({ prefs });
  location.reload();
});

// ── gestes ───────────────────────────────────────────────────────
let touch = null;
canvas.addEventListener('pointerdown', (ev) => {
  if (!entered || !ev.isPrimary) return;
  audio.resume();
  wake();
  if (!journey.seenArrival) announce();
  canvas.setPointerCapture?.(ev.pointerId);
  touch = { x: ev.clientX, y: ev.clientY, t: performance.now(), mode: 'tap' };
  touch.hold = setTimeout(() => {
    if (touch?.mode === 'tap') {
      touch.mode = 'done';
      if (!prefs.controls) setPref('controls', true);
      openPanel(true);
    }
  }, 650);
});
canvas.addEventListener('pointermove', (ev) => {
  if (!touch || !ev.isPrimary) return;
  const dx = ev.clientX - touch.x, dy = ev.clientY - touch.y;
  if (touch.mode === 'tap' && Math.hypot(dx, dy) > 14) {
    clearTimeout(touch.hold);
    if (Math.abs(dy) > Math.abs(dx) * 1.4 && !panel.classList.contains('open')) {
      // glisser vertical : lumière à gauche, son à droite
      touch.mode = 'slide';
      touch.key = touch.x < window.innerWidth / 2 ? 'brightness' : 'volume';
      touch.base = prefs[touch.key];
      touch.y = ev.clientY;
    } else touch.mode = 'done';
    return;
  }
  if (touch.mode === 'slide') {
    const min = touch.key === 'brightness' ? 0.07 : 0;
    prefs[touch.key] = clamp(touch.base - dy / (window.innerHeight * 0.6), min, 1);
    apply();
    syncPanel();
    const label = touch.key === 'brightness' ? 'Lumière' : prefs.sound ? 'Volume' : 'Volume (son coupé)';
    toast(`${label}  ${Math.round(prefs[touch.key] * 100)} %`, 1100);
  }
});
function release(ev, cancelled) {
  if (!touch || !ev.isPrimary) return;
  clearTimeout(touch.hold);
  if (!cancelled && touch.mode === 'tap') {
    if (panel.classList.contains('open')) openPanel(false);
    else { clock.show(); stir(); }
  } else if (touch.mode === 'slide') save();
  touch = null;
}
canvas.addEventListener('pointerup', (ev) => release(ev, false));
canvas.addEventListener('pointercancel', (ev) => release(ev, true));
canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
document.addEventListener('gesturestart', (ev) => ev.preventDefault());
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') openPanel(false);
  if (ev.key === ' ' && entered && ev.target === document.body) { ev.preventDefault(); clock.show(); }
});

// ── entrée ───────────────────────────────────────────────────────
function enter(withSound) {
  if (entered) return;
  entered = true;
  prefs.sound = withSound;
  apply();
  syncPanel();
  if (withSound && !audio.start()) toast('Le son n’est pas disponible sur ce navigateur.');
  audio.applyMix(2.5);
  $('entry').classList.add('gone');
  setTimeout(() => $('entry')?.remove(), 2200);
  $('dock').hidden = false;
  wake();
  stir();
  save();
  if (!journey.seenArrival) setTimeout(announce, 2400);
  else {
    setTimeout(() => {
      if (!tellNews() && !returning) toast('Touchez le paysage pour voir l’heure.', 3800);
    }, 2400);
  }
}
$('btn-enter').addEventListener('click', () => enter(true));
$('btn-silent').addEventListener('click', () => enter(false));

const returning = !!stored.savedAt && !preview;
if (returning) {
  $('entry-title').textContent = destination.name;
  $('entry-tag').textContent = newMorning ? 'un nouveau matin, un autre monde' : 'le monde a continué sans vous';
  $('btn-enter').textContent = 'Revenir';
  $('btn-silent').textContent = 'revenir en silence';
}
// demande au navigateur de ne pas effacer la mémoire du monde
navigator.storage?.persist?.().catch(() => {});

const standalone = window.navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (isIOS && !standalone) $('install-hint').hidden = false;

// ── dimensions ───────────────────────────────────────────────────
function resize(force = false) {
  const W = Math.round(canvas.clientWidth || window.innerWidth);
  const H = Math.round(canvas.clientHeight || window.innerHeight);
  if (W < 50 || H < 50) return;
  world.resize(W, H, force);
}
let resizeTimer = 0;
const later = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { resize(); draw(0.016); }, 180); };
window.addEventListener('resize', later);
window.addEventListener('orientationchange', later);

// ── boucle ───────────────────────────────────────────────────────
let raf = 0;
let last = 0;
let saveIn = 10;
let audioIn = 0;
let morningIn = 15;

function draw(dt) {
  world.render(dt);
  clock.draw(world.ctx, world.G, dt, world.view);
}

function tick(dt) {
  sim.update(dt, 1);
  journey.growth += dt * growthRate(sim.wet);
  world.growth = journey.growth;
  morningIn -= dt;
  if (morningIn <= 0) { morningIn = 20; checkMorning(false); }
  audioIn += dt;
  if (audioIn >= 0.05) { audio.update(sim, world.fauna, audioIn); audioIn = 0; }
  draw(dt);
  saveIn -= dt;
  if (saveIn <= 0) { saveIn = 12; save(); }
}

function loop(now) {
  raf = requestAnimationFrame(loop);
  // 30 images par seconde suffisent à un monde lent ; 20 en mode discret ou économie.
  const fps = prefs.eco || prefs.discreet ? 20 : 30;
  const elapsed = now - last;
  if (elapsed < 1000 / fps - 4) return;
  last = now;
  if (elapsed > 5000) sim.catchUp(elapsed / 1000);
  else watchPace(elapsed, 1000 / fps);
  tick(Math.min(0.1, elapsed / 1000));
}

// Filet de sécurité : si la cadence reste nettement sous la cible, on réduit la résolution.
let paceSum = 0;
let paceCount = 0;
function watchPace(elapsed, target) {
  if (!entered || elapsed > 250) return;
  paceSum += elapsed / target;
  if (++paceCount < 240) return;
  const ratio = paceSum / paceCount;
  paceSum = 0;
  paceCount = 0;
  if (ratio > 1.45 && !prefs.eco && world.dpr > 1.3) {
    world.maxDpr = Math.max(1.25, world.dpr - 0.4);
    resize(true);
  }
}

let hiddenAt = 0;
function sleep() {
  if (hiddenAt) return;
  hiddenAt = Date.now();
  cancelAnimationFrame(raf);
  raf = 0;
  save();
  audio.suspend();
}
function awaken() {
  if (!hiddenAt || document.hidden) return;
  const away = (Date.now() - hiddenAt) / 1000;
  hiddenAt = 0;
  // Rien ne tournait pendant l'absence : on estime ce que le climat est devenu.
  const moved = checkMorning(true);
  if (!moved && away > 3) {
    const since = journey.growth;
    const rainedBefore = sim.rain > 0.15;
    const log = sim.catchUp(away);
    journey.growth += Math.min(away, 24 * 3600) * growthRate(sim.wet);
    world.growth = journey.growth;
    if (entered) news = { away, rained: log.rained || rainedBefore, since };
    if (world.flora) {
      world.fauna.restore(world.fauna.snapshot(), away);
      world.atmo.drips = []; world.atmo.spores = [];
      world.atmo.prime(sim);
      world.flora.setGrowth(journey.growth);
    }
    setTimeout(tellNews, 900);
  }
  resize();
  last = performance.now();
  if (!raf) raf = requestAnimationFrame(loop);
  if (entered) { audio.resume(); wake(); }
}
document.addEventListener('visibilitychange', () => (document.hidden ? sleep() : awaken()));
window.addEventListener('pagehide', sleep);
window.addEventListener('pageshow', awaken);
window.addEventListener('focus', awaken);
// iOS peut interrompre le son (appel, Siri) : le prochain geste le relance.
document.addEventListener('touchend', () => { if (entered && prefs.sound) audio.resume(); }, { passive: true });

// ── démarrage ────────────────────────────────────────────────────
apply();
syncPanel();
describePanel();
panel.inert = true;
resize(true);
for (const name of (params.get('faune') || '').split(',')) if (name) world.fauna.spawn(name);
for (let i = 0; i < 20; i++) { sim.update(0.05); world.render(0.05); }
draw(0.05);
document.body.classList.add('ready');
last = performance.now();
raf = requestAnimationFrame(loop);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

if (params.has('debug')) {
  window.NYM = {
    sim, world, audio, clock, prefs, setPref, depart,
    get journey() { return journey; },
    step(seconds) { for (let i = 0; i < seconds * 20; i++) { sim.update(0.05); draw(0.05); } },
  };
}
