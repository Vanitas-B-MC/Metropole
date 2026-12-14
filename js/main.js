'use strict';
/* ============================================================
   Démarrage, écran titre et boucle de jeu
   ============================================================ */

const Game = (() => {
  const $ = id => document.getElementById(id);
  let last = performance.now(), acc = 0, uiAcc = 0, driftT = 0;
  const keys = new Set();

  function setCity(c, opts = {}) {
    G.city = c;
    G.titleMode = false;
    document.body.classList.remove('titlemode');
    $('title').hidden = true;
    Sim.init(c);
    G.selected = -1; G.disaster = null; G.meteor = null;
    if (!opts.keepCamera) {
      G.undo.length = 0;
      Render.centerOn(c.W / 2, c.H / 2);
      Render.cam.zoom = 1;
      Render.resetEffects();
    }
    UI.inspect(-1);
    UI.setTool('inspect');
    UI.setSpeed(opts.keepCamera ? G.speed : 1);
    UI.tutorialCheck();
    UI.update(1);
  }

  function newGame(opts) {
    const c = createCity(opts);
    setCity(c);
    UI.notify(`Bienvenue à ${c.name}, Monsieur le Maire !`, 'good');
  }

  /* ---------- Ville de démonstration (écran titre) ---------- */
  function buildDemo() {
    const c = createCity({ name: 'Démo', size: 56, seed: 2027, mapType: 'lacs', difficulty: 'facile' });
    const W = c.W;
    c.terrain.fill(0); c.trees.fill(0);
    for (let y = 0; y < c.H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const edge = 40 + Math.sin(y * 0.25) * 2 + Math.sin(y * 0.07) * 3;
      if (x > edge) c.terrain[i] = 1;
      else if ((x < 9 && y > 36) || (y < 8 && x > 30) || (x < 6 && y < 10)) c.trees[i] = 1 + ((x * 7 + y * 3) % 3);
      else if (hash2(x, y, 9) < 0.03) c.trees[i] = 1;
    }
    c.funds = 1e9; c.options = { disasters: false, dayNight: true, sound: false }; c.tutorialDone = true;
    Sim.setRandom(mulberry32(42));
    Sim.init(c);
    const R = (x0, y0, x1, y1, k = 1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) c.road[y * W + x] = k; };
    const Zn = (x0, y0, x1, y1, z) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (!c.road[i] && !c.terrain[i]) { c.zone[i] = z; c.trees[i] = 0; } } };
    R(8, 24, 39, 24, 2);              // avenue principale
    for (const y of [12, 18, 30, 36]) R(8, y, 37, y);
    for (const x of [8, 15, 22, 29, 36]) R(x, 10, x, 40);
    Zn(9, 13, 14, 17, Z_R); Zn(9, 19, 14, 23, Z_R); Zn(16, 13, 21, 17, Z_R); Zn(23, 13, 28, 17, Z_R);
    Zn(16, 19, 21, 23, Z_C); Zn(23, 19, 28, 23, Z_C); Zn(9, 25, 14, 29, Z_C); Zn(16, 25, 21, 29, Z_R);
    Zn(23, 25, 28, 29, Z_R); Zn(30, 13, 35, 17, Z_R); Zn(30, 19, 35, 23, Z_C);
    Zn(9, 31, 14, 35, Z_I); Zn(16, 31, 21, 35, Z_I); Zn(30, 25, 35, 29, Z_R);
    const put = (type, x, y) => Sim.addBuilding(c, { type, x, y, size: BUILDINGS[type].size, level: 1, variant: 0 });
    for (let y = 37; y <= 39; y++) for (let x = 9; x <= 14; x++) c.zone[y * W + x] = 0;
    put('coal', 10, 37); put('gas', 16, 37); put('nuclear', 18, 37);
    put('pump', 37, 26); put('tower', 37, 20); put('tower', 37, 14); put('tower', 37, 16); put('tower', 37, 22);
    for (let y = 31; y <= 35; y++) for (let x = 23; x <= 35; x++) c.zone[y * W + x] = 0;
    put('school', 23, 31); put('police', 26, 31); put('fire', 23, 33); put('clinic', 26, 33);
    put('bigpark', 30, 31); put('plaza', 33, 31); put('park', 33, 34); put('park', 34, 34); put('wind', 34, 33);
    Sim.flags.zones = true;
    c.maxPop = 50000;
    for (let k = 0; k < 900; k++) Sim.tick(c);
    // vitrine : on remplit et on densifie le centre
    const rr = mulberry32(7);
    for (let i = 0; i < c.N; i++) if (c.zone[i] && c.bldAt[i] < 0) Sim.addBuilding(c, { z: c.zone[i], x: i % W, y: (i / W) | 0, level: 1, variant: Math.floor(rr() * 4) });
    for (const b of c.buildings) if (b) {
      b.construct = 0; b.prev = 0; b.fire = 0; b.abandoned = false;
      if (!b.z) continue;
      const d = Math.hypot(b.x - 22, b.y - 21);
      const L = d < 3.5 ? 5 : d < 6.5 ? 4 : d < 10 ? 3 : d < 14 ? 2 : 1;
      b.level = clamp(Math.max(b.level, L - (rr() < 0.55 ? 1 : 0) - (rr() < 0.2 ? 1 : 0)), 1, ZONES[b.z].max);
    }
    Sim.recomputeNetworks(c); Sim.recomputeMaps(c); Sim.updateTotals(c);
    c.history.length = 0;
    Sim.setRandom(Math.random);
    return c;
  }

  function showTitle() {
    $('title').hidden = false;
    document.body.classList.add('titlemode');
    UI.closeModal();
    G.titleMode = true;
    G.overlay = null; UI.setOverlay(null);
    try { G.city = buildDemo(); } catch (e) { console.error(e); G.city = null; }
    G.speed = 1; G.selected = -1;
    if (G.city) { Render.centerOn(24, 26); Render.cam.zoom = 1.25; Render.resetEffects(); }
    // liste des sauvegardes
    const loads = $('titleLoads');
    const items = [];
    for (const [slot, label] of [['manuelle', 'Continuer'], ['auto', 'Sauvegarde auto']]) {
      const m = Save.meta(slot);
      if (m) items.push(`<button data-slot="${slot}">${label} : <b>${escapeHtml(m.name)}</b><small>${escapeHtml(m.date)} · ${fmtNum(m.pop)} habitants</small></button>`);
    }
    items.push('<button data-slot="import">Importer un code de sauvegarde<small>Pour reprendre une partie copiée ailleurs</small></button>');
    loads.innerHTML = items.join('');
    loads.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.slot === 'import') { importDialog(); return; }
      const c = Save.load(b.dataset.slot);
      if (c) setCity(c); else UI.notify('Chargement impossible.', 'bad');
    };
  }
  function importDialog() {
    $('modalTitle').textContent = 'Importer une partie';
    $('modalBody').innerHTML = `<textarea id="impBox" placeholder="Collez ici le code (MTP1…)"></textarea><div class="actions"><button class="btn primary" id="impGo">Importer</button></div>`;
    $('modal').hidden = false;
    $('impGo').onclick = async () => {
      try { const c = await Save.importCode($('impBox').value); UI.closeModal(); setCity(c); }
      catch (e) { $('impBox').value = ''; $('impBox').placeholder = 'Code invalide, réessayez.'; }
    };
  }

  function initTitleForm() {
    const sel = $('ngType');
    sel.innerHTML = Object.entries(MAP_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    const rollSeed = () => { $('ngSeed').value = Math.floor(Math.random() * 999999); };
    rollSeed();
    $('ngDice').onclick = rollSeed;
    $('newGame').addEventListener('submit', e => {
      e.preventDefault();
      Audio2.unlock();
      const seed = parseInt($('ngSeed').value, 10);
      newGame({
        name: $('ngName').value.trim() || 'Nouvelle ville',
        size: +$('ngSize').value,
        mapType: sel.value,
        difficulty: $('ngDiff').value,
        seed: Number.isFinite(seed) ? seed : Math.floor(Math.random() * 999999),
      });
    });
  }

  /* ---------- Boucle ---------- */
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const c = G.city;
    if (c) {
      if (!G.titleMode) {
        const sp = 650 / Render.cam.zoom * dt;
        if (keys.has('arrowleft') || keys.has('q') || keys.has('a')) Render.cam.x -= sp;
        if (keys.has('arrowright') || keys.has('d')) Render.cam.x += sp;
        if (keys.has('arrowup') || keys.has('z') || keys.has('w')) Render.cam.y -= sp;
        if (keys.has('arrowdown') || keys.has('s')) Render.cam.y += sp;
        if (keys.size) Render.clampCam();
      } else {
        driftT += dt;
        Render.cam.x += Math.cos(driftT * 0.05) * 6 * dt;
        Render.cam.y += Math.sin(driftT * 0.04) * 3 * dt;
      }
      if (G.speed > 0) {
        acc += dt * 1000;
        const step = SPEEDS[G.speed];
        let n = 0;
        while (acc >= step && n < 6) { Sim.tick(c); acc -= step; n++; }
        if (n >= 6) acc = 0;
      } else acc = 0;
    }
    Render.frame(dt);
    uiAcc += dt;
    if (uiAcc > 0.25 && !G.titleMode) { UI.update(uiAcc); uiAcc = 0; }
    requestAnimationFrame(loop);
  }

  function boot() {
    Render.init($('view'), $('minimap'));
    Tools.attach($('view'));
    UI.init();
    initTitleForm();
    window.addEventListener('keydown', e => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.ctrlKey || e.metaKey) return;
      keys.add(e.key.toLowerCase());
      if (e.key.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => keys.clear());
    showTitle();
    requestAnimationFrame(loop);
  }

  return { boot, setCity, newGame, showTitle };
})();

window.addEventListener('DOMContentLoaded', Game.boot);
