// Point d'entrée : boucle, mémoire du monde, gestes, interface et contraintes d'iOS.
import { Sim } from './sim.js';
import { World } from './world.js';
import { NymAudio } from './audio.js';
import { Clock } from './clock.js';
import { clamp } from './util.js';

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

// ── mémoire du monde ─────────────────────────────────────────────
if (stored.sim && sim.restore(stored.sim)) {
  const away = Math.max(0, (Date.now() - (stored.savedAt || Date.now())) / 1000);
  sim.catchUp(away);
  world.fauna.load(stored.fauna);
  world.savedPlants = stored.plants;
}

const params = new URLSearchParams(location.search);
// Mode d'essai : ?meteo=orage force un climat, ?faune=raie convoque une espèce.
const FORCED = { calme: 'calm', brise: 'breeze', vent: 'wind', brume: 'mist', bruine: 'drizzle', pluie: 'rain', orage: 'storm' };
if (FORCED[params.get('meteo')]) {
  sim.setState(FORCED[params.get('meteo')], 900);
  sim.catchUp(75);
}

function save() {
  if (resetting) return;
  writeStore({
    prefs, sim: sim.serialize(), fauna: world.fauna.save(),
    plants: world.flora?.save(), savedAt: Date.now(),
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
  if (!open) { disarmReset(); stir(); }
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
  $('btn-reset').textContent = 'Réinitialiser le monde';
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
  setTimeout(() => toast('Touchez le paysage pour voir l’heure.', 3800), 2400);
}
$('btn-enter').addEventListener('click', () => enter(true));
$('btn-silent').addEventListener('click', () => enter(false));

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

function draw(dt) {
  world.render(dt);
  clock.draw(world.ctx, world.G, dt, world.view);
}

function tick(dt) {
  sim.update(dt, 1);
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
  if (away > 3) {
    sim.catchUp(away);
    if (away > 90 && world.flora) {
      world.fauna.setWorld(world.G, world.flora, world.atmo);
      world.atmo.drops = []; world.atmo.drips = []; world.atmo.spores = []; world.atmo.ripples = [];
    }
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
    sim, world, audio, clock, prefs, setPref,
    step(seconds) { for (let i = 0; i < seconds * 20; i++) { sim.update(0.05); draw(0.05); } },
  };
}
