// Teinte d'un monde : le code dessine avec les couleurs de NYM, qui sont traduites à la volée.
// Deux rotations distinctes : l'une pour les ombres (ciel, végétation), l'autre pour les lueurs.
let theme = null;
const cache = new Map();

export function setTheme(t) {
  theme = t && (t.ambient || t.accent || t.sat !== 1) ? t : null;
  cache.clear();
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function mapRGB(c) {
  if (!theme) return c;
  const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  if (d < 0.004) return c;
  let h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const s = d / (1 - Math.abs(2 * l - 1));
  const k = clamp((l - 0.27) / 0.2, 0, 1);
  const w = k * k * (3 - 2 * k);
  h = (((h * 60 + theme.ambient * (1 - w) + theme.accent * w) % 360) + 360) % 360;
  const cs = clamp(s * theme.sat, 0, 1) * (1 - Math.abs(2 * l - 1));
  const x = cs * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - cs / 2;
  const rgb = h < 60 ? [cs, x, 0] : h < 120 ? [x, cs, 0] : h < 180 ? [0, cs, x] : h < 240 ? [0, x, cs] : h < 300 ? [x, 0, cs] : [cs, 0, x];
  const out = [(rgb[0] + m) * 255, (rgb[1] + m) * 255, (rgb[2] + m) * 255];
  // on conserve la clarté perçue, pour que la profondeur du paysage reste lisible
  const gain = clamp(luma(c[0], c[1], c[2]) / Math.max(1, luma(out[0], out[1], out[2])), 0.75, 1.3);
  return out.map((v) => Math.round(clamp(v * gain, 0, 255)));
}

export function mapColor(str) {
  if (!theme) return str;
  let out = cache.get(str);
  if (out !== undefined) return out;
  out = str;
  if (str[0] === '#' && str.length === 7) {
    const n = parseInt(str.slice(1), 16);
    const c = mapRGB([n >> 16, (n >> 8) & 255, n & 255]);
    out = `rgb(${c[0]},${c[1]},${c[2]})`;
  } else if (str.startsWith('rgb')) {
    const p = str.slice(str.indexOf('(') + 1, -1).split(',').map(Number);
    const c = mapRGB(p);
    out = `rgba(${c[0]},${c[1]},${c[2]},${p.length > 3 ? p[3] : 1})`;
  }
  if (cache.size > 6000) cache.clear();
  cache.set(str, out);
  return out;
}

// Branche la traduction sur un contexte 2D. ctx.__raw = true la suspend.
export function instrument(ctx) {
  if (ctx.__themed) return ctx;
  ctx.__themed = true;
  for (const prop of ['fillStyle', 'strokeStyle']) {
    const native = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, prop);
    Object.defineProperty(ctx, prop, {
      configurable: true,
      get() { return native.get.call(this); },
      set(v) { native.set.call(this, !this.__raw && typeof v === 'string' ? mapColor(v) : v); },
    });
  }
  for (const name of ['createLinearGradient', 'createRadialGradient']) {
    const make = ctx[name].bind(ctx);
    ctx[name] = (...args) => {
      const gradient = make(...args);
      const add = gradient.addColorStop.bind(gradient);
      gradient.addColorStop = (at, color) => add(at, ctx.__raw ? color : mapColor(color));
      return gradient;
    };
  }
  return ctx;
}
