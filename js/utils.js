'use strict';
/* Outils génériques : aléatoire, bruit, couleurs, formats */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hash entier -> [0,1) (stable, sans état)
function hash2(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + (s | 0) * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// Bruit de valeur lissé + fBm
function makeNoise(seed) {
  const smooth = t => t * t * (3 - 2 * t);
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smooth(x - xi), yf = smooth(y - yi);
    const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
    const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  }
  return function fbm(x, y, oct = 4) {
    let s = 0, amp = 1, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) {
      s += vnoise(x * f, y * f) * amp;
      norm += amp; amp *= 0.5; f *= 2;
    }
    return s / norm;
  };
}

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

function fmtNum(n) {
  return Math.round(n).toLocaleString('fr-FR');
}
function fmtMoney(n) {
  return fmtNum(n) + ' €';
}

// ---- Couleurs ----
function hexToRgb(h) {
  if (Array.isArray(h)) return h;
  if (h.startsWith('rgb')) return h.match(/[\d.]+/g).slice(0, 3).map(Number);
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgb(c) {
  return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
}
function shade(c, f) {
  c = hexToRgb(c);
  if (f >= 1) {
    const t = f - 1;
    return rgb([c[0] + (255 - c[0]) * t, c[1] + (255 - c[1]) * t, c[2] + (255 - c[2]) * t]);
  }
  return rgb([c[0] * f, c[1] * f, c[2] * f]);
}
function mixColor(a, b, t) {
  a = hexToRgb(a); b = hexToRgb(b);
  return rgb([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
}

// Flou boîte séparable (r cases), sur Float32Array W*H
function boxBlur(src, W, H, r, tmp, out) {
  tmp = tmp || new Float32Array(W * H);
  out = out || new Float32Array(W * H);
  const d = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    let s = 0;
    const row = y * W;
    for (let x = -r; x <= r; x++) s += src[row + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      tmp[row + x] = s / d;
      s += src[row + Math.min(x + r + 1, W - 1)] - src[row + Math.max(x - r, 0)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[clamp(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = s / d;
      s += tmp[Math.min(y + r + 1, H - 1) * W + x] - tmp[Math.max(y - r, 0) * W + x];
    }
  }
  return out;
}

// Base64 <-> Uint8Array (sauvegardes)
function bytesToB64(u8) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}
function b64ToBytes(b64) {
  const s = atob(b64);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // +x, +y, -x, -y
