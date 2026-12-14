'use strict';
/* ============================================================
   Simulation de la ville
   ============================================================ */

const G = {
  city: null,
  speed: 1,
  overlay: null,
  tool: 'inspect',
  selected: -1,         // index de case sélectionnée (inspecteur)
  undo: [],
  disaster: null,       // tornade en cours
  meteor: null,
};

const Sim = (() => {
  let rnd = Math.random;
  const flags = { net: true, maps: true, zones: true };

  const idx = (c, x, y) => y * c.W + x;
  const inMap = (c, x, y) => x >= 0 && y >= 0 && x < c.W && y < c.H;
  const isPlant = b => b && b.type && BUILDINGS[b.type].power;
  const isWaterB = b => b && b.type && BUILDINGS[b.type].water;

  function fundingEff(c, cat) { return clamp(c.funding[cat] / 100, 0, 1.25); }
  function unlocked(c, key) {
    const d = BUILDINGS[key] || TOOL_INFO[key];
    return !d || !d.unlock || (c.maxPop || 0) >= d.unlock;
  }

  /* ---------- Bâtiments ---------- */
  function addBuilding(c, opts) {
    const b = {
      id: -1, type: opts.type || null, z: opts.z || 0,
      x: opts.x, y: opts.y, size: opts.size || 1,
      level: opts.level || 0, prev: 0,
      variant: opts.variant !== undefined ? opts.variant : Math.floor(rnd() * 4),
      construct: opts.construct || 0,
      powered: false, watered: false, abandoned: false,
      fire: 0, unpowered: 0, noroad: 0, nowater: 0,
    };
    let id = c.buildings.indexOf(null);
    if (id < 0) id = c.buildings.length;
    b.id = id;
    c.buildings[id] = b;
    for (let dy = 0; dy < b.size; dy++) for (let dx = 0; dx < b.size; dx++) {
      const i = idx(c, b.x + dx, b.y + dy);
      c.bldAt[i] = id; c.trees[i] = 0; c.rubble[i] = 0;
    }
    flags.net = true; flags.maps = true;
    return b;
  }
  function removeBuilding(c, b, rubble) {
    for (let dy = 0; dy < b.size; dy++) for (let dx = 0; dx < b.size; dx++) {
      const i = idx(c, b.x + dx, b.y + dy);
      c.bldAt[i] = -1;
      if (rubble) c.rubble[i] = 60 + Math.floor(rnd() * 40);
    }
    c.buildings[b.id] = null;
    if (G.selected >= 0 && c.bldAt[G.selected] < 0 && b.x <= G.selected % c.W) { /* l'inspecteur se mettra à jour */ }
    flags.net = true; flags.maps = true;
  }
  function bAt(c, i) { const id = c.bldAt[i]; return id >= 0 ? c.buildings[id] : null; }
  function bIdx(c, b) { return idx(c, b.x, b.y); }
  function occupancy(b) {
    if (!b.z || b.abandoned) return 0;
    const lvl = b.construct > 0 ? b.prev : b.level;
    if (!lvl) return 0;
    return CAP[b.z][lvl] * (b.powered ? 1 : 0.4);
  }
  function pendingCap(b) {
    if (!b.z || b.construct <= 0) return 0;
    return CAP[b.z][b.level] - (b.prev ? CAP[b.z][b.prev] : 0);
  }
  function powerUse(b) {
    if (b.abandoned) return 0;
    if (b.z) return b.construct > 0 && !b.prev ? 0 : POWER_USE[b.z][b.construct > 0 ? b.prev : b.level] || 0;
    if (isPlant(b)) return 0;
    return b.size * 2;
  }
  function waterUse(b) {
    if (b.abandoned) return 0;
    if (b.z) return b.construct > 0 && !b.prev ? 0 : WATER_USE[b.z][b.construct > 0 ? b.prev : b.level] || 0;
    if (b.type === 'hospital' || b.type === 'stadium') return 10;
    return 0;
  }
  function footprintAny(c, b, fn) {
    for (let dy = 0; dy < b.size; dy++) for (let dx = 0; dx < b.size; dx++) if (fn(idx(c, b.x + dx, b.y + dy))) return true;
    return false;
  }
  function roadAccess(c, b) { return footprintAny(c, b, i => c.m.roadDist[i] <= 1); }
  function plantIsolated(c, b) { const cp = c.m.pComps[c.m.pComp[bIdx(c, b)]]; return !cp || !cp.links; }

  /* ---------- Initialisation des données dérivées ---------- */
  function init(c) {
    const N = c.N;
    const F = () => new Float32Array(N);
    c.m = {
      land: F(), poll: F(), crime: F(), traffic: F(), resDens: F(), treeNear: F(), waterNear: F(),
      cover: { police: F(), fire: F(), health: F(), edu: F(), park: F(), transit: F() },
      roadDist: new Uint8Array(N), roadNear: new Int32Array(N),
      pComp: new Int32Array(N), wComp: new Int32Array(N), pComps: [], wComps: [],
      t1: F(), t2: F(), t3: F(),
      zoneTiles: new Int32Array(0),
    };
    c.stats = c.stats || {};
    c.demand = c.demand || { 1: 0.9, 2: 0.6, 3: 0.8 };
    if (c.maxPop === undefined) c.maxPop = 0;
    // proximité de l'eau (statique)
    const wn = c.m.waterNear;
    for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) {
      if (c.terrain[idx(c, x, y)]) continue;
      let best = 99;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        if (!inMap(c, x + dx, y + dy) || !c.terrain[idx(c, x + dx, y + dy)]) continue;
        const d = Math.hypot(dx, dy);
        if (d < best) best = d;
      }
      wn[idx(c, x, y)] = best < 99 ? clamp(1 - (best - 1) / 4, 0, 1) : 0;
    }
    flags.net = flags.maps = flags.zones = true;
    recomputeNetworks(c);
    recomputeMaps(c);
    updateTotals(c);
    updateDemand(c, true);
  }

  /* ---------- Réseaux : routes, électricité, eau ---------- */
  function recomputeNetworks(c) {
    const { W, H, N } = c, m = c.m;
    // Distance à la route (BFS multi-source, 3 cases max)
    const rd = m.roadDist, rn = m.roadNear;
    rd.fill(255); rn.fill(-1);
    const q = new Int32Array(N);
    let qh = 0, qt = 0;
    for (let i = 0; i < N; i++) if (c.road[i]) { rd[i] = 0; rn[i] = i; q[qt++] = i; }
    while (qh < qt) {
      const i = q[qh++], x = i % W, y = (i / W) | 0, d = rd[i];
      if (d >= 3) continue;
      for (let k = 0; k < 4; k++) {
        const xx = x + DIRS[k][0], yy = y + DIRS[k][1];
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const j = yy * W + xx;
        if (rd[j] !== 255 || c.terrain[j]) continue;
        rd[j] = d + 1; rn[j] = rn[i]; q[qt++] = j;
      }
    }
    // Composantes électriques : routes, lignes, bâtiments
    const pc = m.pComp; pc.fill(-1);
    const comps = [];
    const cond = i => c.road[i] || c.pline[i] || c.bldAt[i] >= 0;
    for (let s = 0; s < N; s++) {
      if (pc[s] >= 0 || !cond(s)) continue;
      const id = comps.length;
      const cp = { supply: 0, demand: 0, remain: 0, links: 0 };
      comps.push(cp);
      qh = qt = 0; q[qt++] = s; pc[s] = id;
      while (qh < qt) {
        const i = q[qh++], x = i % W, y = (i / W) | 0;
        if (c.road[i] || c.pline[i] || (c.bldAt[i] >= 0 && !isPlant(c.buildings[c.bldAt[i]]))) cp.links++;
        for (let k = 0; k < 4; k++) {
          const xx = x + DIRS[k][0], yy = y + DIRS[k][1];
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const j = yy * W + xx;
          if (pc[j] >= 0 || !cond(j)) continue;
          pc[j] = id; q[qt++] = j;
        }
      }
    }
    const effE = fundingEff(c, 'energie');
    for (const b of c.buildings) if (b && isPlant(b)) {
      comps[pc[bIdx(c, b)]].supply += BUILDINGS[b.type].power * Math.min(1, effE);
    }
    for (const cp of comps) cp.remain = cp.supply;
    // Priorité : eau, services, puis zones
    const order = [];
    for (const b of c.buildings) if (b && !isPlant(b)) order.push(b);
    order.sort((a, b) => (+!!isWaterB(b) - +!!isWaterB(a)) || ((a.z ? 1 : 0) - (b.z ? 1 : 0)) || a.id - b.id);
    for (const b of order) {
      const use = powerUse(b), cp = comps[pc[bIdx(c, b)]];
      cp.demand += use;
      if (use === 0) { b.powered = cp.supply > 0; continue; }
      if (cp.remain >= use) { b.powered = true; cp.remain -= use; }
      else b.powered = false;
    }
    for (const b of c.buildings) if (b && isPlant(b)) b.powered = true;
    m.pComps = comps;

    // Composantes d'eau : canalisations sous les routes + pompes
    const wc = m.wComp; wc.fill(-1);
    const wcomps = [];
    const wcond = i => c.road[i] || (c.bldAt[i] >= 0 && isWaterB(c.buildings[c.bldAt[i]]));
    for (let s = 0; s < N; s++) {
      if (wc[s] >= 0 || !wcond(s)) continue;
      const id = wcomps.length;
      wcomps.push({ supply: 0, demand: 0, remain: 0 });
      qh = qt = 0; q[qt++] = s; wc[s] = id;
      while (qh < qt) {
        const i = q[qh++], x = i % W, y = (i / W) | 0;
        for (let k = 0; k < 4; k++) {
          const xx = x + DIRS[k][0], yy = y + DIRS[k][1];
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const j = yy * W + xx;
          if (wc[j] >= 0 || !wcond(j)) continue;
          wc[j] = id; q[qt++] = j;
        }
      }
    }
    const effW = Math.min(1, fundingEff(c, 'eau'));
    for (const b of c.buildings) if (b && isWaterB(b) && b.powered) {
      const comp = wcomps[wc[bIdx(c, b)]];
      if (!comp) continue;
      let cap = BUILDINGS[b.type].water * effW;
      if (b.type === 'pump') cap *= pumpFactor(c, b);
      comp.supply += cap;
    }
    for (const cp of wcomps) cp.remain = cp.supply;
    for (const b of order) {
      const use = waterUse(b);
      let comp = null;
      for (let dy = 0; dy < b.size && !comp; dy++) for (let dx = 0; dx < b.size && !comp; dx++) {
        const r = rn[idx(c, b.x + dx, b.y + dy)];
        if (r >= 0 && wc[r] >= 0) comp = wcomps[wc[r]];
      }
      if (!comp) { b.watered = false; continue; }
      comp.demand += use;
      if (comp.remain >= use && comp.supply > 0) { b.watered = true; comp.remain -= use; }
      else b.watered = false;
    }
    m.wComps = wcomps;
    flags.net = false;
  }
  function pumpFactor(c, b) {
    for (let dy = -1; dy <= b.size; dy++) for (let dx = -1; dx <= b.size; dx++) {
      const x = b.x + dx, y = b.y + dy;
      if (inMap(c, x, y) && c.terrain[idx(c, x, y)]) return 1;
    }
    return 0.3;
  }
  function powerAvailAt(c, i, need) {
    const m = c.m, x = i % c.W, y = (i / c.W) | 0;
    for (let k = 0; k < 4; k++) {
      const xx = x + DIRS[k][0], yy = y + DIRS[k][1];
      if (!inMap(c, xx, yy)) continue;
      const p = m.pComp[idx(c, xx, yy)];
      if (p >= 0 && m.pComps[p] && m.pComps[p].remain >= need) return m.pComps[p];
    }
    return null;
  }
  function waterCompAt(c, i) {
    const r = c.m.roadNear[i];
    if (r < 0) return null;
    const w = c.m.wComp[r];
    return w >= 0 ? c.m.wComps[w] : null;
  }

  /* ---------- Cartes : couverture, pollution, trafic, criminalité, valeur foncière ---------- */
  function recomputeMaps(c) {
    const { W, H, N } = c, m = c.m, cov = m.cover;
    for (const k in cov) cov[k].fill(0);
    for (const b of c.buildings) {
      if (!b || !b.type || b.construct) continue;
      const d = BUILDINGS[b.type];
      if (!d.cover) continue;
      let eff = fundingEff(c, d.cat) * (b.powered ? 1 : 0.25) * (d.strength || 1);
      if (!roadAccess(c, b)) eff *= d.cover === 'park' ? 0.6 : 0;
      if (eff <= 0) continue;
      const map = cov[d.cover], r = d.radius;
      const cx = b.x + b.size / 2, cy = b.y + b.size / 2;
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++) {
        for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
          const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
          if (dist > r) continue;
          const v = eff * clamp(1.35 * (1 - dist / r), 0, 1);
          const i = y * W + x;
          if (v > map[i]) map[i] = v;
        }
      }
    }
    // Densité résidentielle (pour les commerces et l'industrie)
    const src = m.t1;
    src.fill(0);
    for (const b of c.buildings) if (b && b.z === Z_R) src[bIdx(c, b)] = occupancy(b) / 60;
    boxBlur(src, W, H, 4, m.t2, m.resDens);
    for (let i = 0; i < N; i++) m.resDens[i] = Math.min(2, m.resDens[i] * 5);

    // Arbres à proximité
    src.fill(0);
    for (let i = 0; i < N; i++) src[i] = c.trees[i] ? 0.4 + c.trees[i] * 0.2 : (c.bldAt[i] >= 0 && c.buildings[c.bldAt[i]].type && BUILDINGS[c.buildings[c.bldAt[i]].type].cover === 'park' ? 0.6 : 0);
    boxBlur(src, W, H, 2, m.t2, m.treeNear);

    // Trafic : chaque bâtiment envoie ses déplacements sur sa route la plus proche
    const load = m.t1; load.fill(0);
    const effT = Math.min(1.1, fundingEff(c, 'transports'));
    for (const b of c.buildings) {
      if (!b || !b.z) continue;
      const i = bIdx(c, b), r = m.roadNear[i];
      if (r < 0) continue;
      load[r] += occupancy(b) * 0.35 * (1 - 0.45 * cov.transit[i]);
    }
    for (let it = 0; it < 4; it++) {
      const nl = m.t2;
      for (let i = 0; i < N; i++) {
        if (!c.road[i]) { nl[i] = 0; continue; }
        const x = i % W, y = (i / W) | 0;
        let s = 0, n = 0;
        for (let k = 0; k < 4; k++) {
          const xx = x + DIRS[k][0], yy = y + DIRS[k][1];
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const j = yy * W + xx;
          if (c.road[j]) { s += load[j]; n++; }
        }
        nl[i] = n ? load[i] * 0.45 + (s / n) * 0.55 + load[i] * 0.15 : load[i];
      }
      load.set(nl);
    }
    for (let i = 0; i < N; i++) {
      m.traffic[i] = c.road[i] ? clamp(load[i] / ((c.road[i] === 2 ? 140 : 55) * Math.max(0.6, effT)), 0, 1.6) : 0;
    }

    // Pollution
    src.fill(0);
    const IPOL = [0, 0.4, 0.55, 0.75, 0.95];
    for (const b of c.buildings) {
      if (!b || b.construct) continue;
      if (b.z === Z_I && !b.abandoned) src[bIdx(c, b)] += IPOL[b.level] * 1.2;
      else if (b.type && BUILDINGS[b.type].pollution) {
        const p = BUILDINGS[b.type].pollution;
        for (let dy = 0; dy < b.size; dy++) for (let dx = 0; dx < b.size; dx++) src[idx(c, b.x + dx, b.y + dy)] += p;
      }
    }
    for (let i = 0; i < N; i++) if (c.road[i]) src[i] += m.traffic[i] * 0.22;
    boxBlur(src, W, H, 3, m.t2, m.t3);
    boxBlur(m.t3, W, H, 2, m.t2, m.poll);
    for (let i = 0; i < N; i++) m.poll[i] = clamp(m.poll[i] * 2.4 * (1 - 0.45 * Math.min(1, m.treeNear[i])), 0, 1);

    // Criminalité
    src.fill(0);
    for (const b of c.buildings) {
      if (!b || !b.z) continue;
      const i = bIdx(c, b);
      src[i] = b.abandoned ? 0.9 : occupancy(b) / 110 + 0.06;
    }
    boxBlur(src, W, H, 2, m.t2, m.crime);
    const effP = fundingEff(c, 'police');
    for (let i = 0; i < N; i++) {
      m.crime[i] = clamp(m.crime[i] * 2 * (1 - 0.25 * m.land[i]) - cov.police[i] * 0.9 * Math.min(1, effP), 0, 1);
    }

    // Valeur foncière
    for (let i = 0; i < N; i++) {
      const tn = m.roadDist[i] <= 1 && m.roadNear[i] >= 0 ? m.traffic[m.roadNear[i]] : 0;
      m.land[i] = clamp(
        0.3 + m.waterNear[i] * 0.2 + Math.min(1, m.treeNear[i]) * 0.1 + cov.park[i] * 0.36
        + cov.police[i] * 0.08 + cov.health[i] * 0.08 + cov.edu[i] * 0.08 + cov.fire[i] * 0.05 + cov.transit[i] * 0.04
        - m.poll[i] * 0.6 - m.crime[i] * 0.25 - Math.max(0, tn - 0.4) * 0.12, 0, 1);
    }
    updateApproval(c);
    flags.maps = false;
  }

  function desirability(c, i, z) {
    const m = c.m;
    const tr = m.roadDist[i] <= 1 && m.roadNear[i] >= 0 ? m.traffic[m.roadNear[i]] : 0;
    let d;
    if (z === Z_R) d = 0.1 + m.land[i] * 0.95 - m.poll[i] * 0.3 - m.crime[i] * 0.12 - Math.max(0, tr - 0.5) * 0.15;
    else if (z === Z_C) d = 0.08 + m.land[i] * 0.6 + Math.min(1, m.resDens[i]) * 0.3 + Math.min(0.6, tr) * 0.08 - m.crime[i] * 0.15 - Math.max(0, tr - 1) * 0.2;
    else d = 0.32 + Math.min(1, m.resDens[i]) * 0.2 + m.cover.fire[i] * 0.2 + m.cover.police[i] * 0.06 - m.crime[i] * 0.15 - Math.max(0, tr - 1) * 0.15;
    return clamp(d, 0, 1);
  }

  // Ce qui manque à un bâtiment pour monter de niveau (liste de textes)
  function upgradeNeeds(c, b) {
    const z = b.z, L = b.level + 1, i = bIdx(c, b), m = c.m, cv = m.cover;
    const out = [];
    if (L > ZONES[z].max) return out;
    if (!b.powered) out.push('Électricité');
    if (!b.watered) out.push('Eau courante');
    const pop = c.stats.pop || 0, T = 0.12;
    if (z === Z_R) {
      if (L >= 3 && cv.edu[i] < T) out.push('Une école à proximité');
      if (L >= 4 && cv.health[i] < T) out.push('Des soins (clinique ou hôpital)');
      if (L >= 4 && cv.police[i] < T) out.push('Un commissariat à proximité');
      if (L >= 5 && cv.fire[i] < T) out.push('Une caserne de pompiers');
      if (L >= 5 && pop < 4000) out.push('Une ville de 4 000 habitants');
    } else if (z === Z_C) {
      if (L >= 3 && cv.police[i] < T) out.push('Un commissariat à proximité');
      if (L >= 4 && cv.fire[i] < T) out.push('Une caserne de pompiers');
      if (L >= 4 && cv.edu[i] < T) out.push('Une école à proximité');
      if (L >= 5 && pop < 6000) out.push('Une ville de 6 000 habitants');
    } else {
      if (L >= 3 && cv.fire[i] < T) out.push('Une caserne de pompiers');
      if (L >= 4 && cv.police[i] < T) out.push('Un commissariat à proximité');
      if (L >= 4 && pop < 2500) out.push('Une ville de 2 500 habitants');
    }
    if (desirability(c, i, z) < DES_MIN[z][L]) {
      if (z === Z_R) out.push(m.poll[i] > 0.3 ? 'Moins de pollution' : 'Un quartier plus attractif (parcs, eau, services)');
      else if (z === Z_C) out.push(m.resDens[i] < 0.5 ? 'Plus d’habitants à proximité' : 'Un quartier plus attractif');
      else out.push('Pompiers et main-d’œuvre à proximité');
    }
    return out;
  }

  /* ---------- Totaux, demande, opinion ---------- */
  function updateTotals(c) {
    const s = c.stats;
    let pop = 0, jc = 0, ji = 0, pr = 0, pc = 0, pi = 0, abandoned = 0, unpow = 0, unwat = 0, nb = 0;
    const lv = { 1: [0, 0, 0, 0, 0, 0], 2: [0, 0, 0, 0, 0, 0], 3: [0, 0, 0, 0, 0, 0] };
    for (const b of c.buildings) {
      if (!b) continue;
      nb++;
      if (!b.z) { if (!b.powered && !isPlant(b)) unpow++; continue; }
      const o = occupancy(b);
      if (b.z === Z_R) pop += o; else if (b.z === Z_C) jc += o; else ji += o;
      const p = pendingCap(b);
      if (b.z === Z_R) pr += p; else if (b.z === Z_C) pc += p; else pi += p;
      if (b.abandoned) abandoned++;
      else if (!b.construct || b.prev) {
        lv[b.z][b.construct ? b.prev : b.level]++;
        if (!b.powered) unpow++;
        if (!b.watered && b.level >= 2) unwat++;
      }
    }
    s.pop = Math.round(pop); s.jobsC = Math.round(jc); s.jobsI = Math.round(ji);
    s.pendR = pr; s.pendC = pc; s.pendI = pi;
    s.workers = Math.round(pop * 0.5);
    s.jobs = s.jobsC + s.jobsI;
    s.unemployment = s.workers > 0 ? clamp((s.workers - s.jobs) / s.workers, 0, 1) : 0;
    s.abandoned = abandoned; s.unpowered = unpow; s.unwatered = unwat; s.buildings = nb;
    s.levels = lv;
    let ps = 0, pd = 0, ws = 0, wd = 0, iso = 0;
    for (const cp of c.m.pComps) { ps += cp.supply; pd += cp.demand; if (cp.supply > 0 && !cp.links) iso++; }
    s.isolatedPlants = iso;
    for (const cp of c.m.wComps) { ws += cp.supply; wd += cp.demand; }
    s.powerSupply = ps; s.powerDemand = pd; s.waterSupply = ws; s.waterDemand = wd;
    if (s.pop > c.maxPop) c.maxPop = s.pop;
  }

  function updateDemand(c, instant) {
    const s = c.stats;
    const P = s.pop + s.pendR, JC = s.jobsC + s.pendC, JI = s.jobsI + s.pendI;
    const workers = P * 0.5;
    // les termes en P représentent l'attractivité de la ville (immigration, marché extérieur)
    let r = (JC + JI - workers + 40 + P * 0.1) / (workers * 0.3 + 40);
    let cm = (P * 0.18 + JI * 0.05 - JC + 20) / (JC * 0.4 + 25);
    let ind = (P * 0.34 - JI + 30) / (JI * 0.4 + 30);
    r -= (c.taxes[1] - 9) * 0.08; cm -= (c.taxes[2] - 9) * 0.07; ind -= (c.taxes[3] - 9) * 0.07;
    r += (c.approval - 0.55) * 0.7;
    const t = instant ? 1 : 0.35;
    c.demand[1] = lerp(c.demand[1], clamp(r, -1, 1), t);
    c.demand[2] = lerp(c.demand[2], clamp(cm, -1, 1), t);
    c.demand[3] = lerp(c.demand[3], clamp(ind, -1, 1), t);
  }

  function updateApproval(c) {
    const m = c.m, s = c.stats || {};
    let sd = 0, sp = 0, cr = 0, po = 0;
    for (const b of c.buildings) {
      if (!b || b.z !== Z_R || b.abandoned) continue;
      const o = occupancy(b); if (!o) continue;
      const i = bIdx(c, b);
      sd += desirability(c, i, Z_R) * o; cr += m.crime[i] * o; po += m.poll[i] * o; sp += o;
    }
    if (sp === 0) { c.approval = lerp(c.approval, 0.62, 0.2); s.approvalWhy = []; return; }
    const avgD = sd / sp, avgC = cr / sp, avgP = po / sp;
    const nb = Math.max(1, s.buildings || 1);
    const taxPen = Math.max(0, c.taxes[1] - 9) * 0.022 + Math.max(0, c.taxes[2] - 9) * 0.008 + Math.max(0, c.taxes[3] - 9) * 0.008 - Math.max(0, 9 - c.taxes[1]) * 0.012;
    let bonus = 0;
    for (const b of c.buildings) if (b && b.type) {
      if (b.type === 'cityhall') bonus += 0.05;
      if (b.type === 'stadium') bonus += 0.06;
      if (b.type === 'monument') bonus += 0.05;
    }
    const target = 0.6 + (avgD - 0.35) * 0.7 - taxPen - (s.unemployment || 0) * 0.55
      - ((s.unpowered || 0) / nb) * 0.6 - ((s.unwatered || 0) / nb) * 0.4
      - avgC * 0.25 - avgP * 0.25 + Math.min(0.12, bonus);
    c.approval = clamp(lerp(c.approval, target, 0.15), 0.02, 0.98);
    // raisons principales (affichées dans les stats)
    s.approvalWhy = [
      ['Impôts', -taxPen], ['Chômage', -(s.unemployment || 0) * 0.55], ['Criminalité', -avgC * 0.25],
      ['Pollution', -avgP * 0.25], ['Pannes de courant', -((s.unpowered || 0) / nb) * 0.6],
      ['Manque d’eau', -((s.unwatered || 0) / nb) * 0.4], ['Qualité des quartiers', (avgD - 0.35) * 0.7], ['Monuments', Math.min(0.12, bonus)],
    ];
  }

  /* ---------- Croissance ---------- */
  function rebuildZoneTiles(c) {
    const out = [];
    for (let i = 0; i < c.N; i++) if (c.zone[i]) out.push(i);
    c.m.zoneTiles = Int32Array.from(out);
    flags.zones = false;
  }

  function construct(c, b, level) {
    b.prev = b.abandoned ? 0 : b.level;
    b.level = level;
    b.abandoned = false;
    b.construct = 6 + Math.floor(rnd() * 6);
    b.variant = Math.floor(rnd() * 4);
  }
  function abandon(c, b) {
    if (b.abandoned) return;
    b.abandoned = true; b.unpowered = 0; b.noroad = 0;
    flags.maps = true;
  }
  function downgrade(c, b) {
    if (b.level <= 1) { abandon(c, b); return; }
    b.level--; b.nowater = 0;
  }

  function growTile(c, i) {
    const z = c.zone[i];
    if (!z || c.rubble[i]) return;
    const m = c.m, d = c.demand[z];
    const bi = c.bldAt[i];
    if (bi < 0) {
      if (d <= 0.02 || m.roadDist[i] > 3) return;
      const comp = powerAvailAt(c, i, POWER_USE[z][1]);
      if (!comp) return;
      const des = desirability(c, i, z);
      if (rnd() < 0.016 * d * (0.4 + des)) {
        const b = addBuilding(c, { z, x: i % c.W, y: (i / c.W) | 0, level: 0 });
        construct(c, b, 1);
        b.prev = 0;
        comp.remain -= POWER_USE[z][1];
        b.powered = true;
        c.stats.pendR += z === Z_R ? CAP[1][1] : 0;
        c.stats.pendC += z === Z_C ? CAP[2][1] : 0;
        c.stats.pendI += z === Z_I ? CAP[3][1] : 0;
        updateDemand(c);
      }
      return;
    }
    const b = c.buildings[bi];
    if (!b || !b.z || b.construct > 0 || b.fire > 0) return;
    const access = m.roadDist[i] <= 3;
    if (b.abandoned) {
      if (d > 0.1 && access && b.powered && rnd() < 0.012) construct(c, b, 1);
      return;
    }
    if (!access) { if (++b.noroad > 40) abandon(c, b); return; }
    b.noroad = 0;
    if (!b.powered) { if (++b.unpowered > 90) abandon(c, b); return; }
    b.unpowered = 0;
    if (b.level >= 2 && !b.watered) { if (++b.nowater > 70) downgrade(c, b); }
    else b.nowater = 0;
    const des = desirability(c, i, z);
    if (d < -0.25 && rnd() < 0.004 * -d) { downgrade(c, b); return; }
    if (des < DES_MIN[z][b.level] - 0.2 && rnd() < 0.003) { downgrade(c, b); return; }
    if (d > 0.03 && b.level < ZONES[z].max && rnd() < 0.007 * (d + 0.15) * (0.2 + des)) {
      if (upgradeNeeds(c, b).length === 0) {
        construct(c, b, b.level + 1);
        updateTotals(c); updateDemand(c);
      }
    }
  }

  function growth(c) {
    if (flags.zones) rebuildZoneTiles(c);
    const zt = c.m.zoneTiles, n = zt.length;
    if (!n) return;
    const start = Math.floor(rnd() * n);
    for (let k = 0; k < n; k++) growTile(c, zt[(start + k) % n]);
  }

  /* ---------- Feu et catastrophes ---------- */
  function ignite(c, b) {
    if (!b || b.fire > 0 || b.construct) return false;
    b.fire = 1;
    UI.notify(`Incendie : ${buildingName(b)} !`, 'bad', bIdx(c, b));
    Audio2.play('alarm');
    return true;
  }
  function fireStep(c, b) {
    b.fire++;
    const i = bIdx(c, b), fc = c.m.cover.fire[i];
    if (fc > 0.12 && rnd() < fc * 0.13 * Math.min(1.2, fundingEff(c, 'pompiers'))) { b.fire = 0; return; }
    if (b.fire % 8 === 0 && rnd() < 0.15 * (1 - fc)) {
      const [dx, dy] = DIRS[Math.floor(rnd() * 4)];
      const x = b.x + (dx > 0 ? b.size : dx), y = b.y + (dy > 0 ? b.size : dy);
      if (inMap(c, x, y)) {
        const nb = bAt(c, idx(c, x, y));
        if (nb && nb !== b && nb.z && !nb.fire && !nb.construct) nb.fire = 1;
      }
    }
    if (b.fire > 40 + 30 * b.size) {
      UI.notify(`${buildingName(b)} a brûlé.`, 'bad', i);
      removeBuilding(c, b, true);
    }
  }
  function destroyAt(c, x, y, opts = {}) {
    if (!inMap(c, x, y)) return;
    const i = idx(c, x, y);
    const b = bAt(c, i);
    if (b) removeBuilding(c, b, true);
    c.trees[i] = 0;
    if (opts.lines) c.pline[i] = 0;
    if (opts.roads && c.road[i] && !c.terrain[i]) { c.road[i] = 0; c.rubble[i] = 50; }
    flags.net = true;
  }
  function startTornado(c, x, y) {
    const a = rnd() * Math.PI * 2;
    G.disaster = { x: x + 0.5, y: y + 0.5, dx: Math.cos(a), dy: Math.sin(a), life: 160 };
    UI.notify('Une tornade s’est formée !', 'bad', idx(c, clamp(x, 0, c.W - 1), clamp(y, 0, c.H - 1)));
    Audio2.play('alarm');
  }
  function tornadoStep(c) {
    const t = G.disaster;
    if (!t) return;
    t.life--;
    const a = Math.atan2(t.dy, t.dx) + (rnd() - 0.5) * 0.7;
    t.dx = Math.cos(a); t.dy = Math.sin(a);
    t.x += t.dx * 0.16; t.y += t.dy * 0.16;
    if (t.x < 0 || t.y < 0 || t.x >= c.W || t.y >= c.H || t.life <= 0) { G.disaster = null; return; }
    const x = Math.floor(t.x), y = Math.floor(t.y);
    if (rnd() < 0.5) destroyAt(c, x, y, { lines: true, roads: rnd() < 0.15 });
  }
  function startMeteor(c, x, y) {
    G.meteor = { x, y, t: 0, dur: 16 };
    Audio2.play('whoosh');
  }
  function meteorStep(c) {
    const mt = G.meteor;
    if (!mt) return;
    mt.t++;
    if (mt.t < mt.dur) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= 1.6) destroyAt(c, mt.x + dx, mt.y + dy, { lines: true, roads: true });
      else if (d <= 2.9 && inMap(c, mt.x + dx, mt.y + dy)) {
        const b = bAt(c, idx(c, mt.x + dx, mt.y + dy));
        if (b && rnd() < 0.6) b.fire = 1;
      }
    }
    UI.notify('Une météorite s’est écrasée sur la ville !', 'bad', idx(c, mt.x, mt.y));
    Audio2.play('boom');
    Render.shake(14);
    Render.burst(mt.x + 0.5, mt.y + 0.5);
    G.meteor = null;
  }

  /* ---------- Budget mensuel ---------- */
  function monthlyBudget(c) {
    const inc = { 1: 0, 2: 0, 3: 0 }, exp = {};
    for (const k in BUDGET_CATS) exp[k] = 0;
    for (const b of c.buildings) {
      if (!b) continue;
      if (b.z) {
        const o = occupancy(b);
        if (b.z === Z_R) inc[1] += o * c.taxes[1] * 0.05;
        else if (b.z === Z_C) inc[2] += o * c.taxes[2] * 0.07;
        else inc[3] += o * c.taxes[3] * 0.06;
      } else {
        const d = BUILDINGS[b.type];
        exp[d.cat] += d.upkeep * c.funding[d.cat] / 100;
      }
    }
    let roads = 0;
    for (let i = 0; i < c.N; i++) {
      if (c.road[i]) roads += (c.road[i] === 2 ? 1.2 : 0.5) + (c.terrain[i] ? 2.5 : 0);
      if (c.pline[i]) roads += 0.2;
    }
    exp.transports += roads * c.funding.transports / 100;
    let loans = 0;
    for (const l of c.loans) { loans += LOAN_PAYMENT; l.left--; }
    c.loans = c.loans.filter(l => l.left > 0);
    exp.emprunts = loans;
    const income = inc[1] + inc[2] + inc[3];
    let expense = 0;
    for (const k in exp) expense += exp[k];
    const net = income - expense;
    c.funds += net;
    c.lastMonth = { income: inc, expense: exp, net, totalIn: income, totalOut: expense };
    return net;
  }
  function estimateBudget(c) {
    // projection mensuelle avec les réglages actuels (pour la fenêtre budget)
    const saveFunds = c.funds, saveLoans = c.loans.map(l => ({ ...l })), saveLast = c.lastMonth;
    const r = monthlyBudget(c);
    const est = c.lastMonth;
    c.funds = saveFunds; c.loans = saveLoans; c.lastMonth = saveLast;
    return est;
  }

  function monthly(c) {
    const net = monthlyBudget(c);
    const s = c.stats;
    c.history.push({
      t: c.tick, pop: s.pop, funds: Math.round(c.funds), net: Math.round(net),
      jobs: s.jobs, r: +c.demand[1].toFixed(2), c: +c.demand[2].toFixed(2), i: +c.demand[3].toFixed(2), ap: +c.approval.toFixed(2),
    });
    if (c.history.length > 720) c.history.shift();
    // Paliers
    while (c.milestone + 1 < MILESTONES.length && s.pop >= MILESTONES[c.milestone + 1].pop) {
      c.milestone++;
      const ms = MILESTONES[c.milestone];
      c.funds += ms.bonus;
      const news = Object.keys(BUILDINGS).filter(k => BUILDINGS[k].unlock === ms.pop).map(k => BUILDINGS[k].name);
      if (ms.pop === 400) news.push('Avenue');
      UI.milestone(ms, news);
      Audio2.play('fanfare');
    }
    if (c.funds < 0 && c.history.length % 3 === 0) UI.notify('Les caisses sont vides ! Augmentez les impôts ou empruntez.', 'bad');
    // Incendies aléatoires (au plus un départ de feu par mois)
    if (c.options.disasters && s.pop >= 400) {
      const list = c.buildings.filter(b => b && !b.construct && !b.fire);
      if (list.length && rnd() < Math.min(0.85, 0.12 + list.length * 0.0005)) {
        const b = list[Math.floor(rnd() * list.length)];
        const base = b.z === Z_I ? 0.8 : b.z ? 0.4 : 0.1;
        const fc = c.m.cover.fire[bIdx(c, b)];
        if (rnd() < base * (1 - fc * 0.95)) ignite(c, b);
      }
      if (s.pop > 2500 && !G.disaster && rnd() < 0.005) startTornado(c, Math.floor(rnd() * c.W), Math.floor(rnd() * c.H));
    }
    if (c.tick % (DAYS_PER_MONTH * 12) === 0 && !G.titleMode) { Save.autosave(); }
    G.undo.length = 0;
    UI.onMonth();
  }

  /* ---------- Pas de simulation (1 jour) ---------- */
  function tick(c) {
    c.tick++;
    for (const b of c.buildings) {
      if (!b) continue;
      if (b.construct > 0 && --b.construct === 0) { b.prev = 0; flags.net = true; }
      if (b.fire > 0) fireStep(c, b);
    }
    if (c.tick % 5 === 0) {
      for (let i = 0; i < c.N; i++) if (c.rubble[i]) c.rubble[i] = Math.max(0, c.rubble[i] - 5);
    }
    if (flags.net || c.tick % 8 === 0) recomputeNetworks(c);
    if (flags.maps || c.tick % 12 === 0) recomputeMaps(c);
    updateTotals(c);
    updateDemand(c);
    growth(c);
    tornadoStep(c);
    meteorStep(c);
    if (c.tick % DAYS_PER_MONTH === 0) monthly(c);
  }

  function buildingName(b) {
    if (b.type) return BUILDINGS[b.type].name;
    if (b.abandoned) return 'Bâtiment abandonné';
    if (b.construct && !b.prev) return 'Chantier';
    return LEVEL_NAMES[b.z][b.construct ? b.prev : b.level];
  }

  function dateStr(c) {
    const m = Math.floor(c.tick / DAYS_PER_MONTH);
    return `${MONTHS[m % 12]} ${START_YEAR + Math.floor(m / 12)}`;
  }

  return {
    flags, init, tick, recomputeNetworks, recomputeMaps, updateTotals, updateDemand,
    addBuilding, removeBuilding, bAt, bIdx, occupancy, powerUse, waterUse, roadAccess, plantIsolated, pumpFactor,
    desirability, upgradeNeeds, buildingName, unlocked, ignite, startTornado, startMeteor,
    estimateBudget, dateStr, idx, inMap, isPlant, isWaterB,
    setRandom(f) { rnd = f; },
  };
})();
