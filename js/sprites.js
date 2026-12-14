'use strict';
/* ============================================================
   Sprites procéduraux en vue isométrique.
   Chaque sprite est dessiné une seule fois dans un canvas
   (sur-échantillonné), puis réutilisé par le rendu.
   ============================================================ */

const PAL = {
  grass: ['#8dc463', '#86bf5d', '#92c869', '#89c25f'],
  lawn: '#7fbd58',
  sand: '#e6d39c',
  dirt: '#9b7350',
  dirtDark: '#6f4f36',
  rock: '#5c5048',
  water: '#3d8fd4',
  waterLight: '#7cc0ef',
  asphalt: '#575c64',
  asphaltB: '#4e535b',
  sidewalk: '#c4c2b8',
  marking: '#f4efd8',
  paved: '#c9c3b5',
  concrete: '#b9b4aa',
  glass: '#46637f',
  walls: ['#f1e6cc', '#f5f1e8', '#efd8a4', '#eac6ae', '#dde5e8', '#f0cfb2', '#e4dcc8'],
  roofs: ['#c45a3c', '#b54a38', '#6b7785', '#8d5b44', '#ad5a3a', '#7a4a3a'],
  stone: '#ebdfc4',
  zinc: '#6f8091',
  brick: ['#b5654a', '#a8583f', '#c27a5a'],
  awning: ['#d8433a', '#2f8f5b', '#2f6fb8', '#e0952a', '#8a4fb0'],
  office: ['#5f8fbd', '#4a9a9a', '#8a7a5c', '#5a6f8a', '#6d8fb0'],
  leaf: ['#4f9a3c', '#5aa843', '#468c36', '#63ad47'],
  pine: '#2f6b3a',
};

