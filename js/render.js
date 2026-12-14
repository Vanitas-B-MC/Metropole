'use strict';
/* ============================================================
   Rendu isométrique sur Canvas 2D
   - passe sol (terrain, routes, zones), puis passe objets triée
     par profondeur. Les grands bâtiments sont découpés en bandes
     verticales d'une demi-case, chacune dessinée avec la case
     de façade correspondante : pas d'erreurs de superposition.
   ============================================================ */

const Render = (() => {
  let canvas, ctx, cw = 1, ch = 1, dpr = 1;
  const cam = { x: 0, y: 0, zoom: 1 };
  let time = 0, dayT = 0.36, shakeAmt = 0, nightF = 0;
  const cars = [], parts = [];
  let roadList = [], roadListAge = 99;
  let bgPattern = null;
  const visB = [];      // bâtiments visibles cette image (icônes, émetteurs)
  const seenB = new Set();
  let mm = null, mmCtx = null, mmImg = null, mmAge = 99, mmData = null;

  function init(cv, minimapCanvas) {
    canvas = cv;
    ctx = cv.getContext('2d');
    mm = minimapCanvas;
    if (mm) mmCtx = mm.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    // motif « plan d'architecte » pour le fond
    const p = document.createElement('canvas');
    p.width = p.height = 48;
    const pc = p.getContext('2d');
    pc.fillStyle = '#183c66'; pc.fillRect(0, 0, 48, 48);
    pc.strokeStyle = 'rgba(160,200,255,0.09)'; pc.lineWidth = 1;
    pc.beginPath(); pc.moveTo(0, 0.5); pc.lineTo(48, 0.5); pc.moveTo(0.5, 0); pc.lineTo(0.5, 48); pc.stroke();
    pc.strokeStyle = 'rgba(160,200,255,0.04)';
    pc.beginPath(); pc.moveTo(0, 24.5); pc.lineTo(48, 24.5); pc.moveTo(24.5, 0); pc.lineTo(24.5, 48); pc.stroke();
    bgPattern = ctx.createPattern(p, 'repeat');
  }
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = canvas.clientWidth || window.innerWidth;
    ch = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    if (mm) {
      const r = mm.getBoundingClientRect();
      mm.width = Math.round((r.width || 200) * dpr);
      mm.height = Math.round((r.height || 120) * dpr);
      mmAge = 99;
    }
  }

  /* ---------- Caméra ---------- */
  function centerOn(tx, ty) { cam.x = (tx - ty) * TW / 2; cam.y = (tx + ty) * TH / 2; }
  function screenToWorld(sx, sy) { return [(sx - cw / 2) / cam.zoom + cam.x, (sy - ch / 2) / cam.zoom + cam.y]; }
  function worldToScreen(wx, wy) { return [(wx - cam.x) * cam.zoom + cw / 2, (wy - cam.y) * cam.zoom + ch / 2]; }
  function screenToTile(sx, sy) {
    const [wx, wy] = screenToWorld(sx, sy);
    const a = wx / (TW / 2), b = wy / (TH / 2);
    return [Math.floor((a + b) / 2), Math.floor((b - a) / 2)];
  }
  function tileToScreen(u, v, z = 0) {
    return worldToScreen((u - v) * TW / 2, (u + v) * TH / 2 - z);
  }
  function zoomAt(sx, sy, f) {
    const [wx, wy] = screenToWorld(sx, sy);
    cam.zoom = clamp(cam.zoom * f, 0.28, 2.4);
    const [wx2, wy2] = screenToWorld(sx, sy);
    cam.x += wx - wx2; cam.y += wy - wy2;
  }
  function clampCam() {
    const c = G.city;
    if (!c) return;
    const minX = -c.H * TW / 2, maxX = c.W * TW / 2, maxY = (c.W + c.H) * TH / 2;
    cam.x = clamp(cam.x, minX, maxX);
    cam.y = clamp(cam.y, 0, maxY);
  }
  function shake(a) { shakeAmt = Math.max(shakeAmt, a); }

  /* ---------- Jour / nuit ---------- */
  function nightness() {
    const c = G.city;
    if (!c || !c.options.dayNight) return 0;
    const sun = -Math.cos(dayT * Math.PI * 2);
    return clamp(0.45 - sun * 1.5, 0, 1);
  }

  /* ---------- Masques ---------- */
  function roadMask(c, x, y) {
    const W = c.W, H = c.H, r = c.road;
    let m = 0;
    if (x + 1 < W && r[y * W + x + 1]) m |= 1;
    if (y + 1 < H && r[(y + 1) * W + x]) m |= 2;
    if (x > 0 && r[y * W + x - 1]) m |= 4;
    if (y > 0 && r[(y - 1) * W + x]) m |= 8;
    return m;
  }
  function lineMask(c, x, y) {
    const W = c.W, H = c.H, r = c.pline;
    let m = 0;
    if (x + 1 < W && r[y * W + x + 1]) m |= 1;
    if (y + 1 < H && r[(y + 1) * W + x]) m |= 2;
    if (x > 0 && r[y * W + x - 1]) m |= 4;
    if (y > 0 && r[(y - 1) * W + x]) m |= 8;
    return m;
  }

  /* ---------- Voitures ---------- */
  const CAR_COLS = ['#d94a3a', '#f2f2ee', '#3a6fd9', '#2c2c2c', '#e8c440', '#7a8a96', '#4aa86a', '#c46ad0'];
  function rebuildRoadList(c) {
    roadList = [];
    for (let i = 0; i < c.N; i++) if (c.road[i]) roadList.push(i);
    roadListAge = 0;
  }
  function pickDir(c, i, from) {
    const W = c.W, x = i % W, y = (i / W) | 0, opts = [];
    for (let k = 0; k < 4; k++) {
      if (k === from) continue;
      const xx = x + DIRS[k][0], yy = y + DIRS[k][1];
      if (xx < 0 || yy < 0 || xx >= c.W || yy >= c.H) continue;
      if (c.road[yy * W + xx]) opts.push(k);
    }
    if (!opts.length) return from;
    const straight = (from + 2) % 4;
    if (opts.includes(straight) && Math.random() < 0.55) return straight;
    return opts[Math.floor(Math.random() * opts.length)];
  }
  function updateCars(c, dt, simRunning) {
    if ((roadListAge += dt) > 2) rebuildRoadList(c);
    let total = 0;
    for (let k = 0; k < roadList.length; k += 3) total += c.m.traffic[roadList[k]];
    const target = Math.min(300, Math.round(total * 3 * 1.4));
    if (simRunning && cars.length < target && roadList.length) {
      for (let n = 0; n < 3; n++) {
        const i = roadList[Math.floor(Math.random() * roadList.length)];
        if (Math.random() > c.m.traffic[i] + 0.05) continue;
        const from = Math.floor(Math.random() * 4);
        cars.push({ i, from, dir: pickDir(c, i, from), t: Math.random(), sp: 0.7 + Math.random() * 0.5, col: CAR_COLS[Math.floor(Math.random() * CAR_COLS.length)] });
      }
    } else if (cars.length > target + 10) cars.splice(0, 2);
    if (!simRunning) return;
    const sf = [0, 1, 1.6, 2.4][G.speed] || 0;
    for (let k = cars.length - 1; k >= 0; k--) {
      const car = cars[k];
      if (!c.road[car.i]) { cars.splice(k, 1); continue; }
      const jam = c.m.traffic[car.i] > 1 ? 0.45 : 1;
      car.t += dt * car.sp * sf * jam * (c.road[car.i] === 2 ? 1.3 : 1);
      if (car.t >= 1) {
        const x = car.i % c.W, y = (car.i / c.W) | 0;
        const xx = x + DIRS[car.dir][0], yy = y + DIRS[car.dir][1];
        if (xx < 0 || yy < 0 || xx >= c.W || yy >= c.H || !c.road[yy * c.W + xx]) { cars.splice(k, 1); continue; }
        car.i = yy * c.W + xx; car.t -= 1;
        car.from = (car.dir + 2) % 4;
        car.dir = pickDir(c, car.i, car.from);
      }
    }
  }
  function drawCars(c, z) {
    if (z < 0.42) return;
    const W = c.W, n = nightF;
    for (const car of cars) {
      const x = car.i % W, y = (car.i / W) | 0;
      const ex = DIRS[car.from], xd = DIRS[car.dir];
      let u, v, hx, hy;
      if (car.t < 0.5) {
        const s = car.t * 2;
        u = 0.5 + ex[0] * 0.5 * (1 - s); v = 0.5 + ex[1] * 0.5 * (1 - s);
        hx = -ex[0]; hy = -ex[1];
      } else {
        const s = (car.t - 0.5) * 2;
        u = 0.5 + xd[0] * 0.5 * s; v = 0.5 + xd[1] * 0.5 * s;
        hx = xd[0]; hy = xd[1];
      }
      const lane = c.road[car.i] === 2 ? 0.2 : 0.12;
      u += -hy * lane; v += hx * lane;
      const cu = x + u, cv = y + v;
      const L = 0.11, Wd = 0.055, h = 3.2;
      const pts = [[L, Wd], [L, -Wd], [-L, -Wd], [-L, Wd]].map(([a, b]) => [cu + hx * a - hy * b, cv + hy * a + hx * b]);
      const base = pts.map(([pu, pv]) => tileToScreen(pu, pv, 0));
      const top = pts.map(([pu, pv]) => tileToScreen(pu, pv, h));
      ctx.fillStyle = n > 0.5 ? '#111' : 'rgba(20,20,25,0.85)';
      ctx.beginPath();
      ctx.moveTo(base[0][0], base[0][1]); for (let k = 1; k < 4; k++) ctx.lineTo(base[k][0], base[k][1]);
      ctx.lineTo(top[3][0], top[3][1]); ctx.lineTo(top[0][0], top[0][1]);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = n > 0.01 ? mixColor(car.col, '#101830', n * 0.6) : car.col;
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]); for (let k = 1; k < 4; k++) ctx.lineTo(top[k][0], top[k][1]);
      ctx.closePath(); ctx.fill();
      if (n > 0.35) {
        const [fx, fy] = tileToScreen(cu + hx * L * 1.6, cv + hy * L * 1.6, 1.5);
        ctx.fillStyle = `rgba(255,240,180,${(n - 0.35) * 1.2})`;
        ctx.beginPath(); ctx.arc(fx, fy, 1.6 * z, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  /* ---------- Particules ---------- */
  function spawn(kind, wx, wy, extra) {
    if (parts.length > 900) return;
    const p = { kind, x: wx, y: wy, vx: 0, vy: 0, life: 0, max: 3, size: 3 };
    if (kind === 'smoke') { p.vx = 6 + Math.random() * 4; p.vy = -10 - Math.random() * 5; p.max = 3.5; p.size = 2.5; }
    else if (kind === 'bigsmoke') { p.vx = 7 + Math.random() * 5; p.vy = -12 - Math.random() * 6; p.max = 5; p.size = 4; }
    else if (kind === 'steam') { p.vx = 4 + Math.random() * 4; p.vy = -14 - Math.random() * 6; p.max = 4; p.size = 6; }
    else if (kind === 'fire') { p.vx = (Math.random() - 0.5) * 8; p.vy = -18 - Math.random() * 14; p.max = 0.7 + Math.random() * 0.5; p.size = 3 + Math.random() * 3; }
    else if (kind === 'firesmoke') { p.vx = 5 + Math.random() * 6; p.vy = -20 - Math.random() * 8; p.max = 3; p.size = 4; }
    else if (kind === 'debris') { p.vx = (Math.random() - 0.5) * 60; p.vy = -40 - Math.random() * 60; p.max = 1.6; p.size = 2 + Math.random() * 2; p.g = 90; }
    else if (kind === 'dust') { p.vx = (Math.random() - 0.5) * 30; p.vy = -8 - Math.random() * 10; p.max = 2.2; p.size = 6 + Math.random() * 5; }
    if (extra) Object.assign(p, extra);
    parts.push(p);
  }
  function burst(tx, ty) {
    const wx = (tx - ty) * TW / 2, wy = (tx + ty) * TH / 2;
    for (let k = 0; k < 60; k++) spawn('debris', wx + (Math.random() - 0.5) * 30, wy + (Math.random() - 0.5) * 15);
    for (let k = 0; k < 40; k++) spawn('dust', wx + (Math.random() - 0.5) * 60, wy + (Math.random() - 0.5) * 30);
    for (let k = 0; k < 30; k++) spawn('fire', wx + (Math.random() - 0.5) * 40, wy + (Math.random() - 0.5) * 20);
  }
  function updateParts(dt) {
    for (let k = parts.length - 1; k >= 0; k--) {
      const p = parts[k];
      p.life += dt;
      if (p.life >= p.max) { parts.splice(k, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.g) p.vy += p.g * dt;
      if (p.kind !== 'fire' && p.kind !== 'debris') { p.vx *= 0.995; p.vy *= 0.985; }
    }
  }
  function drawParts(z) {
    const n = nightF;
    for (const p of parts) {
      const [sx, sy] = worldToScreen(p.x, p.y);
      if (sx < -40 || sy < -40 || sx > cw + 40 || sy > ch + 40) continue;
      const k = p.life / p.max;
      let r = p.size * z * (1 + k * 1.8), col;
      if (p.kind === 'smoke' || p.kind === 'bigsmoke' || p.kind === 'firesmoke') {
        const g = p.kind === 'firesmoke' ? 50 : 150 - n * 90;
        col = `rgba(${g},${g},${g + 5},${(1 - k) * 0.42})`;
      } else if (p.kind === 'steam') col = `rgba(${245 - n * 120},${245 - n * 120},${250 - n * 110},${(1 - k) * 0.5})`;
      else if (p.kind === 'fire') { col = `rgba(255,${(200 - k * 150) | 0},${(60 - k * 60) | 0},${1 - k})`; r = p.size * z * (1 - k * 0.5); }
      else if (p.kind === 'debris') { col = `rgba(90,80,70,${1 - k})`; r = p.size * z; }
      else col = `rgba(150,135,115,${(1 - k) * 0.45})`;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.6, r), 0, Math.PI * 2); ctx.fill();
    }
  }

  /* ---------- Icônes d'état ---------- */
  function statusIcon(sx, sy, kind, z) {
    const r = 7 * Math.min(1.3, Math.max(0.8, z));
    ctx.globalAlpha = 0.75 + 0.25 * Math.sin(time * 5);
    ctx.fillStyle = kind === 'road' ? '#f08a24' : '#d8323a';
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = kind === 'water' ? '#8fd0ff' : '#ffe14a';
    ctx.beginPath();
    if (kind === 'power') {
      ctx.moveTo(sx + r * 0.15, sy - r * 0.7); ctx.lineTo(sx - r * 0.4, sy + r * 0.1); ctx.lineTo(sx - r * 0.02, sy + r * 0.1);
      ctx.lineTo(sx - r * 0.15, sy + r * 0.7); ctx.lineTo(sx + r * 0.4, sy - r * 0.1); ctx.lineTo(sx + r * 0.02, sy - r * 0.1);
    } else if (kind === 'water') {
      ctx.moveTo(sx, sy - r * 0.65);
      ctx.bezierCurveTo(sx + r * 0.55, sy, sx + r * 0.4, sy + r * 0.55, sx, sy + r * 0.55);
      ctx.bezierCurveTo(sx - r * 0.4, sy + r * 0.55, sx - r * 0.55, sy, sx, sy - r * 0.65);
    } else {
      ctx.fillStyle = '#fff';
      ctx.rect(sx - r * 0.12, sy - r * 0.55, r * 0.24, r * 0.65);
      ctx.rect(sx - r * 0.12, sy + r * 0.25, r * 0.24, r * 0.24);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /* ---------- Superpositions (cartes de données) ---------- */
  function overlayColor(c, i, ov) {
    const m = c.m;
    if (c.terrain[i] && !c.road[i] && ov !== 'pollution') return null;
    switch (ov) {
      case 'power': {
        const b = c.bldAt[i] >= 0 ? c.buildings[c.bldAt[i]] : null;
        if (b) return Sim.isPlant(b) ? 'rgba(255,170,0,0.9)' : b.powered ? 'rgba(255,214,64,0.8)' : 'rgba(220,40,50,0.85)';
        const p = m.pComp[i];
        if (p >= 0 && (c.road[i] || c.pline[i])) return m.pComps[p].supply > 0 ? 'rgba(255,230,120,0.55)' : 'rgba(220,40,50,0.45)';
        if (c.zone[i]) return 'rgba(40,40,60,0.35)';
        return null;
      }
      case 'water': {
        const b = c.bldAt[i] >= 0 ? c.buildings[c.bldAt[i]] : null;
        if (b) {
          if (Sim.isWaterB(b)) return 'rgba(30,120,255,0.95)';
          if (b.z && !b.construct) return b.watered ? 'rgba(80,170,255,0.8)' : 'rgba(220,40,50,0.8)';
          return 'rgba(80,170,255,0.4)';
        }
        if (c.road[i]) { const w = m.wComp[i]; return w >= 0 && m.wComps[w].supply > 0 ? 'rgba(120,200,255,0.6)' : 'rgba(220,40,50,0.35)'; }
        return null;
      }
      case 'land': {
        const v = m.land[i];
        return v < 0.5 ? `rgba(${220},${(60 + v * 2 * 160) | 0},50,0.7)` : `rgba(${(220 - (v - 0.5) * 2 * 170) | 0},${(220 - (v - 0.5) * 60) | 0},60,0.7)`;
      }
      case 'pollution': { const v = m.poll[i]; return v < 0.04 ? null : `rgba(110,60,20,${Math.min(0.85, v * 0.95)})`; }
      case 'crime': { const v = m.crime[i]; return v < 0.04 ? null : `rgba(200,20,40,${Math.min(0.85, v * 0.95)})`; }
      case 'traffic': {
        if (!c.road[i]) return null;
        const v = m.traffic[i];
        return v < 0.5 ? `rgba(${(60 + v * 2 * 180) | 0},200,60,0.9)` : `rgba(240,${(200 - Math.min(1, (v - 0.5) / 0.7) * 180) | 0},40,0.95)`;
      }
      default: {
        const map = m.cover[ov];
        if (!map) return null;
        const v = map[i];
        if (v < 0.03) return null;
        const col = { police: '40,90,220', fire: '230,70,40', health: '230,60,140', edu: '140,70,220', park: '40,170,70', transit: '240,150,20' }[ov];
        return `rgba(${col},${Math.min(0.8, 0.15 + v * 0.7)})`;
      }
    }
  }

  /* ---------- Sol : dessin d'une case, et cache par blocs ---------- */
  function groundTile(g, c, x, y, sx, sy, hw, th, gh, z, wf) {
    const W = c.W, H = c.H, i = y * W + x;
    let spr;
    if (c.terrain[i]) {
      let m = 0;
      if (x > 0 && !c.terrain[i - 1]) m |= 1;
      if (y > 0 && !c.terrain[i - W]) m |= 2;
      spr = Sprites.water(m, wf);
    } else {
      let m = 0;
      if (x + 1 < W && c.terrain[i + 1]) m |= 1;
      if (y + 1 < H && c.terrain[i + W]) m |= 2;
      if (x > 0 && c.terrain[i - 1]) m |= 4;
      if (y > 0 && c.terrain[i - W]) m |= 8;
      spr = m ? Sprites.shore(m) : Sprites.grass((x * 7 + y * 13) & 3);
    }
    g.drawImage(spr.canvas, sx - hw, sy, hw * 2, gh);
    if (c.road[i]) g.drawImage(Sprites.road(c.road[i], roadMask(c, x, y), c.terrain[i]).canvas, sx - hw, sy, hw * 2, gh);
    else if (c.rubble[i]) g.drawImage(Sprites.rubble().canvas, sx - hw, sy, hw * 2, gh);
    else if (c.zone[i] && c.bldAt[i] < 0) g.drawImage(Sprites.zoneTile(c.zone[i]).canvas, sx - hw, sy, hw * 2, gh);
    if (x === W - 1 || y === H - 1) {
      const top = c.terrain[i] ? -WATER_DROP : 0, S = SKIRT;
      const sides = [];
      if (x === W - 1) sides.push([sx + hw, c.terrain[i] ? '#2c6aa3' : '#8a6a48']);
      if (y === H - 1) sides.push([sx - hw, c.terrain[i] ? '#245a8c' : '#6f5238']);
      for (const [ex, col] of sides) {
        const p1 = [ex, sy + th / 2 - top * z], p2 = [sx, sy + th - top * z];
        g.fillStyle = col;
        g.beginPath(); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.lineTo(p2[0], sy + th + S * z); g.lineTo(p1[0], sy + th / 2 + S * z); g.closePath(); g.fill();
        g.fillStyle = 'rgba(40,25,15,0.35)';
        g.beginPath(); g.moveTo(p1[0], sy + th / 2 + S * 0.55 * z); g.lineTo(p2[0], sy + th + S * 0.55 * z); g.lineTo(p2[0], sy + th + S * z); g.lineTo(p1[0], sy + th / 2 + S * z); g.closePath(); g.fill();
      }
    }
  }
  const SKIRT = 26, CS = 16;
  const chunks = new Map();
  function chunkHash(c, x0, y0, x1, y1) {
    let h = 2166136261;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * c.W + x;
      const v = c.terrain[i] | (c.road[i] << 1) | ((c.rubble[i] ? 1 : 0) << 3) | ((c.bldAt[i] < 0 ? c.zone[i] : 0) << 4);
      h = Math.imul(h ^ v, 16777619);
    }
    return h;
  }
  function chunkGeom(c, cx, cy) {
    const x0 = cx * CS, y0 = cy * CS, x1 = Math.min(c.W, x0 + CS) - 1, y1 = Math.min(c.H, y0 + CS) - 1;
    const wx0 = (x0 - y1) * TW / 2 - TW / 2, wy0 = (x0 + y0) * TH / 2;
    const ww = ((x1 - y0) - (x0 - y1)) * TW / 2 + TW, wh = ((x1 + y1) - (x0 + y0)) * TH / 2 + Sprites.GH + SKIRT + 2;
    return { x0, y0, x1, y1, wx0, wy0, ww, wh };
  }
  function buildChunk(c, cx, cy, s, hash) {
    const gm = chunkGeom(c, cx, cy);
    const key = cx + ',' + cy;
    let ch0 = chunks.get(key);
    const cvs = ch0 && ch0.s === s ? ch0.canvas : document.createElement('canvas');
    cvs.width = Math.ceil(gm.ww * s); cvs.height = Math.ceil(gm.wh * s);
    const g = cvs.getContext('2d');
    g.setTransform(s, 0, 0, s, -gm.wx0 * s, -gm.wy0 * s);
    g.clearRect(gm.wx0, gm.wy0, gm.ww, gm.wh);
    for (let d = gm.x0 + gm.y0; d <= gm.x1 + gm.y1; d++) {
      for (let x = Math.max(gm.x0, d - gm.y1); x <= Math.min(gm.x1, d - gm.y0); x++) {
        const y = d - x;
        groundTile(g, c, x, y, (x - y) * TW / 2, (x + y) * TH / 2, TW / 2, TH, Sprites.GH, 1, 0);
      }
    }
    const rec = { canvas: cvs, s, hash, gm };
    chunks.set(key, rec);
    return rec;
  }
  function drawGroundChunks(c, z, ox, oy) {
    const s = z * dpr <= 0.3 ? 0.25 : 0.5;
    const ncx = Math.ceil(c.W / CS), ncy = Math.ceil(c.H / CS);
    let budget = 10;
    for (let d = 0; d <= ncx + ncy - 2; d++) {
      for (let cx = Math.max(0, d - ncy + 1); cx <= Math.min(ncx - 1, d); cx++) {
        const cy = d - cx;
        const gm = chunkGeom(c, cx, cy);
        const sx = ox + gm.wx0 * z, sy = oy + gm.wy0 * z, w = gm.ww * z, h = gm.wh * z;
        if (sx > cw || sy > ch || sx + w < 0 || sy + h < 0) continue;
        let rec = chunks.get(cx + ',' + cy);
        const hash = chunkHash(c, gm.x0, gm.y0, gm.x1, gm.y1);
        if (!rec || rec.hash !== hash || rec.s !== s) {
          if (budget > 0 || !rec) { budget--; rec = buildChunk(c, cx, cy, s, hash); }
        }
        ctx.drawImage(rec.canvas, sx, sy, rec.canvas.width / rec.s * z, rec.canvas.height / rec.s * z);
      }
    }
  }
  let glow = null;
  function glowSprite() {
    if (glow) return glow;
    glow = document.createElement('canvas');
    glow.width = glow.height = 64;
    const g = glow.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,200,110,1)'); gr.addColorStop(1, 'rgba(255,200,110,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return glow;
  }

  /* ---------- Image principale ---------- */
  function frame(dt) {
    time += dt;
    const c = G.city;
    const running = G.speed > 0 && !G.paused;
    if (c && running) dayT = (dayT + dt * ([0, 1, 2, 4][G.speed] || 0) / 260) % 1;
    nightF = nightness();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    // fond
    const bx = (-cam.x * cam.zoom * 0.5) % 48, by = (-cam.y * cam.zoom * 0.5) % 48;
    ctx.save(); ctx.translate(bx, by); ctx.fillStyle = bgPattern || '#183c66'; ctx.fillRect(-bx - 48, -by - 48, cw + 96, ch + 96); ctx.restore();
    if (!c) return;
    if (running) { updateCars(c, dt, true); }
    updateParts(dt);

    let sxo = 0, syo = 0;
    if (shakeAmt > 0.2) { sxo = (Math.random() - 0.5) * shakeAmt; syo = (Math.random() - 0.5) * shakeAmt; shakeAmt *= 0.9; }
    ctx.setTransform(dpr, 0, 0, dpr, sxo * dpr, syo * dpr);

    const z = cam.zoom, W = c.W, H = c.H;
    const [ax, ay] = screenToWorld(0, 0), [bx2, by2] = screenToWorld(cw, ch);
    const by3 = by2 + 280;
    let xmin = 1e9, xmax = -1e9, ymin = 1e9, ymax = -1e9;
    for (const [wx, wy] of [[ax, ay], [bx2, ay], [ax, by3], [bx2, by3]]) {
      const a = wx / (TW / 2), b = wy / (TH / 2);
      const tx = (a + b) / 2, ty = (b - a) / 2;
      xmin = Math.min(xmin, tx); xmax = Math.max(xmax, tx); ymin = Math.min(ymin, ty); ymax = Math.max(ymax, ty);
    }
    const x0 = Math.max(0, Math.floor(xmin) - 1), x1 = Math.min(W - 1, Math.ceil(xmax) + 1);
    const y0 = Math.max(0, Math.floor(ymin) - 1), y1 = Math.min(H - 1, Math.ceil(ymax) + 1);
    const hw = TW / 2 * z, th = TH * z, gh = Sprites.GH * z;
    const wf = Math.floor(time * 1.1) % 2;
    const ox = cw / 2 - cam.x * z, oy = ch / 2 - cam.y * z;

    // ---- Passe 1 : sol ----
    if (z < 0.62) drawGroundChunks(c, z, ox, oy);
    else {
      for (let d = x0 + y0; d <= x1 + y1; d++) {
        const xs = Math.max(x0, d - y1), xe = Math.min(x1, d - y0);
        for (let x = xs; x <= xe; x++) {
          const y = d - x;
          const sx = ox + (x - y) * hw, sy = oy + d * th / 2;
          if (sx < -hw * 2 || sx > cw + hw * 2 || sy > ch + th || sy < -th * 2) continue;
          groundTile(ctx, c, x, y, sx, sy, hw, th, gh, z, wf);
        }
      }
    }

    // nuit sur le sol
    if (nightF > 0.01) {
      ctx.fillStyle = `rgba(10,16,48,${nightF * 0.6})`;
      ctx.fillRect(-20, -20, cw + 40, ch + 40);
      // réverbères
      if (z > 0.35) {
        ctx.globalCompositeOperation = 'lighter';
        const gl = glowSprite();
        ctx.globalAlpha = 0.32 * nightF;
        for (let d = x0 + y0; d <= x1 + y1; d++) {
          const xs = Math.max(x0, d - y1), xe = Math.min(x1, d - y0);
          for (let x = xs; x <= xe; x++) {
            const y = d - x, i = y * W + x;
            if (!c.road[i] || ((x + y) & 1)) continue;
            const sx = ox + (x - y) * hw, sy = oy + d * th / 2 + th / 2;
            if (sx < -hw || sx > cw + hw || sy < -th || sy > ch + th) continue;
            ctx.drawImage(gl, sx - hw * 0.9, sy - hw * 0.9, hw * 1.8, hw * 1.8);
          }
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
    }

    // carte de données
    const ov = G.overlay;
    if (ov) {
      for (let d = x0 + y0; d <= x1 + y1; d++) {
        const xs = Math.max(x0, d - y1), xe = Math.min(x1, d - y0);
        for (let x = xs; x <= xe; x++) {
          const y = d - x, i = y * W + x;
          const col = overlayColor(c, i, ov);
          if (!col) continue;
          const sx = ox + (x - y) * hw, sy = oy + d * th / 2;
          if (sx < -hw * 2 || sx > cw + hw * 2 || sy > ch + th || sy < -th) continue;
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + hw, sy + th / 2); ctx.lineTo(sx, sy + th); ctx.lineTo(sx - hw, sy + th / 2); ctx.closePath(); ctx.fill();
        }
      }
    }

    // aperçu de l'outil au sol
    const pv = Tools.preview;
    if (pv && pv.tiles) {
      for (const t of pv.tiles) {
        const x = t.i % W, y = (t.i / W) | 0;
        const sx = ox + (x - y) * hw, sy = oy + (x + y) * th / 2;
        ctx.fillStyle = t.ok ? (pv.color || 'rgba(255,255,255,0.35)') : 'rgba(230,50,50,0.45)';
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + hw, sy + th / 2); ctx.lineTo(sx, sy + th); ctx.lineTo(sx - hw, sy + th / 2); ctx.closePath(); ctx.fill();
      }
    }

    drawCars(c, z);

    // ---- Passe 2 : objets triés par profondeur ----
    visB.length = 0; seenB.clear();
    const objAlpha = ov ? 0.4 : 1;
    const zd = z * dpr, ml = zd < 0.22 ? 2 : zd < 0.45 ? 1 : 0;
    const MP = cv => Sprites.mip(cv, ml);
    ctx.globalAlpha = objAlpha;
    const nf = nightF;
    for (let d = x0 + y0; d <= x1 + y1; d++) {
      const xs = Math.max(x0, d - y1), xe = Math.min(x1, d - y0);
      for (let x = xs; x <= xe; x++) {
        const y = d - x, i = y * W + x;
        const sx = ox + (x - y) * hw, sy = oy + d * th / 2;
        if (sx < -hw * 3 || sx > cw + hw * 3 || sy < -th * 2) continue;
        const bi = c.bldAt[i];
        if (bi >= 0) {
          const b = c.buildings[bi];
          const N = b.size, fx = b.x + N - 1, fy = b.y + N - 1;
          if (x !== fx && y !== fy) continue;
          let key;
          if (b.construct > 0) key = 'cons';
          else if (b.z) key = ZONES[b.z].key + b.level + ':' + b.variant;
          else key = b.type;
          const spr = Sprites.get(key);
          if (!spr) continue;
          const bsx = ox + (b.x - b.y) * hw, bsy = oy + (b.x + b.y + 2 * N) * th / 2;
          if (bsy - spr.h * z > ch) continue;
          const left = bsx - N * hw, topY = bsy - spr.h * z, dh = spr.h * z;
          let img = b.abandoned ? Sprites.ruined(spr) : spr.canvas;
          const draw = (im0, a) => {
            const im = MP(im0);
            ctx.globalAlpha = objAlpha * a;
            if (N === 1) { ctx.drawImage(im, left, topY, hw * 2, dh); return; }
            let k0, k1;
            if (x === fx && y === fy) { k0 = N - 1; k1 = N; }
            else if (y === fy) { k0 = k1 = x - b.x; }
            else { k0 = k1 = N + (fy - y); }
            const sc = im.width / (N * TW), sw = TW / 2 * sc;
            const ex = k1 < 2 * N - 1 ? 1 : 0;
            ctx.drawImage(im, k0 * sw, 0, (k1 - k0 + 1) * sw + ex, im.height, left + k0 * hw, topY, (k1 - k0 + 1) * hw + ex * z / sc, dh);
          };
          if (nf < 0.98) draw(img, 1);
          if (nf > 0.02) draw(b.abandoned ? Sprites.dark(img) : (spr.wins.length ? Sprites.night(spr) : Sprites.dark(spr.canvas)), nf);
          ctx.globalAlpha = objAlpha;
          if (!seenB.has(b.id) && (x === fx && y === fy)) {
            seenB.add(b.id);
            visB.push({ b, spr, bsx, bsy });
            // animations attachées au sprite
            if (spr.anims.length && !b.construct) for (const a of spr.anims) {
              const axp = bsx + a.dx * z, ayp = bsy + a.dy * z;
              if (a.kind === 'blades') {
                ctx.strokeStyle = nf > 0.5 ? '#7b8296' : '#f6f6f4'; ctx.lineWidth = 1.7 * z;
                const ang = (b.powered || true) ? time * 2.6 + b.id : 0;
                ctx.beginPath();
                for (let k = 0; k < 3; k++) {
                  const t = ang + k * Math.PI * 2 / 3;
                  ctx.moveTo(axp, ayp); ctx.lineTo(axp + Math.cos(t) * a.r * z, ayp + Math.sin(t) * a.r * z);
                }
                ctx.stroke();
                ctx.fillStyle = '#ddd'; ctx.beginPath(); ctx.arc(axp, ayp, 1.6 * z, 0, Math.PI * 2); ctx.fill();
              } else if (a.kind === 'beacon') {
                const on = Math.sin(time * 3 + b.id) > 0;
                if (on) { ctx.fillStyle = '#ff3b30'; ctx.beginPath(); ctx.arc(axp, ayp, (1.6 + nf * 1.5) * z, 0, Math.PI * 2); ctx.fill(); }
              } else if (a.kind === 'fountain') {
                ctx.fillStyle = 'rgba(200,235,255,0.85)';
                for (let k = 0; k < 8; k++) {
                  const t = (time * 1.2 + k / 8) % 1, ang = k * 0.785 + b.id;
                  const px = axp + Math.cos(ang) * t * 9 * z, py = ayp - (Math.sin(t * Math.PI) * 9 - t * 3) * z + Math.sin(ang) * t * 4 * z;
                  ctx.fillRect(px, py, 1.4 * z, 1.4 * z);
                }
              }
            }
          }
        } else {
          const tr = c.trees[i];
          if (tr && !c.road[i]) {
            const spr = Sprites.get('tree' + tr + '_' + ((x * 3 + y * 5) & 3));
            const im = MP(nf > 0.5 ? Sprites.dark(spr.canvas) : spr.canvas);
            ctx.drawImage(im, sx - hw, sy + th - spr.h * z, hw * 2, spr.h * z);
          }
        }
        if (c.pline[i]) {
          const onRoad = !!c.road[i];
          const spr = Sprites.get(onRoad ? 'pole1' : 'pole0');
          const im = MP(nf > 0.5 ? Sprites.dark(spr.canvas) : spr.canvas);
          ctx.drawImage(im, sx - hw, sy + th - spr.h * z, hw * 2, spr.h * z);
          // câbles vers les voisins de derrière
          const tip = (xx, yy, road) => tileToScreen(xx + (road ? 0.11 : 0.5), yy + (road ? 0.11 : 0.5), 22.4);
          const me = tip(x, y, onRoad);
          ctx.strokeStyle = nf > 0.5 ? 'rgba(30,30,40,0.8)' : 'rgba(40,40,40,0.75)'; ctx.lineWidth = Math.max(0.6, 0.8 * z);
          ctx.beginPath();
          if (x > 0 && c.pline[i - 1]) { const o = tip(x - 1, y, !!c.road[i - 1]); ctx.moveTo(me[0], me[1]); ctx.quadraticCurveTo((me[0] + o[0]) / 2, (me[1] + o[1]) / 2 + 3 * z, o[0], o[1]); }
          if (y > 0 && c.pline[i - W]) { const o = tip(x, y - 1, !!c.road[i - W]); ctx.moveTo(me[0], me[1]); ctx.quadraticCurveTo((me[0] + o[0]) / 2, (me[1] + o[1]) / 2 + 3 * z, o[0], o[1]); }
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;

    // émetteurs (fumée) et incendies
    if (running) {
      const rate = [0, 1, 1.4, 2][G.speed];
      for (const v of visB) {
        const b = v.b;
        const wx = (b.x - b.y) * TW / 2, wy = (b.x + b.y + 2 * b.size) * TH / 2;
        if (!b.construct && !b.abandoned && (b.powered || Sim.isPlant(b))) for (const e of v.spr.emit) {
          const pr = e.kind === 'bigsmoke' ? 5 : e.kind === 'steam' ? 4 : 2.2;
          if (Math.random() < pr * dt * rate) spawn(e.kind, wx + e.dx, wy + e.dy);
        }
        if (b.fire > 0) {
          for (let k = 0; k < 3; k++) if (Math.random() < 0.9) spawn('fire', wx + (Math.random() - 0.5) * TW * 0.5 * b.size, wy - TH * b.size / 2 - Math.random() * v.spr.h * 0.4);
          if (Math.random() < 0.5) spawn('firesmoke', wx, wy - v.spr.h * 0.5);
        }
      }
    }
    drawParts(z);

    // tornade
    if (G.disaster) {
      const t = G.disaster;
      const [sx, sy] = tileToScreen(t.x, t.y, 0);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.ellipse(sx, sy, 26 * z, 11 * z, 0, 0, Math.PI * 2); ctx.fill();
      for (let k = 0; k < 20; k++) {
        const h = k * 8 * z, r = (3 + k * k * 0.16) * z;
        const off = Math.sin(time * 7 + k * 0.5) * k * 0.9 * z;
        const g = 95 + k * 3 - nightF * 50;
        ctx.fillStyle = `rgba(${g},${g},${g + 8},${0.6 - k * 0.018})`;
        ctx.beginPath(); ctx.ellipse(sx + off, sy - h, r, r * 0.38, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(70,70,78,0.7)'; ctx.lineWidth = 1.2 * z;
      for (let k = 0; k < 5; k++) {
        const a = time * 9 + k * 1.3, hh = (20 + k * 22) * z, rr = (8 + k * 9) * z;
        ctx.beginPath(); ctx.ellipse(sx + Math.sin(time * 7 + k) * k * z, sy - hh, rr, rr * 0.35, 0, a, a + 2.2); ctx.stroke();
      }
      if (running && Math.random() < 0.9) spawn('dust', (t.x - t.y) * TW / 2, (t.x + t.y) * TH / 2);
      if (running && Math.random() < 0.5) spawn('debris', (t.x - t.y) * TW / 2, (t.x + t.y) * TH / 2 - 20);
    }
    // météorite
    if (G.meteor) {
      const m = G.meteor, k = m.t / m.dur;
      const [tx, ty] = tileToScreen(m.x + 0.5, m.y + 0.5, 0);
      const sx = tx - (1 - k) * 500 * z, sy = ty - (1 - k) * 700 * z;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 22 * z);
      g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.4, 'rgba(255,150,40,0.9)'); g.addColorStop(1, 'rgba(255,80,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, 22 * z, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,170,60,0.5)'; ctx.lineWidth = 6 * z;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 90 * z, sy - 126 * z); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(tx, ty, 30 * z * k, 15 * z * k, 0, 0, Math.PI * 2); ctx.fill();
    }

    // aperçu de bâtiment et sélection
    if (pv && pv.building) {
      const { key, x, y, ok, N } = pv.building;
      const spr = Sprites.get(key);
      const bsx = ox + (x - y) * hw, bsy = oy + (x + y + 2 * N) * th / 2;
      if (pv.radius) drawRadius(x + N / 2, y + N / 2, pv.radius, ok ? 'rgba(255,255,255,0.9)' : 'rgba(255,90,90,0.9)');
      ctx.globalAlpha = 0.72;
      ctx.drawImage(spr.canvas, bsx - N * hw, bsy - spr.h * z, N * hw * 2, spr.h * z);
      ctx.globalAlpha = 1;
      const pts = [tileToScreen(x, y), tileToScreen(x + N, y), tileToScreen(x + N, y + N), tileToScreen(x, y + N)];
      ctx.strokeStyle = ok ? '#7dff9a' : '#ff5a5a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < 4; k++) ctx.lineTo(pts[k][0], pts[k][1]); ctx.closePath(); ctx.stroke();
    }
    if (G.selected >= 0) {
      const b = Sim.bAt(c, G.selected);
      const sx0 = b ? b.x : G.selected % W, sy0 = b ? b.y : (G.selected / W) | 0, N = b ? b.size : 1;
      const pts = [tileToScreen(sx0, sy0), tileToScreen(sx0 + N, sy0), tileToScreen(sx0 + N, sy0 + N), tileToScreen(sx0, sy0 + N)];
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -time * 20;
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < 4; k++) ctx.lineTo(pts[k][0], pts[k][1]); ctx.closePath(); ctx.stroke();
      ctx.setLineDash([]);
      if (b && b.type && BUILDINGS[b.type].radius) drawRadius(b.x + N / 2, b.y + N / 2, BUILDINGS[b.type].radius, 'rgba(255,255,255,0.8)');
    }
    // survol
    if (Tools.hover && !pv?.building && !Tools.dragging) {
      const [hx, hy] = Tools.hover;
      if (Sim.inMap(c, hx, hy)) {
        const pts = [tileToScreen(hx, hy), tileToScreen(hx + 1, hy), tileToScreen(hx + 1, hy + 1), tileToScreen(hx, hy + 1)];
        ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < 4; k++) ctx.lineTo(pts[k][0], pts[k][1]); ctx.closePath(); ctx.stroke();
      }
    }

    // icônes d'état
    if (z >= 0.45 && !ov && !G.titleMode) {
      for (const v of visB) {
        const b = v.b;
        if (b.construct || b.abandoned) continue;
        let kind = null;
        if (!b.powered && !Sim.isPlant(b)) kind = 'power';
        else if (b.z && b.level >= 2 && !b.watered) kind = 'water';
        else if (b.z ? c.m.roadDist[Sim.bIdx(c, b)] > 3 : Sim.isPlant(b) ? Sim.plantIsolated(c, b) : (BUILDINGS[b.type].cover !== 'park' && !Sim.roadAccess(c, b))) kind = 'road';
        if (!kind) continue;
        statusIcon(v.bsx, v.bsy - Math.min(v.spr.h, 60) * z - b.size * TH * z * 0.5, kind, z);
      }
      if (z >= 0.6) {
        for (let d = x0 + y0; d <= x1 + y1; d++) {
          const xs = Math.max(x0, d - y1), xe = Math.min(x1, d - y0);
          for (let x = xs; x <= xe; x++) {
            const y = d - x, i = y * W + x;
            if (!c.zone[i] || c.bldAt[i] >= 0 || c.m.roadDist[i] <= 3) continue;
            const [sx, sy] = tileToScreen(x + 0.5, y + 0.5, 0);
            ctx.globalAlpha = 0.85;
            ctx.fillStyle = '#f08a24';
            ctx.beginPath(); ctx.arc(sx, sy, 4 * z, 0, Math.PI * 2); ctx.fill();
            ctx.globalAlpha = 1;
          }
        }
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawMinimap(c, dt);
  }

  function drawRadius(cu, cv, r, col) {
    const [sx, sy] = tileToScreen(cu, cv, 0);
    const z = cam.zoom;
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.ellipse(sx, sy, r * TW / Math.SQRT2 * z, r * TH / Math.SQRT2 * z, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill();
  }

  /* ---------- Minicarte ---------- */
  function mmTransform(c) {
    const mw = mm.width, mh = mm.height, n = c.W + c.H;
    const s = Math.min(mw * 2 / n, mh * 4 / n) * 0.96;
    const ox = mw / 2 - (c.W - c.H) * s / 4, oy = (mh - n * s / 4) / 2;
    return { s, ox, oy };
  }
  function drawMinimap(c, dt) {
    if (!mm || !mmCtx) return;
    mmAge += dt;
    if (mmAge > 0.6) {
      mmAge = 0;
      if (!mmImg || mmImg.width !== c.W || mmImg.height !== c.H) {
        mmImg = document.createElement('canvas'); mmImg.width = c.W; mmImg.height = c.H;
        mmData = mmImg.getContext('2d').createImageData(c.W, c.H);
      }
      const d = mmData.data;
      const ZC = { 1: [70, 190, 90], 2: [70, 140, 230], 3: [230, 180, 40] };
      for (let i = 0; i < c.N; i++) {
        let col;
        const b = c.bldAt[i] >= 0 ? c.buildings[c.bldAt[i]] : null;
        if (b) col = b.z ? (b.abandoned ? [110, 100, 90] : ZC[b.z].map(v => v * 0.8)) : Sim.isPlant(b) ? [200, 120, 40] : [190, 120, 210];
        else if (c.road[i]) col = c.road[i] === 2 ? [70, 70, 80] : [100, 100, 108];
        else if (c.terrain[i]) col = [55, 135, 205];
        else if (c.zone[i]) col = ZC[c.zone[i]].map(v => v * 0.55 + 70);
        else if (c.rubble[i]) col = [140, 120, 100];
        else if (c.trees[i]) col = [60, 120, 55];
        else col = [130, 190, 95];
        if (G.overlay) {
          const oc = overlayColor(c, i, G.overlay);
          if (oc) { const m = oc.match(/[\d.]+/g); const a = +m[3]; col = [col[0] * (1 - a) + m[0] * a, col[1] * (1 - a) + m[1] * a, col[2] * (1 - a) + m[2] * a]; }
        }
        d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2]; d[i * 4 + 3] = 255;
      }
      mmImg.getContext('2d').putImageData(mmData, 0, 0);
    }
    const g = mmCtx, { s, ox, oy } = mmTransform(c);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, mm.width, mm.height);
    g.setTransform(s / 2, s / 4, -s / 2, s / 4, ox, oy);
    g.imageSmoothingEnabled = false;
    if (mmImg) g.drawImage(mmImg, 0, 0);
    // rectangle de vue
    g.setTransform(1, 0, 0, 1, 0, 0);
    const corners = [[0, 0], [cw, 0], [cw, ch], [0, ch]].map(([px, py]) => {
      const [wx, wy] = screenToWorld(px, py);
      const a = wx / (TW / 2), b = wy / (TH / 2);
      const tx = (a + b) / 2, ty = (b - a) / 2;
      return [(tx - ty) * s / 2 + ox, (tx + ty) * s / 4 + oy];
    });
    g.strokeStyle = '#fff'; g.lineWidth = 1.5 * dpr;
    g.beginPath(); g.moveTo(corners[0][0], corners[0][1]); for (let k = 1; k < 4; k++) g.lineTo(corners[k][0], corners[k][1]); g.closePath(); g.stroke();
  }
  function minimapClick(px, py) {
    const c = G.city;
    if (!c || !mm) return;
    const { s, ox, oy } = mmTransform(c);
    const mx = px * dpr, my = py * dpr;
    const a = (mx - ox) / (s / 2), b = (my - oy) / (s / 4);
    centerOn((a + b) / 2, (b - a) / 2);
    clampCam();
  }

  function resetEffects() { cars.length = 0; parts.length = 0; roadListAge = 99; mmAge = 99; chunks.clear(); }

  return {
    init, resize, frame, cam, centerOn, screenToTile, tileToScreen, zoomAt, clampCam, shake, burst,
    minimapClick, resetEffects, setDay(t) { dayT = t; }, get nightF() { return nightF; }, get dayT() { return dayT; },
    get size() { return [cw, ch]; },
  };
})();