const Sprites = (() => {
  const cache = new Map();
  const DEFS = {};

  function strSeed(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const pick = (r, a) => a[Math.floor(r() * a.length)];

  function newCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * SS);
    c.height = Math.ceil(h * SS);
    const ctx = c.getContext('2d');
    ctx.scale(SS, SS);
    ctx.lineJoin = 'round';
    return [c, ctx];
  }

  /* ---------- Peintre isométrique ---------- */
  class Painter {
    constructor(ctx, N, top) {
      this.ctx = ctx; this.N = N;
      this.ox = N * TW / 2; this.oy = top;
      this.wins = []; this.emit = []; this.anims = [];
    }
    P(u, v, z = 0) { return [this.ox + (u - v) * TW / 2, this.oy + (u + v) * TH / 2 - z]; }
    path(pts) {
      const c = this.ctx;
      c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
      c.closePath();
    }
    poly(pts, fill, stroke, lw = 0.6) {
      this.path(pts);
      if (fill) { this.ctx.fillStyle = fill; this.ctx.fill(); }
      if (stroke) { this.ctx.strokeStyle = stroke; this.ctx.lineWidth = lw; this.ctx.stroke(); }
    }
    flat(u0, v0, u1, v1, z, fill, stroke) {
      this.poly([this.P(u0, v0, z), this.P(u1, v0, z), this.P(u1, v1, z), this.P(u0, v1, z)], fill, stroke);
    }
    lot(fill, inset = 0.03) {
      const N = this.N;
      this.flat(inset, inset, N - inset, N - inset, 0, fill, 'rgba(0,0,0,0.13)');
    }
    line(a, b, col, lw = 0.7) {
      const c = this.ctx;
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
      c.strokeStyle = col; c.lineWidth = lw; c.stroke();
    }
    box(u0, v0, u1, v1, z0, h, col, o = {}) {
      const z1 = z0 + h, P = (u, v, z) => this.P(u, v, z);
      const st = o.stroke === undefined ? 'rgba(0,0,0,0.25)' : o.stroke;
      this.poly([P(u0, v1, z0), P(u1, v1, z0), P(u1, v1, z1), P(u0, v1, z1)], o.left || shade(col, 0.72), st);
      this.poly([P(u1, v1, z0), P(u1, v0, z0), P(u1, v0, z1), P(u1, v1, z1)], o.right || shade(col, 0.88), st);
      if (!o.noTop) this.poly([P(u0, v0, z1), P(u1, v0, z1), P(u1, v1, z1), P(u0, v1, z1)], o.top || shade(col, 1.07), st);
    }
    // Quadrilatère sur la face gauche (plan v = cste), u de a à b
    qL(a, b, v, zA, zB, col, rec) {
      const pts = [this.P(a, v, zA), this.P(b, v, zA), this.P(b, v, zB), this.P(a, v, zB)];
      this.poly(pts, col);
      if (rec) this.wins.push(pts);
    }
    // Quadrilatère sur la face droite (plan u = cste), v de a à b
    qR(u, a, b, zA, zB, col, rec) {
      const pts = [this.P(u, a, zA), this.P(u, b, zA), this.P(u, b, zB), this.P(u, a, zB)];
      this.poly(pts, col);
      if (rec) this.wins.push(pts);
    }
    windows(u0, v0, u1, v1, z0, floors, fh, o = {}) {
      const col = o.color || PAL.glass, wf = o.w || 0.5, hf = o.h || 0.55;
      const dens = o.density || 4;
      const nL = o.nL || Math.max(1, Math.round((u1 - u0) * dens));
      const nR = o.nR || Math.max(1, Math.round((v1 - v0) * dens));
      for (let f = o.skip || 0; f < floors; f++) {
        const zA = z0 + f * fh + fh * (1 - hf) * 0.55, zB = zA + fh * hf;
        if (!o.noLeft) for (let c = 0; c < nL; c++) {
          const a = u0 + (u1 - u0) * (c + (1 - wf) / 2) / nL, b = u0 + (u1 - u0) * (c + (1 + wf) / 2) / nL;
          this.qL(a, b, v1, zA, zB, col, true);
        }
        if (!o.noRight) for (let c = 0; c < nR; c++) {
          const a = v1 - (v1 - v0) * (c + (1 - wf) / 2) / nR, b = v1 - (v1 - v0) * (c + (1 + wf) / 2) / nR;
          this.qR(u1, a, b, zA, zB, col, true);
        }
      }
    }
    // Bandeau horizontal sur les deux faces (balcons, corniches)
    band(u0, v0, u1, v1, zA, zB, col) {
      this.qL(u0, u1, v1, zA, zB, shade(col, 0.72));
      this.qR(u1, v1, v0, zA, zB, shade(col, 0.88));
    }
    // Vitrages en bandes continues (bureaux), découpés en segments pour la nuit
    glass(u0, v0, u1, v1, z0, floors, fh, col, segs = 3, hf = 0.62) {
      for (let f = 0; f < floors; f++) {
        const zA = z0 + f * fh + fh * 0.2, zB = zA + fh * hf;
        const nL = Math.max(2, Math.round((u1 - u0) * segs)), nR = Math.max(2, Math.round((v1 - v0) * segs));
        for (let c = 0; c < nL; c++) this.qL(u0 + (u1 - u0) * c / nL + 0.01, u0 + (u1 - u0) * (c + 1) / nL - 0.01, v1, zA, zB, shade(col, 0.78), true);
        for (let c = 0; c < nR; c++) this.qR(u1, v1 - (v1 - v0) * c / nR - 0.01, v1 - (v1 - v0) * (c + 1) / nR + 0.01, zA, zB, shade(col, 0.95), true);
      }
    }
    // Toit à deux pans, faîtage parallèle à u
    gableU(u0, v0, u1, v1, z, rh, roof, wall) {
      const vm = (v0 + v1) / 2, P = (u, v, zz) => this.P(u, v, zz), st = 'rgba(0,0,0,0.28)';
      this.poly([P(u0, v0, z), P(u1, v0, z), P(u1, vm, z + rh), P(u0, vm, z + rh)], shade(roof, 1.08), st);
      this.poly([P(u1, v1, z), P(u1, v0, z), P(u1, vm, z + rh)], shade(wall, 0.88), st);
      this.poly([P(u0, v1, z), P(u1, v1, z), P(u1, vm, z + rh), P(u0, vm, z + rh)], shade(roof, 0.82), st);
    }
    // Toit à deux pans, faîtage parallèle à v
    gableV(u0, v0, u1, v1, z, rh, roof, wall) {
      const um = (u0 + u1) / 2, P = (u, v, zz) => this.P(u, v, zz), st = 'rgba(0,0,0,0.28)';
      this.poly([P(u0, v0, z), P(um, v0, z + rh), P(um, v1, z + rh), P(u0, v1, z)], shade(roof, 0.8), st);
      this.poly([P(u0, v1, z), P(u1, v1, z), P(um, v1, z + rh)], shade(wall, 0.72), st);
      this.poly([P(um, v0, z + rh), P(u1, v0, z), P(u1, v1, z), P(um, v1, z + rh)], shade(roof, 1.04), st);
    }
    // Toit à la Mansart (zinc), avec lucarnes
    mansard(u0, v0, u1, v1, z, mh, ins, col, dormers = true) {
      const P = (u, v, zz) => this.P(u, v, zz), st = 'rgba(0,0,0,0.3)';
      const a0 = u0 + ins, b0 = v0 + ins, a1 = u1 - ins, b1 = v1 - ins, zt = z + mh;
      this.poly([P(u0, v1, z), P(u1, v1, z), P(a1, b1, zt), P(a0, b1, zt)], shade(col, 0.78), st);
      this.poly([P(u1, v1, z), P(u1, v0, z), P(a1, b0, zt), P(a1, b1, zt)], shade(col, 0.95), st);
      this.poly([P(a0, b0, zt), P(a1, b0, zt), P(a1, b1, zt), P(a0, b1, zt)], shade(col, 1.12), st);
      if (dormers) {
        const n = Math.max(2, Math.round((u1 - u0) * 3));
        for (let i = 0; i < n; i++) {
          const a = u0 + (u1 - u0) * (i + 0.35) / n, b = u0 + (u1 - u0) * (i + 0.65) / n;
          this.qL(a, b, v1 - ins * 0.45, z + mh * 0.25, z + mh * 0.75, '#e8e1d0');
          this.qL(a + 0.02, b - 0.02, v1 - ins * 0.45 - 0.001, z + mh * 0.32, z + mh * 0.68, PAL.glass, true);
        }
        const m = Math.max(2, Math.round((v1 - v0) * 3));
        for (let i = 0; i < m; i++) {
          const a = v1 - (v1 - v0) * (i + 0.35) / m, b = v1 - (v1 - v0) * (i + 0.65) / m;
          this.qR(u1 - ins * 0.45, a, b, z + mh * 0.25, z + mh * 0.75, '#efe9da');
          this.qR(u1 - ins * 0.45 - 0.001, a - 0.02, b + 0.02, z + mh * 0.32, z + mh * 0.68, PAL.glass, true);
        }
      }
      // cheminées
      this.box(a0 + 0.05, b0 + 0.05, a0 + 0.13, b0 + 0.12, zt, 4, '#c9b8a0', { stroke: 'rgba(0,0,0,0.3)' });
      this.box(a1 - 0.14, b0 + 0.05, a1 - 0.06, b0 + 0.12, zt, 4, '#c9b8a0', { stroke: 'rgba(0,0,0,0.3)' });
    }
    cyl(cu, cv, r, z0, h, col, o = {}) {
      const [cx, cy] = this.P(cu, cv, z0), c = this.ctx;
      const rx = r * TW / Math.SQRT2, ry = r * TH / Math.SQRT2;
      const g = c.createLinearGradient(cx - rx, 0, cx + rx, 0);
      g.addColorStop(0, shade(col, 0.62)); g.addColorStop(0.65, shade(col, 0.98)); g.addColorStop(1, shade(col, 0.8));
      c.beginPath();
      c.moveTo(cx - rx, cy - h); c.lineTo(cx - rx, cy);
      c.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
      c.lineTo(cx + rx, cy - h);
      c.ellipse(cx, cy - h, rx, ry, 0, 0, Math.PI, true);
      c.closePath();
      c.fillStyle = g; c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 0.6; c.stroke();
      if (o.bands) for (const [za, zb, bc] of o.bands) {
        c.beginPath();
        c.moveTo(cx - rx, cy - za); c.ellipse(cx, cy - za, rx, ry, 0, Math.PI, 0, true);
        c.lineTo(cx + rx, cy - zb); c.ellipse(cx, cy - zb, rx, ry, 0, 0, Math.PI, false);
        c.closePath(); c.fillStyle = bc; c.fill();
      }
      c.beginPath(); c.ellipse(cx, cy - h, rx, ry, 0, 0, Math.PI * 2);
      c.fillStyle = o.top || shade(col, 1.1); c.fill(); c.stroke();
      if (o.hole) {
        c.beginPath(); c.ellipse(cx, cy - h, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
        c.fillStyle = o.hole; c.fill();
      }
      return [cx, cy - h];
    }
    dome(cu, cv, r, z, col) {
      const [cx, cy] = this.P(cu, cv, z), c = this.ctx;
      const rx = r * TW / Math.SQRT2, ry = r * TH / Math.SQRT2;
      const g = c.createRadialGradient(cx + rx * 0.3, cy - rx * 0.6, 1, cx, cy, rx * 1.2);
      g.addColorStop(0, shade(col, 1.25)); g.addColorStop(1, shade(col, 0.7));
      c.beginPath();
      c.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
      c.ellipse(cx, cy, rx, rx * 0.95, 0, 0, Math.PI, true);
      c.closePath(); c.fillStyle = g; c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 0.6; c.stroke();
      return [cx, cy - rx * 0.95];
    }
    ellipseFlat(cu, cv, r, z, fill, stroke, sx = 1, sy = 1) {
      const [cx, cy] = this.P(cu, cv, z), c = this.ctx;
      c.beginPath();
      c.ellipse(cx, cy, r * TW / Math.SQRT2 * sx, r * TH / Math.SQRT2 * sy, 0, 0, Math.PI * 2);
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (stroke) { c.strokeStyle = stroke; c.lineWidth = 0.8; c.stroke(); }
    }
    tree(u, v, s, kind, col) {
      const [x, y] = this.P(u, v, 0), c = this.ctx;
      c.fillStyle = 'rgba(20,40,10,0.22)';
      c.beginPath(); c.ellipse(x + 2.2 * s, y + 0.5, 6.5 * s, 3.2 * s, 0, 0, Math.PI * 2); c.fill();
      if (kind === 1) {
        c.fillStyle = '#5b3d26'; c.fillRect(x - 0.8 * s, y - 4 * s, 1.6 * s, 4 * s);
        const tiers = [[3.5, 6.5, 9], [9, 5.2, 8], [14, 3.8, 7.5]];
        for (const [b, w, hh] of tiers) {
          c.beginPath(); c.moveTo(x - w * s, y - b * s); c.lineTo(x + w * s, y - b * s); c.lineTo(x, y - (b + hh) * s); c.closePath();
          c.fillStyle = PAL.pine; c.fill();
          c.beginPath(); c.moveTo(x, y - b * s); c.lineTo(x + w * s, y - b * s); c.lineTo(x, y - (b + hh) * s); c.closePath();
          c.fillStyle = '#3d8549'; c.fill();
        }
      } else {
        c.fillStyle = '#6b4a2f'; c.fillRect(x - 0.9 * s, y - 7 * s, 1.8 * s, 7 * s);
        const col2 = col || PAL.leaf[0];
        c.fillStyle = shade(col2, 0.78);
        c.beginPath(); c.arc(x, y - 11 * s, 6.5 * s, 0, Math.PI * 2); c.fill();
        c.fillStyle = col2;
        c.beginPath(); c.arc(x + 1 * s, y - 12.5 * s, 5.2 * s, 0, Math.PI * 2); c.fill();
        c.fillStyle = shade(col2, 1.18);
        c.beginPath(); c.arc(x + 2.4 * s, y - 14 * s, 2.8 * s, 0, Math.PI * 2); c.fill();
      }
    }
    car(u, v, axis, col) {
      const w = 0.09, l = 0.2;
      if (axis === 'u') this.box(u - l / 2, v - w / 2, u + l / 2, v + w / 2, 0, 3.2, col, { stroke: 'rgba(0,0,0,0.35)' });
      else this.box(u - w / 2, v - l / 2, u + w / 2, v + l / 2, 0, 3.2, col, { stroke: 'rgba(0,0,0,0.35)' });
    }
    flag(u, v, z, h, cols) {
      const [x, y] = this.P(u, v, z), c = this.ctx;
      c.strokeStyle = '#ddd'; c.lineWidth = 0.7;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - h); c.stroke();
      const fw = 7 / cols.length;
      cols.forEach((col, i) => { c.fillStyle = col; c.fillRect(x + i * fw, y - h, fw, 4.5); });
    }
  }

  function def(key, N, h, draw) { DEFS[key] = { N, h, draw }; }

  /* ---------- Zones : résidentiel ---------- */
  function house(p, r, u0, v0, u1, v1, h, floors) {
    const wall = pick(r, PAL.walls), roof = pick(r, PAL.roofs);
    const alongU = (u1 - u0) >= (v1 - v0);
    p.box(u0, v0, u1, v1, 0, h, wall);
    const fh = h / floors;
    p.windows(u0, v0, u1, v1, 0, floors, fh, { density: 3.4, w: 0.42, h: 0.5 });
    p.qL(u0 + (u1 - u0) * 0.42, u0 + (u1 - u0) * 0.58, v1, 0, Math.min(6, fh * 0.75), '#6b4a34');
    if (alongU) p.gableU(u0, v0, u1, v1, h, 6 + (v1 - v0) * 4, roof, wall);
    else p.gableV(u0, v0, u1, v1, h, 6 + (u1 - u0) * 4, roof, wall);
  }

  def('R1', 1, 38, (p, r) => {
    p.lot(PAL.lawn);
    p.flat(0.44, 0.72, 0.56, 0.97, 0, '#d9cfb3');
    // haie
    p.box(0.06, 0.06, 0.94, 0.12, 0, 2.2, '#4e8f3a', { stroke: null });
    if (r() < 0.5) house(p, r, 0.2, 0.28, 0.8, 0.72, 10, 1);
    else house(p, r, 0.28, 0.2, 0.72, 0.78, 10, 1);
    p.tree(0.86, 0.2, 0.55, r() < 0.3 ? 1 : 0, pick(r, PAL.leaf));
  });
  def('R2', 1, 48, (p, r) => {
    p.lot(PAL.lawn);
    p.flat(0.06, 0.82, 0.94, 0.97, 0, '#d9cfb3');
    if (r() < 0.5) house(p, r, 0.12, 0.2, 0.88, 0.76, 18, 2);
    else {
      house(p, r, 0.12, 0.15, 0.5, 0.78, 17, 2);
      house(p, r, 0.52, 0.15, 0.9, 0.78, 17, 2);
    }
    p.tree(0.9, 0.1, 0.45, 0, pick(r, PAL.leaf));
  });
  def('R3', 1, 54, (p, r) => {
    p.lot(PAL.paved);
    const stone = r() < 0.7 ? PAL.stone : pick(r, PAL.walls);
    const u0 = 0.1, v0 = 0.1, u1 = 0.9, v1 = 0.9;
    p.box(u0, v0, u1, v1, 0, 30, stone);
    p.band(u0, v0, u1, v1, 0, 8, '#cfc2a6');
    p.windows(u0, v0, u1, v1, 0, 1, 8, { density: 3, w: 0.55, h: 0.7, color: '#5b4a3b' });
    p.windows(u0, v0, u1, v1, 8, 3, 7.3, { density: 4, w: 0.42, h: 0.62 });
    p.band(u0 - 0.005, v0, u1, v1 + 0.005, 15.5, 16.4, '#3e4247');
    p.band(u0 - 0.005, v0, u1, v1 + 0.005, 28.9, 30, '#d8ccb2');
    p.mansard(u0, v0, u1, v1, 30, 9, 0.1, PAL.zinc);
  });
  def('R4', 1, 76, (p, r) => {
    p.lot(PAL.paved);
    const kind = r();
    if (kind < 0.5) { // grand haussmannien
      const u0 = 0.06, v0 = 0.06, u1 = 0.94, v1 = 0.94;
      p.box(u0, v0, u1, v1, 0, 46, PAL.stone);
      p.band(u0, v0, u1, v1, 0, 9, '#cdbf9f');
      p.windows(u0, v0, u1, v1, 0, 1, 9, { density: 3, w: 0.6, h: 0.72, color: '#5b4a3b' });
      p.windows(u0, v0, u1, v1, 9, 5, 7.3, { density: 4.5, w: 0.42, h: 0.62 });
      p.band(u0 - 0.004, v0, u1, v1 + 0.004, 16.2, 17.1, '#3e4247');
      p.band(u0 - 0.004, v0, u1, v1 + 0.004, 38, 38.9, '#3e4247');
      p.mansard(u0, v0, u1, v1, 46, 10, 0.1, PAL.zinc);
    } else if (kind < 0.8) { // brique moderne
      const col = pick(r, PAL.brick);
      const u0 = 0.08, v0 = 0.08, u1 = 0.92, v1 = 0.92;
      p.box(u0, v0, u1, v1, 0, 52, col);
      p.windows(u0, v0, u1, v1, 0, 7, 7.4, { density: 4, w: 0.5, h: 0.6 });
      for (let f = 1; f < 7; f++) p.band(u0 - 0.02, v0, u1, v1 + 0.02, f * 7.4, f * 7.4 + 0.9, '#d8d2c6');
      p.box(u0, v0, u1, v1, 52, 2, shade(col, 0.9));
      p.box(0.5, 0.2, 0.7, 0.4, 54, 5, '#a8a8a0');
    } else { // barre des années 70
      const accent = pick(r, ['#e0a030', '#d0603a', '#4a9fd0', '#68b04a']);
      const u0 = 0.06, v0 = 0.22, u1 = 0.94, v1 = 0.78;
      p.box(u0, v0, u1, v1, 0, 50, '#e6e3dc');
      p.windows(u0, v0, u1, v1, 0, 8, 6.2, { density: 5, w: 0.55, h: 0.6 });
      for (let f = 1; f < 8; f++) p.qL(u0, u1, v1 + 0.005, f * 6.2 - 0.6, f * 6.2 + 0.8, accent);
      p.box(0.1, 0.3, 0.3, 0.5, 50, 4, '#bdb8ae');
    }
  });
  def('R5', 1, 128, (p, r) => {
    p.lot(PAL.paved);
    p.box(0.05, 0.05, 0.95, 0.95, 0, 9, '#d6d1c6');
    p.windows(0.05, 0.05, 0.95, 0.95, 0, 1, 9, { density: 3, w: 0.7, h: 0.7, color: '#6d8aa3' });
    const kind = r();
    if (kind < 0.55) {
      const col = pick(r, ['#eceae4', '#e1e6ea', '#efe5d6']);
      const acc = pick(r, ['#3c78b4', '#d9663a', '#2f9a7a', '#c4a032']);
      const u0 = 0.17, v0 = 0.17, u1 = 0.83, v1 = 0.83;
      p.box(u0, v0, u1, v1, 9, 98, col);
      p.windows(u0, v0, u1, v1, 9, 15, 6.5, { density: 4.5, w: 0.55, h: 0.6 });
      for (let f = 1; f < 15; f += 2) p.qL(u0 + 0.05, u0 + 0.24, v1 + 0.003, 9 + f * 6.5 - 0.4, 9 + f * 6.5 + 1.3, acc);
      p.box(u0 + 0.1, v0 + 0.1, u1 - 0.2, v1 - 0.2, 107, 8, shade(col, 0.92));
    } else {
      const col = pick(r, ['#7aa6c8', '#86b4b0', '#9aa9bb']);
      const u0 = 0.15, v0 = 0.15, u1 = 0.85, v1 = 0.85;
      p.box(u0, v0, u1, v1, 9, 70, col);
      p.glass(u0, v0, u1, v1, 9, 11, 6.4, col, 3.5);
      p.box(0.25, 0.25, 0.75, 0.75, 79, 32, col);
      p.glass(0.25, 0.25, 0.75, 0.75, 79, 5, 6.4, col, 3.5);
      p.flat(0.27, 0.27, 0.73, 0.73, 111.2, '#6fa85a');
      p.tree(0.42, 0.42, 0.35, 0, PAL.leaf[1]);
    }
  });

  /* ---------- Zones : commercial ---------- */
  function awning(p, u0, u1, v, z, col) {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = u0 + (u1 - u0) * i / n, b = u0 + (u1 - u0) * (i + 1) / n;
      p.poly([p.P(a, v, z), p.P(b, v, z), p.P(b, v + 0.12, z - 3), p.P(a, v + 0.12, z - 3)], i % 2 ? '#f5f0e6' : col, 'rgba(0,0,0,0.15)', 0.4);
    }
  }
  def('C1', 1, 36, (p, r) => {
    p.lot(PAL.paved);
    const wall = pick(r, PAL.walls), col = pick(r, PAL.awning);
    p.box(0.16, 0.16, 0.84, 0.78, 0, 12, wall);
    p.qL(0.22, 0.78, 0.78, 1.5, 8, '#7fb2d4', true);
    p.qR(0.84, 0.72, 0.24, 1.5, 8, '#86b8d8', true);
    awning(p, 0.18, 0.82, 0.78, 9, col);
    p.box(0.16, 0.16, 0.84, 0.78, 12, 1.5, shade(wall, 0.9));
    p.box(0.3, 0.3, 0.7, 0.36, 13.5, 4, col);
  });
  def('C2', 1, 46, (p, r) => {
    p.lot(PAL.paved);
    const wall = pick(r, PAL.walls), col = pick(r, PAL.awning);
    p.box(0.1, 0.1, 0.9, 0.84, 0, 21, wall);
    p.qL(0.15, 0.85, 0.84, 1.5, 8, '#7fb2d4', true);
    p.qR(0.9, 0.79, 0.15, 1.5, 8, '#86b8d8', true);
    awning(p, 0.12, 0.88, 0.84, 9.5, col);
    p.windows(0.1, 0.1, 0.9, 0.84, 10, 1, 10, { density: 3.5, w: 0.5, h: 0.6 });
    p.box(0.1, 0.1, 0.9, 0.84, 21, 1.5, shade(wall, 0.88));
    p.box(0.2, 0.2, 0.42, 0.4, 22.5, 4, '#a9aaa4');
    p.box(0.55, 0.25, 0.75, 0.38, 22.5, 3, '#b8b8b0');
  });
  def('C3', 1, 56, (p, r) => {
    p.lot(PAL.paved);
    const col = pick(r, PAL.office), wall = pick(r, ['#d9d6cf', '#c9ced3', '#e3ddd0']);
    p.box(0.08, 0.08, 0.92, 0.92, 0, 34, wall);
    p.glass(0.08, 0.08, 0.92, 0.92, 0, 4, 8.2, col, 3);
    p.box(0.08, 0.08, 0.92, 0.92, 34, 1.5, shade(wall, 0.9));
    p.box(0.3, 0.3, 0.6, 0.55, 35.5, 5, '#a6a7a3');
  });
  def('C4', 1, 86, (p, r) => {
    p.lot(PAL.paved);
    const col = pick(r, PAL.office);
    p.box(0.08, 0.08, 0.92, 0.92, 0, 64, col);
    p.glass(0.08, 0.08, 0.92, 0.92, 0, 8, 7.8, col, 4, 0.75);
    for (let i = 1; i < 4; i++) {
      p.line(p.P(0.08 + 0.84 * i / 4, 0.92, 0), p.P(0.08 + 0.84 * i / 4, 0.92, 64), 'rgba(255,255,255,0.25)', 0.6);
      p.line(p.P(0.92, 0.92 - 0.84 * i / 4, 0), p.P(0.92, 0.92 - 0.84 * i / 4, 64), 'rgba(255,255,255,0.3)', 0.6);
    }
    p.box(0.08, 0.08, 0.92, 0.92, 64, 2, shade(col, 0.75));
    p.box(0.25, 0.25, 0.65, 0.6, 66, 7, '#9fa3a6');
  });
  def('C5', 1, 170, (p, r) => {
    p.lot(PAL.paved);
    const col = pick(r, PAL.office), kind = r();
    p.box(0.05, 0.05, 0.95, 0.95, 0, 30, col);
    p.glass(0.05, 0.05, 0.95, 0.95, 0, 4, 7.5, col, 4, 0.75);
    p.box(0.14, 0.14, 0.86, 0.86, 30, 56, col);
    p.glass(0.14, 0.14, 0.86, 0.86, 30, 7, 8, col, 4, 0.75);
    if (kind < 0.5) {
      p.box(0.24, 0.24, 0.76, 0.76, 86, 48, col);
      p.glass(0.24, 0.24, 0.76, 0.76, 86, 6, 8, col, 4, 0.75);
      p.box(0.34, 0.34, 0.66, 0.66, 134, 10, shade(col, 0.8));
      const [x, y] = p.P(0.5, 0.5, 144);
      p.line([x, y], [x, y - 22], '#d8d8d8', 1.1);
      p.anims.push({ kind: 'beacon', x, y: y - 22 });
    } else {
      p.box(0.22, 0.22, 0.78, 0.78, 86, 62, col);
      p.glass(0.22, 0.22, 0.78, 0.78, 86, 8, 7.6, col, 4, 0.75);
      p.poly([p.P(0.22, 0.78, 148), p.P(0.78, 0.78, 148), p.P(0.5, 0.5, 162)], shade(col, 0.7), 'rgba(0,0,0,0.25)');
      p.poly([p.P(0.78, 0.78, 148), p.P(0.78, 0.22, 148), p.P(0.5, 0.5, 162)], shade(col, 0.95), 'rgba(0,0,0,0.25)');
    }
  });

  /* ---------- Zones : industriel ---------- */
  function crates(p, r, n) {
    for (let i = 0; i < n; i++) {
      const u = 0.12 + r() * 0.2, v = 0.7 + r() * 0.15;
      p.box(u, v, u + 0.08, v + 0.08, 0, 2.5, pick(r, ['#a77a4a', '#8a8f96', '#6f8a5a']), { stroke: 'rgba(0,0,0,0.3)' });
    }
  }
  def('I1', 1, 34, (p, r) => {
    p.lot('#b3ab9b');
    const col = pick(r, ['#9ba6ad', '#a7a08c', '#8fa1b0']);
    p.box(0.18, 0.12, 0.88, 0.62, 0, 11, col);
    p.qL(0.4, 0.66, 0.62, 0, 8, '#6d737a');
    for (let i = 0; i < 4; i++) p.qL(0.4, 0.66, 0.62 + 0.001, 1.5 + i * 1.6, 2.1 + i * 1.6, '#80878e');
    p.gableU(0.18, 0.12, 0.88, 0.62, 11, 4, '#7d8790', col);
    crates(p, r, 3);
  });
  def('I2', 1, 38, (p, r) => {
    p.lot('#b0a898');
    const col = pick(r, ['#b9b2a0', '#a9b2b8', '#c0ae8e']);
    p.box(0.08, 0.08, 0.92, 0.82, 0, 14, col);
    for (let i = 0; i < 3; i++) p.qL(0.18 + i * 0.25, 0.36 + i * 0.25, 0.82, 0, 9, '#6f757c');
    const n = 4, roof = '#8a949c';
    for (let i = 0; i < n; i++) {
      const a = 0.08 + 0.84 * i / n, b = 0.08 + 0.84 * (i + 1) / n;
      p.poly([p.P(a, 0.08, 14), p.P(a, 0.82, 14), p.P(b, 0.82, 20), p.P(b, 0.08, 20)], shade(roof, 1.05), 'rgba(0,0,0,0.3)');
      p.poly([p.P(b, 0.82, 14), p.P(b, 0.08, 14), p.P(b, 0.08, 20), p.P(b, 0.82, 20)], '#9cc0d8', 'rgba(0,0,0,0.3)');
      p.poly([p.P(a, 0.82, 14), p.P(b, 0.82, 14), p.P(b, 0.82, 20)], shade(col, 0.72), 'rgba(0,0,0,0.3)');
    }
  });
  def('I3', 1, 64, (p, r) => {
    p.lot('#aaa292');
    const col = pick(r, PAL.brick);
    p.box(0.08, 0.3, 0.78, 0.9, 0, 17, col);
    p.windows(0.08, 0.3, 0.78, 0.9, 4, 1, 10, { density: 4, w: 0.6, h: 0.6, color: '#5a6f80' });
    p.gableU(0.08, 0.3, 0.78, 0.9, 17, 5, '#6d6560', col);
    const top = p.cyl(0.8, 0.2, 0.08, 0, 46, '#c9c2b8', { bands: [[38, 41, '#c8432f'], [43, 46, '#c8432f']], hole: '#2b2b2b' });
    p.emit.push({ x: top[0], y: top[1], kind: 'smoke' });
    p.cyl(0.88, 0.62, 0.1, 0, 12, '#9aa3a8');
  });
  def('I4', 1, 72, (p, r) => {
    p.lot('#a59d8d');
    p.box(0.05, 0.35, 0.65, 0.95, 0, 22, '#8f969c');
    p.glass(0.05, 0.35, 0.65, 0.95, 4, 2, 8, '#6c8296', 3);
    p.box(0.05, 0.35, 0.65, 0.95, 22, 2, '#7a8086');
    p.cyl(0.8, 0.78, 0.13, 0, 18, '#d8d4cc');
    p.cyl(0.25, 0.18, 0.1, 0, 14, '#c6b07a');
    const t1 = p.cyl(0.62, 0.16, 0.07, 0, 52, '#bdb6aa', { bands: [[46, 49, '#c8432f']], hole: '#2b2b2b' });
    const t2 = p.cyl(0.84, 0.36, 0.07, 0, 44, '#bdb6aa', { bands: [[38, 41, '#c8432f']], hole: '#2b2b2b' });
    p.emit.push({ x: t1[0], y: t1[1], kind: 'smoke' }, { x: t2[0], y: t2[1], kind: 'smoke' });
  });

  /* ---------- Services ---------- */
  def('wind', 1, 72, (p) => {
    p.lot(PAL.lawn, 0.25);
    const [hx, hy] = p.cyl(0.5, 0.5, 0.05, 0, 54, '#f2f2f0');
    p.box(0.44, 0.44, 0.6, 0.56, 53, 4, '#e8e8e4');
    p.anims.push({ kind: 'blades', x: hx + 3, y: hy - 1.5, r: 18 });
  });
  def('coal', 3, 120, (p, r) => {
    p.lot('#9d9585');
    p.ellipseFlat(2.25, 2.3, 0.5, 0, '#2c2a28', null, 1.1, 1.1);
    p.ellipseFlat(2.22, 2.26, 0.34, 2.5, '#3a3735');
    p.box(0.25, 0.35, 1.85, 2.65, 0, 26, '#8d8782');
    p.windows(0.25, 0.35, 1.85, 2.65, 6, 2, 9, { density: 3, w: 0.5, h: 0.5, color: '#4e5b66' });
    p.gableU(0.25, 0.35, 1.85, 2.65, 26, 8, '#5e5955', '#8d8782');
    p.box(1.9, 1.75, 2.7, 2.0, 0, 14, '#7a756f');
    const a = p.cyl(2.3, 0.55, 0.17, 0, 84, '#cfc9bf', { bands: [[70, 75, '#c8432f'], [79, 84, '#c8432f']], hole: '#262626' });
    const b = p.cyl(2.3, 1.3, 0.17, 0, 84, '#cfc9bf', { bands: [[70, 75, '#c8432f'], [79, 84, '#c8432f']], hole: '#262626' });
    p.emit.push({ x: a[0], y: a[1], kind: 'bigsmoke' }, { x: b[0], y: b[1], kind: 'bigsmoke' });
  });
  def('gas', 2, 66, (p) => {
    p.lot('#b6b0a2');
    p.box(0.2, 0.9, 1.2, 1.8, 0, 18, '#c9ccce');
    p.windows(0.2, 0.9, 1.2, 1.8, 3, 1, 10, { density: 3, w: 0.5, h: 0.6, color: '#536878' });
    p.cyl(0.6, 0.45, 0.32, 0, 20, '#e6e2d8', { bands: [[8, 9.5, '#3d7fc0']] });
    p.cyl(1.4, 0.45, 0.32, 0, 20, '#e6e2d8', { bands: [[8, 9.5, '#3d7fc0']] });
    const t = p.cyl(1.55, 1.4, 0.09, 0, 46, '#c3bdb2', { bands: [[40, 43, '#c8432f']], hole: '#2b2b2b' });
    p.emit.push({ x: t[0], y: t[1], kind: 'smoke' });
  });
  def('solar', 3, 30, (p) => {
    p.lot('#8cbf62');
    for (let i = 0; i < 6; i++) {
      const v = 0.3 + i * 0.42;
      p.poly([p.P(0.25, v, 8), p.P(2.75, v, 8), p.P(2.75, v + 0.3, 3), p.P(0.25, v + 0.3, 3)], '#2a4a7e', 'rgba(255,255,255,0.35)', 0.5);
      for (let k = 1; k < 8; k++) p.line(p.P(0.25 + 2.5 * k / 8, v, 8), p.P(0.25 + 2.5 * k / 8, v + 0.3, 3), 'rgba(160,200,255,0.4)', 0.4);
      p.poly([p.P(2.75, v + 0.3, 3), p.P(2.75, v, 8), p.P(2.75, v, 0), p.P(2.75, v + 0.3, 0)], '#7d8388');
    }
  });
  def('nuclear', 3, 110, (p) => {
    p.lot('#c2bdb2');
    p.box(1.65, 1.75, 2.75, 2.75, 0, 16, '#dedbd4');
    p.windows(1.65, 1.75, 2.75, 2.75, 3, 1, 9, { density: 3, w: 0.5, h: 0.5, color: '#566a7a' });
    p.cyl(0.85, 2.2, 0.42, 0, 20, '#e8e6e0');
    p.dome(0.85, 2.2, 0.42, 20, '#e8e6e0');
    for (const [cu, cv] of [[0.9, 0.9], [2.1, 0.75]]) {
      const [cx, cy] = p.P(cu, cv, 0), c = p.ctx, h = 78;
      const rb = 0.58 * TW / Math.SQRT2, rw = 0.42 * TW / Math.SQRT2, rt = 0.46 * TW / Math.SQRT2;
      const k = TH / TW;
      const g = c.createLinearGradient(cx - rb, 0, cx + rb, 0);
      g.addColorStop(0, '#9c9a94'); g.addColorStop(0.65, '#ecebe6'); g.addColorStop(1, '#c4c2bc');
      c.beginPath();
      c.moveTo(cx - rt, cy - h);
      c.quadraticCurveTo(cx - rw * 0.92, cy - h * 0.55, cx - rb, cy);
      c.ellipse(cx, cy, rb, rb * k, 0, Math.PI, 0, true);
      c.quadraticCurveTo(cx + rw * 0.92, cy - h * 0.55, cx + rt, cy - h);
      c.ellipse(cx, cy - h, rt, rt * k, 0, 0, Math.PI, true);
      c.closePath(); c.fillStyle = g; c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 0.6; c.stroke();
      c.beginPath(); c.ellipse(cx, cy - h, rt, rt * k, 0, 0, Math.PI * 2); c.fillStyle = '#d9d7d0'; c.fill(); c.stroke();
      c.beginPath(); c.ellipse(cx, cy - h, rt * 0.85, rt * k * 0.85, 0, 0, Math.PI * 2); c.fillStyle = '#55524d'; c.fill();
      p.emit.push({ x: cx, y: cy - h, kind: 'steam' });
    }
  });
  def('pump', 1, 34, (p) => {
    p.lot(PAL.paved);
    p.box(0.15, 0.4, 0.6, 0.85, 0, 10, '#c7b59a');
    p.gableU(0.15, 0.4, 0.6, 0.85, 10, 4, '#8d5b44', '#c7b59a');
    p.cyl(0.7, 0.3, 0.18, 0, 12, '#5d9fd6', { bands: [[4, 5, '#2f6faa']] });
    p.box(0.6, 0.55, 0.95, 0.62, 0, 2.5, '#6f8fae');
  });
  def('tower', 1, 64, (p) => {
    p.lot(PAL.lawn, 0.15);
    p.cyl(0.5, 0.5, 0.09, 0, 36, '#e7e1d6');
    p.cyl(0.5, 0.5, 0.17, 30, 6, '#ece6da');
    p.cyl(0.5, 0.5, 0.3, 36, 14, '#efe9de', { bands: [[42, 43.5, '#4a8fd0']] });
    p.dome(0.5, 0.5, 0.3, 50, '#e2dccf');
  });
  def('police', 2, 50, (p) => {
    p.lot(PAL.paved);
    p.flat(1.1, 1.2, 1.9, 1.95, 0, '#8f9399');
    p.box(0.25, 0.2, 1.75, 1.15, 0, 20, '#e4e9ee');
    p.windows(0.25, 0.2, 1.75, 1.15, 0, 2, 9.5, { density: 3, w: 0.5, h: 0.55 });
    p.band(0.25, 0.2, 1.75, 1.15, 16, 18.5, '#2d5fa8');
    p.box(0.25, 0.2, 1.75, 1.15, 20, 1.5, '#cdd3d9');
    p.car(1.35, 1.45, 'v', '#f2f2f2'); p.car(1.65, 1.45, 'v', '#2d5fa8');
    p.flag(0.35, 1.5, 0, 22, ['#2a4fa0', '#f5f5f5', '#d8323a']);
  });
  def('fire', 2, 56, (p) => {
    p.lot(PAL.paved);
    p.flat(0.15, 1.25, 1.85, 1.95, 0, '#9a9da2');
    p.box(0.2, 0.2, 1.6, 1.2, 0, 18, '#b8432f');
    for (let i = 0; i < 3; i++) {
      const a = 0.3 + i * 0.44, b = a + 0.34;
      p.qL(a, b, 1.2, 0, 10, '#e8e2d6');
      for (let k = 0; k < 4; k++) p.qL(a, b, 1.201, 2 + k * 2, 2.6 + k * 2, '#cfc6b6');
    }
    p.windows(0.2, 0.2, 1.6, 1.2, 11, 1, 7, { density: 3, w: 0.5, h: 0.6, noLeft: true });
    p.box(0.2, 0.2, 1.6, 1.2, 18, 1.5, '#9e3a29');
    p.box(1.25, 0.25, 1.55, 0.55, 19.5, 18, '#b8432f');
    p.box(0.45, 1.45, 0.62, 1.85, 0, 5, '#d42a20');
  });
  def('clinic', 2, 44, (p) => {
    p.lot(PAL.paved);
    p.box(0.25, 0.25, 1.75, 1.4, 0, 17, '#f2f4f6');
    p.windows(0.25, 0.25, 1.75, 1.4, 0, 2, 8.5, { density: 3.5, w: 0.5, h: 0.55, color: '#4d79a0' });
    p.band(0.25, 0.25, 1.75, 1.4, 6.5, 7.5, '#3da36a');
    p.flat(0.8, 0.65, 1.2, 0.95, 17.1, '#d8323a');
    p.flat(0.9, 0.5, 1.1, 1.1, 17.1, '#d8323a');
    p.box(1.3, 1.55, 1.5, 1.9, 0, 5, '#f5f5f5');
    p.tree(0.35, 1.75, 0.5, 0, PAL.leaf[2]);
  });
  def('hospital', 3, 82, (p) => {
    p.lot(PAL.paved);
    p.box(0.3, 1.4, 1.5, 2.7, 0, 24, '#eef0f2');
    p.windows(0.3, 1.4, 1.5, 2.7, 0, 3, 8, { density: 3.5, w: 0.55, h: 0.55, color: '#4d79a0' });
    p.box(0.3, 0.3, 2.7, 1.4, 0, 50, '#f4f5f6');
    p.windows(0.3, 0.3, 2.7, 1.4, 0, 6, 8.3, { density: 3.5, w: 0.55, h: 0.55, color: '#4d79a0' });
    p.band(0.3, 0.3, 2.7, 1.4, 0, 6, '#3d8fc8');
    p.ellipseFlat(1.5, 0.85, 0.42, 50.1, '#5f6a74');
    p.ellipseFlat(1.5, 0.85, 0.36, 50.2, null, '#f5f5f5');
    const [x, y] = p.P(1.5, 0.85, 50.2), c = p.ctx;
    c.fillStyle = '#f5f5f5'; c.font = 'bold 9px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.save(); c.translate(x, y); c.scale(1, 0.55); c.fillText('H', 0, 0); c.restore();
    p.flat(1.7, 1.7, 2.1, 2.4, 0.1, '#d8323a'); p.flat(1.55, 1.9, 2.25, 2.2, 0.1, '#d8323a');
  });
  def('school', 2, 46, (p, r) => {
    p.lot('#c3bcae');
    p.flat(1.0, 0.2, 1.85, 1.8, 0, '#9fb07a');
    p.flat(1.15, 0.4, 1.7, 1.6, 0.1, null, '#f4f4f4');
    const col = pick(r, PAL.brick);
    p.box(0.15, 0.15, 0.95, 1.85, 0, 16, col);
    p.windows(0.15, 0.15, 0.95, 1.85, 0, 2, 8, { density: 3, w: 0.55, h: 0.6 });
    p.gableV(0.15, 0.15, 0.95, 1.85, 16, 7, '#6b7785', col);
    p.flag(1.85, 1.85, 0, 24, ['#2a4fa0', '#f5f5f5', '#d8323a']);
    p.tree(1.8, 0.3, 0.6, 0, PAL.leaf[0]);
  });
  def('university', 3, 78, (p) => {
    p.lot(PAL.lawn);
    p.flat(1.35, 1.9, 1.65, 2.97, 0.1, '#dcd2b8');
    p.flat(0.1, 2.35, 2.9, 2.6, 0.1, '#dcd2b8');
    p.box(0.25, 0.25, 2.75, 1.85, 0, 24, '#ebe2cc');
    p.windows(0.25, 0.25, 2.75, 1.85, 0, 2, 11, { density: 3, w: 0.4, h: 0.6 });
    p.box(1.05, 1.85, 1.95, 2.2, 0, 2, '#d7cdb4');
    for (let i = 0; i < 6; i++) {
      const u = 1.1 + i * 0.16;
      p.cyl(u, 2.12, 0.03, 2, 20, '#f2ecdf');
    }
    p.poly([p.P(1.05, 2.2, 22), p.P(1.95, 2.2, 22), p.P(1.5, 2.2, 30)], '#e3d9c1', 'rgba(0,0,0,0.25)');
    p.box(1.05, 1.85, 1.95, 2.2, 22, 0.01, '#e3d9c1');
    p.box(0.25, 0.25, 2.75, 1.85, 24, 2, '#d9cfb6');
    p.cyl(1.5, 1.05, 0.38, 26, 10, '#e9e1cc');
    p.dome(1.5, 1.05, 0.38, 36, '#7d9ab0');
    p.tree(0.4, 2.6, 0.6, 0, PAL.leaf[1]); p.tree(2.6, 2.5, 0.6, 0, PAL.leaf[3]);
  });
  def('park', 1, 30, (p, r) => {
    p.lot(PAL.lawn);
    p.flat(0.44, 0.03, 0.56, 0.97, 0.05, '#ddd2b4');
    p.flat(0.03, 0.44, 0.97, 0.56, 0.05, '#ddd2b4');
    p.ellipseFlat(0.5, 0.5, 0.12, 0.1, '#ddd2b4');
    p.ellipseFlat(0.5, 0.5, 0.07, 0.2, '#e06a8a');
    p.tree(0.22, 0.22, 0.55, 0, pick(r, PAL.leaf));
    p.tree(0.78, 0.78, 0.5, 0, pick(r, PAL.leaf));
    p.box(0.72, 0.2, 0.86, 0.26, 0, 1.6, '#8a5a3a', { stroke: null });
  });
  def('plaza', 2, 40, (p, r) => {
    p.lot('#d8ceb6');
    for (let i = 1; i < 4; i++) {
      p.line(p.P(0.5 * i, 0.03), p.P(0.5 * i, 1.97), 'rgba(0,0,0,0.07)', 0.6);
      p.line(p.P(0.03, 0.5 * i), p.P(1.97, 0.5 * i), 'rgba(0,0,0,0.07)', 0.6);
    }
    p.cyl(1, 1, 0.38, 0, 3, '#cfc6b0', { top: '#5aa6dc' });
    p.cyl(1, 1, 0.08, 3, 5, '#e2dccb');
    p.anims.push({ kind: 'fountain', x: p.P(1, 1, 8)[0], y: p.P(1, 1, 8)[1] });
    for (const [u, v] of [[0.3, 0.3], [1.7, 0.3], [0.3, 1.7], [1.7, 1.7]]) p.tree(u, v, 0.65, 0, pick(r, PAL.leaf));
  });
  def('bigpark', 3, 40, (p, r) => {
    p.lot(PAL.lawn);
    p.ellipseFlat(1.7, 1.2, 0.75, 0.05, '#cfe3a0', null, 1.1, 1);
    p.ellipseFlat(1.7, 1.2, 0.65, 0.1, '#4a9ad8', null, 1.1, 1);
    p.ellipseFlat(1.65, 1.15, 0.35, 0.15, '#6ab4e6', null, 1.1, 1);
    p.flat(0.1, 2.2, 2.9, 2.35, 0.1, '#ddd2b4');
    p.flat(0.55, 0.1, 0.7, 2.9, 0.1, '#ddd2b4');
    p.box(0.95, 2.45, 1.35, 2.85, 0, 7, '#f3eee2');
    p.poly([p.P(0.92, 2.42, 7), p.P(1.38, 2.42, 7), p.P(1.38, 2.88, 7), p.P(0.92, 2.88, 7)], '#b55a3c');
    p.poly([p.P(0.92, 2.88, 7), p.P(1.38, 2.88, 7), p.P(1.15, 2.65, 12)], '#9a4a30');
    p.poly([p.P(1.38, 2.88, 7), p.P(1.38, 2.42, 7), p.P(1.15, 2.65, 12)], '#c06a4a');
    const spots = [[0.25, 0.3], [0.3, 1.0], [0.25, 1.7], [1.0, 0.25], [2.7, 0.3], [2.75, 2.0], [2.2, 2.75], [0.3, 2.7], [2.75, 1.2], [1.0, 1.6]];
    for (const [u, v] of spots) p.tree(u, v, 0.55 + r() * 0.2, r() < 0.3 ? 1 : 0, pick(r, PAL.leaf));
  });
  def('stadium', 3, 54, (p) => {
    p.lot(PAL.paved);
    p.cyl(1.5, 1.5, 1.32, 0, 20, '#cfcac0', { top: '#d84a3a' });
    p.ellipseFlat(1.5, 1.5, 1.08, 20, '#e8e3d8');
    p.ellipseFlat(1.5, 1.5, 0.98, 14, '#3f9a48');
    p.ellipseFlat(1.5, 1.5, 0.8, 14.1, null, 'rgba(255,255,255,0.8)');
    p.line(p.P(1.5, 0.7, 14.1), p.P(1.5, 2.3, 14.1), 'rgba(255,255,255,0.8)', 0.8);
    p.ellipseFlat(1.5, 1.5, 0.18, 14.1, null, 'rgba(255,255,255,0.8)');
    for (const [u, v] of [[0.25, 0.25], [2.75, 0.25], [0.25, 2.75], [2.75, 2.75]]) {
      const [x, y] = p.P(u, v, 0);
      p.line([x, y], [x, y - 40], '#9aa0a6', 1.2);
      p.ctx.fillStyle = '#f4f4f0'; p.ctx.fillRect(x - 3, y - 43, 6, 3);
    }
  });
  def('bus', 1, 30, (p) => {
    p.lot(PAL.paved);
    p.flat(0.08, 0.5, 0.92, 0.92, 0.05, '#7d8188');
    p.box(0.18, 0.62, 0.85, 0.82, 0, 6.5, '#f0b429', { top: '#f6f6f2' });
    p.qL(0.25, 0.8, 0.82, 3, 5.5, '#4d6f8f', true);
    p.box(0.15, 0.12, 0.8, 0.38, 9, 1.2, '#4a90d0');
    for (const [u, v] of [[0.18, 0.15], [0.77, 0.15], [0.18, 0.35], [0.77, 0.35]]) p.box(u, v, u + 0.03, v + 0.03, 0, 9, '#8a8f96', { stroke: null });
    p.box(0.25, 0.14, 0.7, 0.18, 0, 4, '#b4dcf0');
  });
  def('cityhall', 3, 96, (p) => {
    p.lot('#d6ccb4');
    p.flat(1.3, 2.2, 1.7, 2.97, 0.05, '#c9bfa6');
    p.tree(0.4, 2.55, 0.65, 0, PAL.leaf[0]); p.tree(2.6, 2.55, 0.65, 0, PAL.leaf[3]);
    p.box(0.25, 0.4, 2.75, 2.1, 0, 26, PAL.stone);
    p.windows(0.25, 0.4, 2.75, 2.1, 0, 3, 8.6, { density: 3, w: 0.42, h: 0.62 });
    p.band(0.25, 0.4, 2.75, 2.1, 8.6, 9.4, '#d1c3a3');
    p.mansard(0.25, 0.4, 2.75, 2.1, 26, 10, 0.18, PAL.zinc, false);
    p.box(1.15, 1.0, 1.85, 2.25, 0, 30, '#efe6cf');
    p.windows(1.15, 1.0, 1.85, 2.25, 0, 3, 9.5, { density: 3, w: 0.42, h: 0.6, noRight: true });
    p.box(1.25, 1.1, 1.75, 1.6, 30, 18, '#efe6cf');
    const [x, y] = p.P(1.5, 1.6, 42), c = p.ctx;
    c.beginPath(); c.arc(x - 3.2, y + 1.6, 3.2, 0, Math.PI * 2); c.fillStyle = '#f8f5ec'; c.fill(); c.strokeStyle = '#333'; c.lineWidth = 0.5; c.stroke();
    c.beginPath(); c.moveTo(x - 3.2, y + 1.6); c.lineTo(x - 3.2, y - 0.6); c.moveTo(x - 3.2, y + 1.6); c.lineTo(x - 1.8, y + 1.8); c.stroke();
    p.poly([p.P(1.25, 1.6, 48), p.P(1.75, 1.6, 48), p.P(1.5, 1.35, 58)], '#5f6e7e', 'rgba(0,0,0,0.3)');
    p.poly([p.P(1.75, 1.6, 48), p.P(1.75, 1.1, 48), p.P(1.5, 1.35, 58)], '#7a8a9a', 'rgba(0,0,0,0.3)');
    p.flag(1.5, 1.35, 58, 14, ['#2a4fa0', '#f5f5f5', '#d8323a']);
  });
  def('monument', 3, 250, (p) => {
    p.lot('#d9d1bf');
    p.cyl(1.5, 1.5, 1.1, 0, 2, '#cbc2ad', { top: '#e2dac6' });
    const tiers = [[0.55, 0, 60, '#4f7fae'], [0.42, 60, 60, '#5a8cbc'], [0.3, 120, 50, '#689ac8'], [0.18, 170, 30, '#7aaad4']];
    for (const [r, z, h, col] of tiers) {
      p.box(1.5 - r, 1.5 - r, 1.5 + r, 1.5 + r, z, h, col);
      p.glass(1.5 - r, 1.5 - r, 1.5 + r, 1.5 + r, z, Math.floor(h / 8), 8, col, 4, 0.7);
      p.box(1.5 - r - 0.03, 1.5 - r - 0.03, 1.5 + r + 0.03, 1.5 + r + 0.03, z + h - 2, 2, '#d8c27a');
    }
    const [x, y] = p.P(1.5, 1.5, 200);
    p.line([x, y], [x, y - 44], '#e8d89a', 1.6);
    p.anims.push({ kind: 'beacon', x, y: y - 44 });
  });

  // Chantier
  def('cons', 1, 54, (p) => {
    p.lot('#b8956a');
    const col = '#e0a43a';
    for (const [u, v] of [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) p.line(p.P(u, v, 0), p.P(u, v, 20), col, 1);
    for (const z of [7, 14, 20]) {
      p.line(p.P(0.2, 0.8, z), p.P(0.8, 0.8, z), col, 0.9);
      p.line(p.P(0.8, 0.8, z), p.P(0.8, 0.2, z), col, 0.9);
      p.line(p.P(0.2, 0.2, z), p.P(0.2, 0.8, z), 'rgba(224,164,58,0.6)', 0.7);
      p.line(p.P(0.2, 0.2, z), p.P(0.8, 0.2, z), 'rgba(224,164,58,0.6)', 0.7);
    }
    p.box(0.3, 0.3, 0.7, 0.7, 0, 7, '#b9b4aa');
    const base = p.P(0.25, 0.25, 0), top = p.P(0.25, 0.25, 44);
    p.line(base, top, '#f2c230', 1.4);
    p.line(top, [top[0] + 24, top[1] + 6], '#f2c230', 1.2);
    p.line(top, [top[0] - 8, top[1] - 2], '#f2c230', 1.2);
    p.ctx.fillStyle = '#555'; p.ctx.fillRect(top[0] - 10, top[1] - 3, 4, 4);
    p.line([top[0] + 18, top[1] + 4.5], [top[0] + 18, top[1] + 18], '#333', 0.5);
  });
  def('cons2', 2, 40, (p) => {
    p.lot('#b8956a');
    p.box(0.3, 0.3, 1.7, 1.7, 0, 5, '#b9b4aa');
    for (const z of [10, 20]) {
      p.line(p.P(0.25, 1.75, z), p.P(1.75, 1.75, z), '#e0a43a', 1);
      p.line(p.P(1.75, 1.75, z), p.P(1.75, 0.25, z), '#e0a43a', 1);
    }
    for (const [u, v] of [[0.25, 1.75], [1.75, 1.75], [1.75, 0.25]]) p.line(p.P(u, v, 0), p.P(u, v, 20), '#e0a43a', 1);
  });

  // Arbres (objet), densité 1..3, 3 variantes
  for (let d = 1; d <= 3; d++) for (let vr = 0; vr < 4; vr++) {
    def(`tree${d}_${vr}`, 1, 30, (p, r) => {
      const n = d === 1 ? 1 : d === 2 ? 2 + (r() < 0.5 ? 1 : 0) : 4 + (r() < 0.5 ? 1 : 0);
      const pts = [];
      for (let i = 0; i < n; i++) pts.push([0.2 + r() * 0.6, 0.2 + r() * 0.6]);
      pts.sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));
      for (const [u, v] of pts) p.tree(u, v, (d === 3 ? 0.6 : 0.7) + r() * 0.25, r() < 0.3 ? 1 : 0, pick(r, PAL.leaf));
    });
  }
  // Poteau électrique (centré ou dans un coin s'il est sur une route)
  def('pole0', 1, 34, (p) => {
    const [x, y] = p.P(0.5, 0.5, 0);
    p.ctx.fillStyle = 'rgba(0,0,0,0.2)'; p.ctx.beginPath(); p.ctx.ellipse(x + 2, y, 3, 1.5, 0, 0, 7); p.ctx.fill();
    p.box(0.47, 0.47, 0.53, 0.53, 0, 24, '#7a5a3a', { stroke: null });
    p.box(0.3, 0.47, 0.7, 0.53, 21, 1.4, '#6a4a2c', { stroke: null });
    p.box(0.47, 0.3, 0.53, 0.7, 21, 1.4, '#6a4a2c', { stroke: null });
  });
  def('pole1', 1, 34, (p) => {
    p.box(0.08, 0.08, 0.14, 0.14, 0, 24, '#7a5a3a', { stroke: null });
    p.box(0.02, 0.08, 0.2, 0.14, 21, 1.4, '#6a4a2c', { stroke: null });
  });

  /* ---------- Rendu d'un sprite ---------- */
  function build(key) {
    // clés : "R3:2" (zone+niveau:variante), "coal", "tree2_1", ...
    const [base, variant] = key.split(':');
    const d = DEFS[base];
    if (!d) return null;
    const N = d.N, w = N * TW, h = N * TH + d.h;
    const [c, ctx] = newCanvas(w, h);
    const p = new Painter(ctx, N, d.h);
    const r = mulberry32(strSeed(key) + (variant | 0) * 977);
    d.draw(p, r);
    const bottomY = d.h + N * TH;
    return {
      canvas: c, N, w, h,
      wins: p.wins,
      emit: p.emit.map(e => ({ dx: e.x - p.ox, dy: e.y - bottomY, kind: e.kind })),
      anims: p.anims.map(a => ({ ...a, dx: a.x - p.ox, dy: a.y - bottomY })),
      night: null, ruined: null, seed: strSeed(key),
    };
  }

  function get(key) {
    let s = cache.get(key);
    if (s === undefined) { s = build(key); cache.set(key, s); }
    return s;
  }

  // Variante de nuit : assombrie, fenêtres allumées au hasard
  function night(s) {
    if (s.night) return s.night;
    const c = document.createElement('canvas');
    c.width = s.canvas.width; c.height = s.canvas.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(s.canvas, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(14,20,52,0.66)';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.scale(SS, SS);
    const r = mulberry32(s.seed ^ 0x5bd1e995);
    for (const q of s.wins) {
      if (r() > 0.58) continue;
      ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]);
      for (let i = 1; i < 4; i++) ctx.lineTo(q[i][0], q[i][1]);
      ctx.closePath();
      ctx.fillStyle = r() < 0.75 ? '#ffd27a' : '#fff0c8';
      ctx.fill();
    }
    s.night = c;
    return c;
  }

  // Variante abandonnée : désaturée et assombrie
  function ruined(s) {
    if (s.ruined) return s.ruined;
    const c = document.createElement('canvas');
    c.width = s.canvas.width; c.height = s.canvas.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(s.canvas, 0, 0);
    try {
      const im = ctx.getImageData(0, 0, c.width, c.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) {
        const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11);
        d[i] = (l * 0.85 + d[i] * 0.15) * 0.72 + 12;
        d[i + 1] = (l * 0.85 + d[i + 1] * 0.15) * 0.7 + 8;
        d[i + 2] = (l * 0.85 + d[i + 2] * 0.15) * 0.66 + 4;
      }
      ctx.putImageData(im, 0, 0);
    } catch (e) { /* canvas protégé : on garde tel quel */ }
    s.ruined = c;
    return c;
  }

  // Variante simplement assombrie (arbres, poteaux, bâtiments abandonnés la nuit)
  const darkCache = new WeakMap();
  function dark(canvas) {
    let d = darkCache.get(canvas);
    if (d) return d;
    d = document.createElement('canvas');
    d.width = canvas.width; d.height = canvas.height;
    const ctx = d.getContext('2d');
    ctx.drawImage(canvas, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(14,20,52,0.62)';
    ctx.fillRect(0, 0, d.width, d.height);
    darkCache.set(canvas, d);
    return d;
  }

  // Niveaux de détail réduits (vue lointaine) : 1 = moitié, 2 = quart
  const mipCache = new WeakMap();
  function mip(canvas, lvl) {
    if (!lvl) return canvas;
    let arr = mipCache.get(canvas);
    if (!arr) { arr = []; mipCache.set(canvas, arr); }
    if (arr[lvl]) return arr[lvl];
    const src = mip(canvas, lvl - 1);
    const d = document.createElement('canvas');
    d.width = Math.max(1, Math.ceil(src.width / 2)); d.height = Math.max(1, Math.ceil(src.height / 2));
    const ctx = d.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, d.width, d.height);
    arr[lvl] = d;
    return d;
  }

  /* ---------- Sol ---------- */
  const GH = TH + WATER_DROP + 2; // hauteur des sprites de sol
  function ground(key, draw) {
    let s = cache.get(key);
    if (s) return s;
    const [c, ctx] = newCanvas(TW, GH);
    const p = new Painter(ctx, 1, 0);
    draw(p, mulberry32(strSeed(key)));
    s = { canvas: c, w: TW, h: GH };
    cache.set(key, s);
    return s;
  }
  function grassBase(p, r, col) {
    p.flat(0, 0, 1, 1, 0, col);
    for (let i = 0; i < 7; i++) {
      const [x, y] = p.P(0.1 + r() * 0.8, 0.1 + r() * 0.8, 0);
      p.ctx.fillStyle = r() < 0.5 ? 'rgba(40,90,20,0.18)' : 'rgba(255,255,200,0.16)';
      p.ctx.fillRect(x, y, 1.6, 0.9);
    }
    p.poly([p.P(0, 0), p.P(1, 0), p.P(1, 1), p.P(0, 1)], null, 'rgba(0,0,0,0.05)', 0.5);
  }
  function grass(v) { return ground('g' + v, (p, r) => grassBase(p, r, PAL.grass[v])); }
  // Rivage : bits 1:+x 2:+y 4:-x 8:-y (voisin = eau)
  function shore(mask) {
    return ground('sh' + mask, (p, r) => {
      grassBase(p, r, PAL.grass[0]);
      const b = 0.24;
      if (mask & 1) p.flat(1 - b, 0, 1, 1, 0, PAL.sand);
      if (mask & 2) p.flat(0, 1 - b, 1, 1, 0, PAL.sand);
      if (mask & 4) p.flat(0, 0, b, 1, 0, PAL.sand);
      if (mask & 8) p.flat(0, 0, 1, b, 0, PAL.sand);
    });
  }
  // Eau : bits 1:-x terre, 2:-y terre ; frame 0/1 pour l'animation
  function water(mask, frame) {
    return ground('w' + mask + '_' + frame, (p, r) => {
      const D = WATER_DROP;
      if (mask & 1) p.poly([p.P(0, 0, 0), p.P(0, 1, 0), p.P(0, 1, -D), p.P(0, 0, -D)], '#b08a5e');
      if (mask & 2) p.poly([p.P(0, 0, 0), p.P(1, 0, 0), p.P(1, 0, -D), p.P(0, 0, -D)], '#8f6c47');
      p.flat(0, 0, 1, 1, -D, PAL.water);
      const rr = mulberry32(77 + frame * 13 + mask);
      for (let i = 0; i < 3; i++) {
        const u = 0.15 + rr() * 0.6, v = 0.15 + rr() * 0.6;
        p.line(p.P(u, v, -D), p.P(u + 0.18, v, -D), 'rgba(200,235,255,0.55)', 0.8);
      }
    });
  }

  // Route / avenue / pont : masque 1:+x 2:+y 4:-x 8:-y
  function road(kind, mask, bridge) {
    return ground('rd' + kind + '_' + mask + (bridge ? 'b' : ''), (p) => {
      const hw = kind === 2 ? 0.4 : 0.27, sw = kind === 2 ? 0.07 : 0.09;
      const arms = (h, col) => {
        const a = 0.5 - h, b = 0.5 + h;
        p.flat(a, a, b, b, 0, col);
        if (mask & 1) p.flat(b, a, 1, b, 0, col);
        if (mask & 2) p.flat(a, b, b, 1, 0, col);
        if (mask & 4) p.flat(0, a, a, b, 0, col);
        if (mask & 8) p.flat(a, 0, b, a, 0, col);
      };
      if (bridge) {
        const s = hw + sw;
        arms(s + 0.04, 'rgba(0,0,30,0.22)');
        arms(s, '#9a9284');
      } else arms(hw + sw, PAL.sidewalk);
      arms(hw, kind === 2 ? PAL.asphaltB : PAL.asphalt);
      const n = (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
      const mk = PAL.marking;
      if (kind === 1 && n <= 2) {
        const dash = (u0, v0, u1, v1) => p.line(p.P(u0, v0, 0), p.P(u1, v1, 0), mk, 0.7);
        if (mask & 1) { dash(0.6, 0.5, 0.72, 0.5); dash(0.84, 0.5, 0.96, 0.5); }
        if (mask & 4) { dash(0.04, 0.5, 0.16, 0.5); dash(0.28, 0.5, 0.4, 0.5); }
        if (mask & 2) { dash(0.5, 0.6, 0.5, 0.72); dash(0.5, 0.84, 0.5, 0.96); }
        if (mask & 8) { dash(0.5, 0.04, 0.5, 0.16); dash(0.5, 0.28, 0.5, 0.4); }
      }
      if (kind === 2) {
        const med = n <= 2;
        if (med) {
          if (mask & 5) p.flat((mask & 4) ? 0 : 0.47, 0.47, (mask & 1) ? 1 : 0.53, 0.53, 0, '#7ab35a');
          if (mask & 10) p.flat(0.47, (mask & 8) ? 0 : 0.47, 0.53, (mask & 2) ? 1 : 0.53, 0, '#7ab35a');
        }
        if (mask & 1) { p.line(p.P(0.95, 0.15), p.P(0.95, 0.85), mk, 0.8); }
        if (mask & 2) { p.line(p.P(0.15, 0.95), p.P(0.85, 0.95), mk, 0.8); }
      }
      if (kind === 1 && n >= 3) {
        // passages piétons
        for (let i = 0; i < 4; i++) {
          const t = 0.26 + i * 0.13;
          if (mask & 1) p.flat(0.79, t, 0.86, t + 0.07, 0, 'rgba(244,239,216,0.85)');
          if (mask & 2) p.flat(t, 0.79, t + 0.07, 0.86, 0, 'rgba(244,239,216,0.85)');
        }
      }
      if (bridge) {
        const rail = '#d9d4c8';
        if ((mask & 5) && !(mask & 10)) {
          p.box(0, 0.5 - hw - sw - 0.02, 1, 0.5 - hw - sw + 0.02, 0, 2.2, rail, { stroke: null });
          p.box(0, 0.5 + hw + sw - 0.02, 1, 0.5 + hw + sw + 0.02, 0, 2.2, rail, { stroke: null });
        } else if ((mask & 10) && !(mask & 5)) {
          p.box(0.5 - hw - sw - 0.02, 0, 0.5 - hw - sw + 0.02, 1, 0, 2.2, rail, { stroke: null });
          p.box(0.5 + hw + sw - 0.02, 0, 0.5 + hw + sw + 0.02, 1, 0, 2.2, rail, { stroke: null });
        }
      }
    });
  }
  function zoneTile(z) {
    return ground('zn' + z, (p) => {
      const col = ZONES[z].color;
      p.flat(0.06, 0.06, 0.94, 0.94, 0, col + '40');
      p.ctx.setLineDash([3, 2.5]);
      p.poly([p.P(0.08, 0.08), p.P(0.92, 0.08), p.P(0.92, 0.92), p.P(0.08, 0.92)], null, col, 1.1);
      p.ctx.setLineDash([]);
    });
  }
  function rubble() {
    return ground('rubble', (p, r) => {
      p.flat(0.04, 0.04, 0.96, 0.96, 0, '#8c8274');
      for (let i = 0; i < 9; i++) {
        const u = 0.15 + r() * 0.65, v = 0.15 + r() * 0.65, s = 0.06 + r() * 0.08;
        p.box(u, v, u + s, v + s, 0, 1 + r() * 2.5, pick(r, ['#9a8f80', '#7a7064', '#b5a58e', '#5f5850']), { stroke: 'rgba(0,0,0,0.3)' });
      }
    });
  }

  // Icône (dataURL) pour l'interface
  const iconCache = {};
  function icon(key, size = 52) {
    if (iconCache[key]) return iconCache[key];
    const s = get(key);
    if (!s) return '';
    const c = document.createElement('canvas');
    c.width = c.height = size * 2;
    const ctx = c.getContext('2d');
    const sc = Math.min((size * 2 - 6) / s.canvas.width, (size * 2 - 6) / s.canvas.height);
    const w = s.canvas.width * sc, h = s.canvas.height * sc;
    ctx.drawImage(s.canvas, (c.width - w) / 2, (c.height - h) / 2 + 2, w, h);
    return (iconCache[key] = c.toDataURL());
  }
  function groundIcon(s, size = 52) {
    const c = document.createElement('canvas');
    c.width = c.height = size * 2;
    const ctx = c.getContext('2d');
    const sc = (size * 2 - 8) / s.canvas.width;
    ctx.drawImage(s.canvas, 4, (c.height - s.canvas.height * sc) / 2, s.canvas.width * sc, s.canvas.height * sc);
    return c.toDataURL();
  }

  return { get, night, ruined, dark, mip, grass, shore, water, road, zoneTile, rubble, icon, groundIcon, GH, DEFS };
})();
