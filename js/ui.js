'use strict';
/* ============================================================
   Interface : barre du haut, outils, inspecteur, fenêtres
   ============================================================ */

const UI = (() => {
  const $ = id => document.getElementById(id);
  let openCat = null, inspTimer = 0, tutTimer = 0, tickerTimer = 0, tickerList = [], tickerPos = 0;
  let lastPointer = [0, 0], prevSpeed = 1;
  const recent = new Map();

  const SVG = {
    inspect: '<svg viewBox="0 0 24 24"><path d="M5 2.5l13.5 8.2-5.8 1.4 3.6 7.3-2.7 1.3-3.6-7.4L5 17.5z" fill="#fff" stroke="#0d2b52" stroke-width="1.2" stroke-linejoin="round"/></svg>',
    bulldoze: '<svg viewBox="0 0 32 32"><rect x="8" y="6" width="8" height="7" rx="1" fill="#9fd0ff" stroke="#f2b630" stroke-width="2"/><rect x="6" y="12" width="15" height="8" rx="1.5" fill="#f2b630"/><rect x="4" y="20" width="19" height="7" rx="3.5" fill="#2b2f36"/><circle cx="8" cy="23.5" r="1.8" fill="#777"/><circle cx="19" cy="23.5" r="1.8" fill="#777"/><path d="M21 14h3l4 13h-6z" fill="#d9d9d9" stroke="#888"/></svg>',
    dezone: '<svg viewBox="0 0 32 32"><path d="M16 5l12 11-12 11L4 16z" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="3 2"/><path d="M11 11l10 10M21 11L11 21" stroke="#ff6b3d" stroke-width="3" stroke-linecap="round"/></svg>',
    dFire: '<svg viewBox="0 0 32 32"><path d="M16 3c2 6 9 8 9 16a9 9 0 0 1-18 0c0-5 3-7 4-10 1 3 2 4 3 4 0-4 0-7 2-10z" fill="#ff7a2e"/><path d="M16 15c1 3 5 4 5 8a5 5 0 0 1-10 0c0-3 2-4 3-6 0 2 1 2 2 2z" fill="#ffd34a"/></svg>',
    dMeteor: '<svg viewBox="0 0 32 32"><path d="M4 4l14 11M8 3l12 9M3 9l12 9" stroke="#ffb35a" stroke-width="2.4" stroke-linecap="round"/><circle cx="21" cy="21" r="7" fill="#8a6b52" stroke="#ffb35a" stroke-width="2"/><circle cx="19" cy="19" r="1.6" fill="#5e4636"/><circle cx="23.5" cy="22.5" r="1.3" fill="#5e4636"/></svg>',
    dTornado: '<svg viewBox="0 0 32 32" stroke="#dfe6ee" stroke-width="2.6" stroke-linecap="round"><path d="M4 6h24M7 11h18M9 16h13M12 21h9M14 26h5"/></svg>',
    disaster: null,
    pause: '<svg viewBox="0 0 20 16"><rect x="4" y="2" width="4" height="12" rx="1"/><rect x="12" y="2" width="4" height="12" rx="1"/></svg>',
    s1: '<svg viewBox="0 0 20 16"><path d="M6 2l9 6-9 6z"/></svg>',
    s2: '<svg viewBox="0 0 20 16"><path d="M2 2l8 6-8 6zM10 2l8 6-8 6z"/></svg>',
    s3: '<svg viewBox="0 0 20 16"><path d="M0 3l6.5 5L0 13zM6.5 3L13 8l-6.5 5zM13 3l6.5 5-6.5 5z"/></svg>',
  };
  SVG.disaster = SVG.dFire;

  function iconHTML(t) {
    if (SVG[t]) return `<span class="ico">${SVG[t]}</span>`;
    let src = '';
    if (BUILDINGS[t]) src = Sprites.icon(t);
    else if (t === 'road') src = Sprites.groundIcon(Sprites.road(1, 5, 0));
    else if (t === 'avenue') src = Sprites.groundIcon(Sprites.road(2, 5, 0));
    else if (t === 'pline') src = Sprites.icon('pole0');
    else if (t === 'trees') src = Sprites.icon('tree3_1');
    else if (TOOL_INFO[t] && TOOL_INFO[t].zone) src = zoneIcon(TOOL_INFO[t].zone);
    return `<img src="${src}" alt="">`;
  }
  const zoneIcons = {};
  function zoneIcon(z) {
    if (zoneIcons[z]) return zoneIcons[z];
    const c = document.createElement('canvas');
    c.width = c.height = 104;
    const g = c.getContext('2d');
    const s = Sprites.zoneTile(z), gr = Sprites.grass(0);
    g.drawImage(gr.canvas, 4, 30, 96, 96 * gr.canvas.height / gr.canvas.width);
    g.drawImage(s.canvas, 4, 30, 96, 96 * s.canvas.height / s.canvas.width);
    g.fillStyle = '#fff'; g.font = '900 34px Overpass, sans-serif'; g.textAlign = 'center';
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 5;
    g.strokeText(ZONES[z].key, 52, 66); g.fillText(ZONES[z].key, 52, 66);
    return (zoneIcons[z] = c.toDataURL());
  }
  function catIcon(cat) {
    const map = { inspect: 'inspect', bulldoze: 'bulldoze', roads: 'road', zones: 'zoneR', power: 'wind', water: 'tower', safety: 'police', edu: 'school', leisure: 'park', special: 'cityhall', disaster: 'disaster' };
    const t = map[cat.id];
    if (SVG[t]) return SVG[t];
    return iconHTML(t).replace('<span class="ico">', '').replace('</span>', '');
  }

  /* ---------- Initialisation ---------- */
  function init() {
    // barre d'outils
    const tb = $('toolbar');
    tb.innerHTML = TOOLBAR.map(cat => `<button data-cat="${cat.id}" title="${escapeHtml(cat.name)}" aria-label="${escapeHtml(cat.name)}">${catIcon(cat)}</button>`).join('');
    tb.addEventListener('click', e => {
      const btn = e.target.closest('button[data-cat]');
      if (!btn) return;
      const cat = TOOLBAR.find(c => c.id === btn.dataset.cat);
      Audio2.unlock(); Audio2.play('click');
      if (cat.single) { closeFlyout(); setTool(cat.single); return; }
      if (openCat === cat.id) closeFlyout(); else openFlyout(cat);
    });
    // vitesses
    document.querySelectorAll('.speeds button').forEach(b => {
      const s = +b.dataset.speed;
      b.innerHTML = [SVG.pause, SVG.s1, SVG.s2, SVG.s3][s];
      b.addEventListener('click', () => { Audio2.unlock(); setSpeed(s); });
    });
    $('btnBudget').onclick = openBudget;
    $('btnStats').onclick = openStats;
    $('btnMenu').onclick = openMenu;
    $('btnHelp').onclick = openHelp;
    $('btnOverlay').onclick = toggleOverlayMenu;
    $('modalClose').onclick = closeModal;
    $('modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') closeModal(); });
    $('minimap').addEventListener('pointerdown', e => {
      const r = e.target.getBoundingClientRect();
      Render.minimapClick(e.clientX - r.left, e.clientY - r.top);
      const mv = ev => Render.minimapClick(ev.clientX - r.left, ev.clientY - r.top);
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    });
    $('notifs').addEventListener('click', e => {
      const n = e.target.closest('.notif');
      if (n && n.dataset.tile) {
        const i = +n.dataset.tile, c = G.city;
        Render.centerOn(i % c.W + 0.5, Math.floor(i / c.W) + 0.5);
        inspect(i);
      }
    });
    window.addEventListener('pointermove', e => { lastPointer = [e.clientX, e.clientY]; }, { passive: true });
    window.addEventListener('keydown', onKey);
  }

  /* ---------- Outils ---------- */
  function setTool(t) {
    G.tool = t;
    Tools.cancel();
    document.querySelectorAll('#toolbar button').forEach(b => {
      const cat = TOOLBAR.find(c => c.id === b.dataset.cat);
      b.classList.toggle('on', cat.single === t || (cat.tools || []).includes(t));
    });
    document.querySelectorAll('#flyout .tool').forEach(el => el.classList.toggle('on', el.dataset.tool === t));
    $('view').classList.toggle('inspect', t === 'inspect');
    const chip = $('toolchip');
    if (t === 'inspect') { chip.hidden = true; }
    else {
      const name = (BUILDINGS[t] || TOOL_INFO[t]).name;
      let hint;
      if (Tools.LINE_TOOLS.includes(t)) hint = 'cliquer-glisser pour tracer';
      else if (Tools.AREA_TOOLS.includes(t)) hint = 'cliquer-glisser une surface';
      else if (BUILDINGS[t]) hint = 'cliquer pour placer';
      else hint = 'cliquer sur la carte';
      chip.innerHTML = `<b>${escapeHtml(name)}</b> · ${hint} · clic droit pour déplacer la vue · <span class="kbd">Échap</span>`;
      chip.hidden = false;
    }
    Tools.updatePreview();
  }
  function openFlyout(cat) {
    openCat = cat.id;
    const c = G.city;
    const f = $('flyout');
    f.innerHTML = `<h3>${escapeHtml(cat.name)}</h3>` + cat.tools.map(t => {
      const d = BUILDINGS[t] || TOOL_INFO[t];
      const locked = c && !Sim.unlocked(c, t);
      let meta = '';
      if (BUILDINGS[t]) meta = `<span class="cost">${fmtMoney(d.cost)}</span> · entretien ${fmtMoney(d.upkeep)}/mois${d.power ? ` · ${d.power} MW` : ''}${d.water ? ` · ${d.water} m³` : ''}${d.radius ? ` · rayon ${d.radius}` : ''}`;
      else if (d.cost) meta = `<span class="cost">${fmtMoney(d.cost)}</span> par case`;
      if (d.key) meta += ` · <span class="kbd">${d.key}</span>`;
      const lockTxt = locked ? `<p>Débloqué à ${fmtNum(d.unlock)} habitants.</p>` : `<p>${escapeHtml(d.desc || '')}</p>`;
      return `<button class="tool${locked ? ' locked' : ''}${G.tool === t ? ' on' : ''}" data-tool="${t}">${iconHTML(t)}<div><b>${escapeHtml(d.name)}</b><div class="meta">${meta}</div>${lockTxt}</div></button>`;
    }).join('');
    f.hidden = false;
    f.onclick = e => {
      const el = e.target.closest('.tool');
      if (!el) return;
      Audio2.play('click');
      setTool(el.dataset.tool);
      closeFlyout();
    };
    document.querySelectorAll('#toolbar button').forEach(b => { if (b.dataset.cat === cat.id) b.classList.add('on'); });
  }
  function closeFlyout() {
    openCat = null;
    $('flyout').hidden = true;
    setTool(G.tool);
  }

  function setSpeed(s) {
    if (s > 0) prevSpeed = s;
    G.speed = s;
    document.querySelectorAll('.speeds button').forEach(b => b.classList.toggle('on', +b.dataset.speed === s));
  }

  /* ---------- Clavier ---------- */
  function onKey(e) {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (!G.city || !$('title').hidden) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'escape') {
      if (!$('modal').hidden) closeModal();
      else if (!$('overlayMenu').hidden) $('overlayMenu').hidden = true;
      else if (openCat) closeFlyout();
      else if (G.tool !== 'inspect') setTool('inspect');
      else if (G.selected >= 0) inspect(-1);
      return;
    }
    if (!$('modal').hidden) return;
    const map = { b: 'bulldoze', v: 'road', n: 'avenue', l: 'pline', r: 'zoneR', c: 'zoneC', i: 'zoneI', x: 'dezone', t: 'trees' };
    if (k === ' ' || k === 'p') { e.preventDefault(); setSpeed(G.speed ? 0 : prevSpeed); }
    else if (k === '1' || k === '2' || k === '3') setSpeed(+k);
    else if (map[k]) { closeFlyout(); setTool(map[k]); }
    else if (k === 'm') toggleOverlayMenu();
    else if (k === 'f') openBudget();
    else if (k === 'g') openStats();
    else if (k === 'h') openHelp();
    else if (k === '+' || k === '=') Render.zoomAt(Render.size[0] / 2, Render.size[1] / 2, 1.2);
    else if (k === '-') Render.zoomAt(Render.size[0] / 2, Render.size[1] / 2, 1 / 1.2);
  }
  function undo() {
    const s = G.undo.pop();
    if (!s) { notify('Rien à annuler.', 'info'); return; }
    Save.restore(s);
    notify('Dernière action annulée.', 'info');
  }

  /* ---------- Mise à jour périodique ---------- */
  function update(dt) {
    const c = G.city;
    if (!c) return;
    const s = c.stats;
    $('cityName').textContent = c.name;
    $('cityRank').textContent = MILESTONES[c.milestone].name;
    $('date').textContent = Sim.dateStr(c);
    const fb = $('funds');
    fb.textContent = fmtMoney(c.funds);
    fb.classList.toggle('neg', c.funds < 0);
    const net = c.lastMonth && c.lastMonth.net;
    const d = $('delta');
    if (net !== undefined && c.history.length) {
      d.textContent = (net >= 0 ? '+' : '−') + fmtMoney(Math.abs(net)) + '/mois';
      d.className = net >= 0 ? 'pos' : 'neg';
    } else d.textContent = '';
    $('pop').textContent = fmtNum(s.pop);
    $('approval').textContent = Math.round(c.approval * 100) + ' %';
    const bars = document.querySelectorAll('#rci .bar i');
    [1, 2, 3].forEach((z, k) => {
      const v = clamp(c.demand[z], -1, 1);
      const el = bars[k];
      if (v >= 0) { el.style.bottom = '50%'; el.style.top = ''; el.style.height = (v * 50) + '%'; el.style.opacity = 1; }
      else { el.style.top = '50%'; el.style.bottom = ''; el.style.height = (-v * 50) + '%'; el.style.opacity = 0.55; }
    });
    inspTimer += dt;
    if (inspTimer > 0.5 && G.selected >= 0) { inspTimer = 0; renderInspector(); }
    tutTimer += dt;
    if (tutTimer > 1) { tutTimer = 0; tutorialCheck(); }
    tickerTimer -= dt;
    if (tickerTimer <= 0) { tickerTimer = 9; nextTicker(); }
  }

  /* ---------- Notifications ---------- */
  function notify(text, kind = 'info', tile) {
    if (G.titleMode) return;
    const key = text;
    const now = performance.now();
    if (recent.has(key) && now - recent.get(key) < 4000) return;
    recent.set(key, now);
    const box = $('notifs');
    const el = document.createElement('div');
    el.className = `notif ${kind}${tile !== undefined && tile >= 0 ? ' link' : ''}`;
    if (tile !== undefined && tile >= 0) { el.dataset.tile = tile; el.title = 'Cliquer pour voir'; }
    el.textContent = text;
    box.prepend(el);
    while (box.children.length > 5) box.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 7000);
    setTimeout(() => el.remove(), 7600);
    if (kind === 'good') Audio2.play('notify');
  }
  function milestone(ms, news) {
    if (G.titleMode) return;
    const b = $('banner');
    b.innerHTML = `<small>Nouveau palier atteint</small><b>${escapeHtml(G.city.name)} devient : ${escapeHtml(ms.name)}</b><p>Prime de l’État : ${fmtMoney(ms.bonus)}${news.length ? ' · Débloqué : ' + news.map(escapeHtml).join(', ') : ''}</p>`;
    b.hidden = false;
    clearTimeout(milestone.t);
    milestone.t = setTimeout(() => { b.hidden = true; }, 6500);
    if (openCat) openFlyout(TOOLBAR.find(c => c.id === openCat));
  }
  function cursorTip(text, bad) {
    const el = $('cursorTip');
    if (!text) { el.hidden = true; return; }
    el.textContent = text;
    el.classList.toggle('bad', !!bad);
    el.hidden = false;
    moveTip(lastPointer[0], lastPointer[1]);
  }
  function moveTip(x, y) {
    const el = $('cursorTip');
    if (el.hidden) return;
    el.style.left = (x + 16) + 'px';
    el.style.top = (y + 18) + 'px';
  }
  function floatCost(n) {
    const el = document.createElement('div');
    el.className = 'floatcost';
    el.textContent = (n < 0 ? '−' : '+') + fmtMoney(Math.abs(n));
    el.style.left = (lastPointer[0] + 10) + 'px';
    el.style.top = (lastPointer[1] - 20) + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1300);
  }

  /* ---------- Conseiller ---------- */
  const FLAVOR = [
    'Le marché du dimanche attire les foules sur la place.',
    'La boulangerie du centre remporte le prix de la meilleure baguette du canton.',
    'Le club de pétanque réclame un nouveau terrain ombragé.',
    'Un festival de musique est annoncé pour l’été prochain.',
    'Les pigeons de la ville demandent davantage de statues.',
    'La fanfare municipale répète tous les jeudis soir.',
    'Une brocante géante est prévue le premier dimanche du mois.',
  ];
  function advisorMessages(c) {
    const s = c.stats, out = [];
    let roads = 0, zones = 0;
    for (let i = 0; i < c.N; i++) { if (c.road[i]) roads++; if (c.zone[i]) zones++; }
    if (!roads) out.push('Commencez par tracer une route (outil Routes), puis zonez de chaque côté.');
    else if (!zones) out.push('Délimitez des zones résidentielles, commerciales et industrielles le long des routes.');
    if (s.isolatedPlants) out.push('Une centrale n’est reliée à rien : elle doit toucher une route, une ligne électrique ou un bâtiment.');
    if (zones && s.powerSupply === 0) out.push('Sans électricité, rien ne se construit : posez une éolienne ou une centrale reliée à la route.');
    else if (s.powerDemand > s.powerSupply * 0.92 && s.powerDemand > 0) out.push('Le réseau électrique sature : construisez une nouvelle centrale.');
    if (s.pop > 60 && s.waterSupply === 0) out.push('Pas d’eau courante : les maisons ne dépasseront pas le premier niveau. Un château d’eau ?');
    else if (s.waterDemand > s.waterSupply * 0.92 && s.waterDemand > 0) out.push('Le réseau d’eau est à bout : ajoutez une pompe ou un château d’eau.');
    if (s.unpowered > 0) out.push(`${s.unpowered} bâtiment(s) privé(s) d’électricité.`);
    if (c.demand[1] > 0.5) out.push('Forte demande de logements : zonez du résidentiel.');
    if (c.demand[2] > 0.5) out.push('Les habitants réclament des commerces et des bureaux.');
    if (c.demand[3] > 0.5) out.push('Des entreprises cherchent des terrains industriels.');
    if (s.unemployment > 0.15 && s.pop > 100) out.push(`Chômage à ${Math.round(s.unemployment * 100)} % : il manque des emplois (zones C et I).`);
    if (s.pop > 350 && !c.buildings.some(b => b && b.type === 'school')) out.push('Sans école, les quartiers resteront des maisons : construisez-en une.');
    if (s.pop > 800 && !c.buildings.some(b => b && b.type === 'police')) out.push('La criminalité monte : un commissariat rassurerait les habitants.');
    if (s.pop > 800 && !c.buildings.some(b => b && b.type === 'fire')) out.push('Aucune caserne de pompiers : un incendie pourrait tout ravager.');
    if (c.taxes[1] > 12) out.push('Les impôts résidentiels sont élevés, la population grogne.');
    if (c.funds < 1000) out.push('Trésorerie basse : surveillez le budget (touche F).');
    if (s.abandoned > 3) out.push(`${s.abandoned} bâtiments abandonnés : vérifiez routes, électricité et demande.`);
    let jam = 0, rc = 0;
    for (let i = 0; i < c.N; i++) if (c.road[i]) { rc++; if (c.m.traffic[i] > 1) jam++; }
    if (rc && jam / rc > 0.08) out.push('Embouteillages : remplacez des routes par des avenues ou posez une gare routière.');
    if (!out.length || Math.random() < 0.25) out.push(FLAVOR[Math.floor(Math.random() * FLAVOR.length)]);
    return out;
  }
  function nextTicker() {
    tickerList = advisorMessages(G.city);
    $('tickerText').textContent = tickerList[tickerPos++ % tickerList.length] || '';
  }
  function onMonth() {
    if (!$('modal').hidden && $('modal').dataset.kind === 'budget') refreshBudgetNumbers();
  }

  /* ---------- Tutoriel ---------- */
  const STEPS = [
    ['Tracez une route', c => { let n = 0; for (let i = 0; i < c.N; i++) if (c.road[i]) n++; return n >= 6; }],
    ['Zonez du R, du C et du I le long de la route', c => { const n = [0, 0, 0, 0]; for (let i = 0; i < c.N; i++) n[c.zone[i]]++; return n[1] >= 3 && n[2] >= 2 && n[3] >= 2; }],
    ['Construisez une centrale reliée à la route (Énergie)', c => c.m.pComps.some(p => p.supply > 0 && p.demand > 0) || c.stats.powerSupply > 0 && c.buildings.some(b => b && b.z && b.powered)],
    ['Posez un château d’eau au bord de la route (Eau)', c => c.stats.waterSupply > 0],
    ['Lancez le temps et atteignez 100 habitants', c => c.stats.pop >= 100],
  ];
  function tutorialCheck() {
    const c = G.city, el = $('tutorial');
    if (!c || c.tutorialDone) { el.hidden = true; return; }
    const done = STEPS.map(s => s[1](c));
    if (done.every(Boolean)) {
      c.tutorialDone = true; el.hidden = true;
      notify('Bravo, la ville est lancée ! Pensez à l’école, à la police et aux pompiers.', 'good');
      return;
    }
    el.innerHTML = `<button class="x" aria-label="Masquer">×</button><h4>Premiers pas</h4><ol>${STEPS.map((s, k) => `<li class="${done[k] ? 'done' : ''}">${s[0]}</li>`).join('')}</ol>`;
    el.querySelector('.x').onclick = () => { c.tutorialDone = true; el.hidden = true; };
    el.hidden = G.selected >= 0;
  }

  /* ---------- Inspecteur ---------- */
  function inspect(i) {
    G.selected = i;
    if (i < 0) { $('inspector').hidden = true; tutorialCheck(); return; }
    $('tutorial').hidden = true;
    renderInspector();
  }
  function meter(label, v, col, txt) {
    v = clamp(v, 0, 1);
    return `<div class="meter"><span>${label}</span><div class="track"><i style="width:${(v * 100).toFixed(0)}%;background:${col}"></i></div><em>${txt !== undefined ? txt : Math.round(v * 100)}</em></div>`;
  }
  const yes = (b, t1 = 'Oui', t2 = 'Non') => b ? `<b class="ok">${t1}</b>` : `<b class="ko">${t2}</b>`;
  function renderInspector() {
    const c = G.city, i = G.selected, el = $('inspector');
    if (!c || i < 0) { el.hidden = true; return; }
    const m = c.m, b = Sim.bAt(c, i), x = i % c.W, y = (i / c.W) | 0;
    let h = '<button class="x" id="inspClose" aria-label="Fermer">×</button>';
    const cov = (bi) => meter('Police', m.cover.police[bi], '#4a7fe0') + meter('Pompiers', m.cover.fire[bi], '#e8603a') + meter('Santé', m.cover.health[bi], '#e0508a') + meter('Éducation', m.cover.edu[bi], '#9a62e0');
    if (b && b.z) {
      const bi = Sim.bIdx(c, b), lvl = b.construct ? b.prev : b.level, max = ZONES[b.z].max;
      const occ = Math.round(Sim.occupancy(b)), cap = lvl ? CAP[b.z][lvl] : 0;
      h += `<h3>${escapeHtml(Sim.buildingName(b))}</h3><div class="sub">${ZONES[b.z].name} · niveau ${lvl || '—'} sur ${max}</div>`;
      h += `<div class="lvl">${Array.from({ length: max }, (_, k) => `<i class="${k < lvl ? 'on' : ''}"></i>`).join('')}</div>`;
      if (b.fire) h += `<div class="needs"><b class="ko">En feu !</b>${m.cover.fire[bi] > 0.15 ? 'Les pompiers interviennent.' : 'Aucune caserne à portée.'}</div>`;
      if (b.construct) h += `<div class="needs"><b>Chantier en cours</b>${b.prev ? `Agrandissement vers « ${LEVEL_NAMES[b.z][b.level]} ».` : `Futur « ${LEVEL_NAMES[b.z][b.level]} ».`}</div>`;
      h += `<div class="kv"><span>${b.z === Z_R ? 'Habitants' : 'Emplois'}</span><b>${occ} / ${cap}</b>`;
      h += `<span>Électricité</span>${yes(b.powered)}<span>Eau courante</span>${yes(b.watered)}<span>Accès routier</span>${yes(m.roadDist[bi] <= 3)}</div>`;
      h += meter('Attractivité', Sim.desirability(c, bi, b.z), '#ff9d4a');
      h += meter('Valeur foncière', m.land[bi], '#5fd38a');
      h += meter('Pollution', m.poll[bi], '#b07a4a');
      h += meter('Criminalité', m.crime[bi], '#e04a5a');
      h += cov(bi);
      if (b.abandoned) {
        const why = [];
        if (m.roadDist[bi] > 3) why.push('plus d’accès routier');
        if (!b.powered) why.push('pas d’électricité');
        if (c.demand[b.z] < 0) why.push('demande trop faible');
        h += `<div class="needs"><b>Abandonné</b>${why.length ? 'Causes probables : ' + why.join(', ') + '.' : 'Il pourra revivre si les conditions s’améliorent.'}</div>`;
      } else if (!b.construct && lvl < max) {
        const needs = Sim.upgradeNeeds(c, b);
        h += needs.length ? `<div class="needs"><b>Pour évoluer, il faut :</b><ul>${needs.map(n => `<li>${escapeHtml(n)}</li>`).join('')}</ul></div>`
          : `<div class="needs"><b class="ok">Prêt à évoluer</b>Il grandira si la demande ${ZONES[b.z].key} reste positive.</div>`;
      }
      h += `<div class="actions"><button class="btn danger" id="inspDemo">Démolir (${fmtMoney(10)})</button></div>`;
    } else if (b) {
      const d = BUILDINGS[b.type], bi = Sim.bIdx(c, b);
      h += `<h3>${escapeHtml(d.name)}</h3><div class="sub">${escapeHtml(d.desc)}</div>`;
      if (b.fire) h += `<div class="needs"><b class="ko">En feu !</b></div>`;
      h += `<div class="kv"><span>Entretien</span><b>${fmtMoney(d.upkeep * c.funding[d.cat] / 100)}/mois</b>`;
      h += `<span>Financement</span><b>${c.funding[d.cat]} %</b>`;
      if (d.power) {
        const comp = m.pComps[m.pComp[bi]];
        h += `<span>Production</span><b>${Math.round(d.power * Math.min(1, c.funding.energie / 100))} MW</b>`;
        if (comp) h += `<span>Réseau : consommation</span><b>${Math.round(comp.demand)} / ${Math.round(comp.supply)} MW</b>`;
        if (Sim.plantIsolated(c, b)) h += `</div><div class="needs"><b class="ko">Centrale isolée</b>Elle doit toucher une route, une ligne électrique ou un bâtiment pour alimenter la ville.</div><div>`;
      } else {
        h += `<span>Électricité</span>${yes(b.powered)}`;
      }
      if (d.water) {
        const wcomp = m.wComp[bi] >= 0 ? m.wComps[m.wComp[bi]] : null;
        const f = b.type === 'pump' ? Sim.pumpFactor(c, b) : 1;
        h += `<span>Débit</span><b>${Math.round(d.water * f * (b.powered ? 1 : 0))} m³</b>`;
        if (wcomp) h += `<span>Réseau : consommation</span><b>${Math.round(wcomp.demand)} / ${Math.round(wcomp.supply)} m³</b>`;
        else h += `<span>Réseau</span><b class="ko">Non relié à une route</b>`;
        if (b.type === 'pump' && f < 1) h += `<span>Emplacement</span><b class="ko">Loin de l’eau (30 %)</b>`;
      }
      if (d.radius) {
        const ra = Sim.roadAccess(c, b);
        h += `<span>Accès routier</span>${yes(ra)}<span>Rayon d’action</span><b>${d.radius} cases</b>`;
        if (!ra && d.cover !== 'park') h += `</div><div class="needs"><b class="ko">Sans route, ce service ne fonctionne pas.</b>Tracez une route qui touche le bâtiment.</div><div>`;
      }
      h += '</div>';
      h += `<div class="actions"><button class="btn danger" id="inspDemo">Démolir (${fmtMoney(10 * b.size * b.size)})</button></div>`;
    } else {
      let title = 'Terrain', sub = '', extra = '';
      if (c.terrain[i] && c.road[i]) { title = c.road[i] === 2 ? 'Pont (avenue)' : 'Pont'; }
      else if (c.terrain[i]) { title = 'Eau'; sub = 'On peut y construire des ponts et des lignes électriques.'; }
      else if (c.road[i]) title = c.road[i] === 2 ? 'Avenue' : 'Route';
      else if (c.zone[i]) {
        const z = c.zone[i];
        title = `Zone ${ZONES[z].name.toLowerCase()} vide`;
        const why = [];
        if (m.roadDist[i] > 3) why.push('Aucune route à moins de 3 cases');
        let pw = false;
        for (const [dx, dy] of DIRS) { const xx = x + dx, yy = y + dy; if (Sim.inMap(c, xx, yy)) { const p = m.pComp[Sim.idx(c, xx, yy)]; if (p >= 0 && m.pComps[p].remain > 0) pw = true; } }
        if (!pw) why.push('Pas d’électricité disponible à côté');
        if (c.demand[z] <= 0.02) why.push(`Demande ${ZONES[z].key} trop faible`);
        if (c.rubble[i]) why.push('Gravats à déblayer');
        extra = why.length ? `<div class="needs"><b>Pourquoi rien ne pousse :</b><ul>${why.map(w => `<li>${w}</li>`).join('')}</ul></div>` : `<div class="needs"><b class="ok">Constructible</b>Un bâtiment devrait bientôt apparaître.</div>`;
      } else if (c.rubble[i]) title = 'Gravats';
      else if (c.trees[i]) title = 'Bois';
      if (c.pline[i]) sub = (sub ? sub + ' ' : '') + 'Ligne électrique.';
      h += `<h3>${title}</h3><div class="sub">Case ${x}, ${y}${sub ? ' · ' + sub : ''}</div>`;
      if (c.road[i]) h += meter('Trafic', m.traffic[i] / 1.4, m.traffic[i] > 1 ? '#ff5a4a' : m.traffic[i] > 0.5 ? '#ffc04a' : '#5fd38a', Math.round(m.traffic[i] * 100) + ' %');
      if (!c.terrain[i]) {
        h += meter('Valeur foncière', m.land[i], '#5fd38a');
        h += meter('Pollution', m.poll[i], '#b07a4a');
        h += meter('Criminalité', m.crime[i], '#e04a5a');
        h += cov(i);
      }
      h += extra;
    }
    el.innerHTML = h;
    el.hidden = false;
    $('inspClose').onclick = () => inspect(-1);
    const demo = $('inspDemo');
    if (demo) demo.onclick = () => {
      const cost = 10 * b.size * b.size;
      if (c.funds < cost) { notify('Fonds insuffisants.', 'bad'); return; }
      G.undo.push(Save.snapshot());
      c.funds -= cost;
      Sim.removeBuilding(c, b, false);
      Sim.flags.zones = true;
      Render.burst(b.x + b.size / 2, b.y + b.size / 2);
      Audio2.play('bulldoze');
      inspect(-1);
    };
  }

  /* ---------- Cartes de données ---------- */
  function toggleOverlayMenu() {
    const el = $('overlayMenu');
    if (!el.hidden) { el.hidden = true; return; }
    el.innerHTML = OVERLAYS.map(o => `<button data-ov="${o.id || ''}" class="${G.overlay === o.id ? 'on' : ''}">${o.name}</button>`).join('');
    el.onclick = e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      setOverlay(btn.dataset.ov || null);
      el.hidden = true;
    };
    el.hidden = false;
  }
  const LEGENDS = {
    power: ['linear-gradient(90deg,#dc2832,#ffd640)', 'Sans courant', 'Alimenté'],
    water: ['linear-gradient(90deg,#dc2832,#50aaff)', 'Sans eau', 'Raccordé'],
    land: ['linear-gradient(90deg,#dc3c32,#dcdc3c,#3cd23c)', 'Faible', 'Élevée'],
    pollution: ['linear-gradient(90deg,rgba(110,60,20,0.1),#6e3c14)', 'Air pur', 'Pollué'],
    crime: ['linear-gradient(90deg,rgba(200,20,40,0.1),#c81428)', 'Calme', 'Dangereux'],
    traffic: ['linear-gradient(90deg,#3cc83c,#f0c828,#f02828)', 'Fluide', 'Bouché'],
  };
  function setOverlay(id) {
    G.overlay = id;
    $('btnOverlay').classList.toggle('on', !!id);
    const lg = $('legend');
    if (!id) { lg.hidden = true; return; }
    const o = OVERLAYS.find(v => v.id === id);
    const L = LEGENDS[id] || ['linear-gradient(90deg,rgba(255,255,255,0.08),rgba(255,255,255,0.8))', 'Non couvert', 'Bien couvert'];
    lg.innerHTML = `<b>${o.name}</b><span>${L[1]}</span><span class="grad" style="background:${L[0]}"></span><span>${L[2]}</span><button class="x" aria-label="Fermer la carte">×</button>`;
    lg.querySelector('.x').onclick = () => setOverlay(null);
    lg.hidden = false;
  }

  /* ---------- Fenêtres ---------- */
  function modal(kind, title, html) {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = html;
    $('modal').dataset.kind = kind;
    $('modal').hidden = false;
    $('overlayMenu').hidden = true;
  }
  function closeModal() { $('modal').hidden = true; $('modal').dataset.kind = ''; }

  // Budget
  function budgetNumbersHTML(c) {
    const est = Sim.estimateBudget(c);
    const inc = est.income, exp = est.expense;
    let h = `<div class="card"><h4>Recettes estimées / mois</h4><div class="rows">
      <span>Impôts résidentiels</span><b>${fmtMoney(inc[1])}</b>
      <span>Impôts commerciaux</span><b>${fmtMoney(inc[2])}</b>
      <span>Impôts industriels</span><b>${fmtMoney(inc[3])}</b>
      <span class="total">Total</span><b class="total">${fmtMoney(est.totalIn)}</b></div></div>`;
    h += `<div class="card"><h4>Dépenses estimées / mois</h4><div class="rows">`;
    for (const k in BUDGET_CATS) h += `<span>${BUDGET_CATS[k]}</span><b>${fmtMoney(exp[k])}</b>`;
    if (exp.emprunts) h += `<span>Remboursements</span><b>${fmtMoney(exp.emprunts)}</b>`;
    h += `<span class="total">Total</span><b class="total">${fmtMoney(est.totalOut)}</b></div></div>`;
    return { html: h, net: est.net };
  }
  function refreshBudgetNumbers() {
    const c = G.city, el = $('budgetNums');
    if (!el) return;
    const r = budgetNumbersHTML(c);
    el.innerHTML = r.html;
    const n = $('budgetNet');
    n.innerHTML = `Solde estimé : <b class="${r.net >= 0 ? 'ok' : 'ko'}">${r.net >= 0 ? '+' : '−'}${fmtMoney(Math.abs(r.net))} / mois</b> · Trésorerie : <b>${fmtMoney(c.funds)}</b>`;
  }
  function openBudget() {
    const c = G.city;
    if (!c) return;
    const taxRow = (z) => `<div class="slider"><span>${ZONES[z].name}</span><input type="range" min="0" max="20" step="1" value="${c.taxes[z]}" data-tax="${z}" aria-label="Impôt ${ZONES[z].name}"><b id="tax${z}">${c.taxes[z]} %</b></div>`;
    const fundRow = (k) => `<div class="slider"><span>${BUDGET_CATS[k]}</span><input type="range" min="0" max="120" step="10" value="${c.funding[k]}" data-fund="${k}" aria-label="Financement ${BUDGET_CATS[k]}"><b id="fund_${k}">${c.funding[k]} %</b></div>`;
    const loans = c.loans.length ? c.loans.map(l => `${fmtMoney(LOAN_PAYMENT)}/mois pendant ${l.left} mois`).join('<br>') : 'Aucun emprunt en cours.';
    modal('budget', 'Budget municipal', `
      <p id="budgetNet" style="margin:0 0 12px;font-size:15px"></p>
      <div class="grid2" id="budgetNums"></div>
      <div class="grid2" style="margin-top:14px">
        <div class="card"><h4>Impôts</h4>${[1, 2, 3].map(taxRow).join('')}<p style="font-size:12px;color:var(--muted);margin:6px 0 0">Au-dessus de 9 %, la demande et l’opinion baissent.</p></div>
        <div class="card"><h4>Financement des services</h4>${Object.keys(BUDGET_CATS).map(fundRow).join('')}<p style="font-size:12px;color:var(--muted);margin:6px 0 0">Moins de 100 % : services moins efficaces. Plus de 100 % : un peu plus efficaces.</p></div>
      </div>
      <div class="card" style="margin-top:14px"><h4>Emprunts</h4><p style="margin:0 0 8px;font-size:14px;color:var(--muted)">${loans}</p>
        <button class="btn" id="btnLoan" ${c.loans.length >= LOAN_MAX ? 'disabled' : ''}>Emprunter ${fmtMoney(LOAN_AMOUNT)} (remboursé ${fmtMoney(LOAN_PAYMENT)}/mois sur ${LOAN_MONTHS} mois)</button></div>`);
    refreshBudgetNumbers();
    $('modalBody').oninput = e => {
      const t = e.target;
      if (t.dataset.tax) { c.taxes[t.dataset.tax] = +t.value; $('tax' + t.dataset.tax).textContent = t.value + ' %'; }
      if (t.dataset.fund) { c.funding[t.dataset.fund] = +t.value; $('fund_' + t.dataset.fund).textContent = t.value + ' %'; Sim.flags.net = Sim.flags.maps = true; }
      refreshBudgetNumbers();
    };
    $('btnLoan').onclick = () => {
      if (c.loans.length >= LOAN_MAX) return;
      c.loans.push({ left: LOAN_MONTHS });
      c.funds += LOAN_AMOUNT;
      notify(`Emprunt de ${fmtMoney(LOAN_AMOUNT)} accordé.`, 'good');
      openBudget();
    };
  }

  // Statistiques
  function openStats() {
    const c = G.city;
    if (!c) return;
    const s = c.stats, m = c.m;
    let lv = 0, po = 0, cr = 0, n = 0;
    for (let i = 0; i < c.N; i++) if (c.bldAt[i] >= 0 && c.buildings[c.bldAt[i]].z) { lv += m.land[i]; po += m.poll[i]; cr += m.crime[i]; n++; }
    n = Math.max(1, n);
    const why = (s.approvalWhy || []).filter(w => Math.abs(w[1]) > 0.005).sort((a, b) => a[1] - b[1]);
    modal('stats', 'Statistiques', `
      <div class="figs">
        <div class="fig"><small>Habitants</small><b>${fmtNum(s.pop)}</b></div>
        <div class="fig"><small>Emplois</small><b>${fmtNum(s.jobs)}</b></div>
        <div class="fig"><small>Chômage</small><b>${Math.round(s.unemployment * 100)} %</b></div>
        <div class="fig"><small>Opinion</small><b>${Math.round(c.approval * 100)} %</b></div>
        <div class="fig"><small>Électricité</small><b>${Math.round(s.powerDemand)}/${Math.round(s.powerSupply)} MW</b></div>
        <div class="fig"><small>Eau</small><b>${Math.round(s.waterDemand)}/${Math.round(s.waterSupply)} m³</b></div>
        <div class="fig"><small>Valeur foncière moy.</small><b>${Math.round(lv / n * 100)}</b></div>
        <div class="fig"><small>Pollution moy.</small><b>${Math.round(po / n * 100)}</b></div>
      </div>
      <div class="tabs" id="chartTabs">
        <button data-k="pop" class="on">Population</button><button data-k="funds">Trésorerie</button>
        <button data-k="net">Solde mensuel</button><button data-k="rci">Demande R C I</button><button data-k="ap">Opinion</button>
      </div>
      <canvas class="chart" id="chart"></canvas>
      <div class="grid2" style="margin-top:14px">
        <div class="card"><h4>Ce qui pèse sur l’opinion</h4><div class="rows">${why.length ? why.map(w => `<span>${w[0]}</span><b class="${w[1] >= 0 ? 'ok' : 'ko'}">${w[1] >= 0 ? '+' : '−'}${Math.abs(Math.round(w[1] * 100))}</b>`).join('') : '<span>Pas encore d’habitants.</span><b></b>'}</div></div>
        <div class="card"><h4>Bâtiments par niveau</h4><div class="rows">${[1, 2, 3].map(z => `<span>${ZONES[z].name}</span><b>${s.levels ? s.levels[z].slice(1, ZONES[z].max + 1).join(' · ') : ''}</b>`).join('')}<span>Abandonnés</span><b>${s.abandoned}</b></div></div>
      </div>`);
    let key = 'pop';
    const draw = () => drawChart($('chart'), c.history, key);
    $('chartTabs').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      key = b.dataset.k;
      document.querySelectorAll('#chartTabs button').forEach(x => x.classList.toggle('on', x === b));
      draw();
    };
    requestAnimationFrame(draw);
  }
  function drawChart(cv, hist, key) {
    const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    cv.width = r.width * d; cv.height = r.height * d;
    const g = cv.getContext('2d');
    g.scale(d, d);
    const W = r.width, H = r.height, pad = { l: 64, r: 14, t: 14, b: 26 };
    g.font = '12px Overpass, sans-serif'; g.fillStyle = '#a9c1dd';
    if (hist.length < 2) { g.fillText('Les courbes apparaîtront après quelques mois de jeu.', pad.l, H / 2); return; }
    const series = key === 'rci' ? [['r', '#3fbf5f'], ['c', '#3d8fe6'], ['i', '#e6b422']] : [[key, '#ff6b3d']];
    let mn = Infinity, mx = -Infinity;
    for (const h of hist) for (const [k] of series) { mn = Math.min(mn, h[k]); mx = Math.max(mx, h[k]); }
    if (key === 'rci') { mn = -1; mx = 1; }
    if (key === 'ap') { mn = 0; mx = 1; }
    if (key === 'pop') mn = 0;
    if (mx === mn) mx = mn + 1;
    const X = k => pad.l + (W - pad.l - pad.r) * k / (hist.length - 1);
    const Y = v => pad.t + (H - pad.t - pad.b) * (1 - (v - mn) / (mx - mn));
    g.strokeStyle = 'rgba(190,215,255,0.15)'; g.lineWidth = 1;
    for (let k = 0; k <= 4; k++) {
      const v = mn + (mx - mn) * k / 4, yy = Y(v);
      g.beginPath(); g.moveTo(pad.l, yy); g.lineTo(W - pad.r, yy); g.stroke();
      const lab = key === 'ap' ? Math.round(v * 100) + ' %' : key === 'rci' ? v.toFixed(1) : fmtNum(v);
      g.fillText(lab, 6, yy + 4);
    }
    if (mn < 0 && mx > 0) { g.strokeStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.moveTo(pad.l, Y(0)); g.lineTo(W - pad.r, Y(0)); g.stroke(); }
    // années
    let lastY = -1;
    hist.forEach((h, k) => {
      const yr = START_YEAR + Math.floor(h.t / DAYS_PER_MONTH / 12);
      if (yr !== lastY && k > 0) { g.fillText(String(yr), X(k) - 14, H - 6); lastY = yr; } else if (k === 0) lastY = yr;
    });
    for (const [k, col] of series) {
      g.strokeStyle = col; g.lineWidth = 2.4; g.lineJoin = 'round';
      g.beginPath();
      hist.forEach((h, j) => { if (j) g.lineTo(X(j), Y(h[k])); else g.moveTo(X(j), Y(h[k])); });
      g.stroke();
    }
  }

  // Menu
  function slotHTML(slot, label) {
    const mt = Save.meta(slot);
    return `<div class="slot"><div class="info"><b>${label}</b>${mt ? `${escapeHtml(mt.name)} · ${escapeHtml(mt.date)} · ${fmtNum(mt.pop)} hab. · ${new Date(mt.savedAt).toLocaleString('fr-FR')}` : 'Vide'}</div>
      ${slot === 'manuelle' ? `<button class="btn primary" data-act="save">Sauvegarder</button>` : ''}
      ${mt ? `<button class="btn" data-act="load" data-slot="${slot}">Charger</button>` : ''}</div>`;
  }
  function openMenu() {
    const c = G.city;
    if (!c) return;
    const o = c.options;
    modal('menu', 'Menu', `
      <div class="slots">${slotHTML('manuelle', 'Sauvegarde manuelle')}${slotHTML('auto', 'Sauvegarde automatique (chaque janvier)')}</div>
      <div class="grid2" style="margin-top:14px">
        <div class="card"><h4>Options</h4>
          <label class="opt"><input type="checkbox" data-opt="dayNight" ${o.dayNight ? 'checked' : ''}> Cycle jour / nuit</label>
          <label class="opt"><input type="checkbox" data-opt="disasters" ${o.disasters ? 'checked' : ''}> Incendies et tornades aléatoires</label>
          <label class="opt"><input type="checkbox" data-opt="sound" ${o.sound ? 'checked' : ''}> Sons</label>
          <label class="opt"><input type="text" id="optName" value="${escapeHtml(c.name)}" maxlength="28" style="height:36px;border-radius:8px;border:1px solid var(--line);background:var(--panel);padding:0 8px;flex:1" aria-label="Nom de la ville"></label>
        </div>
        <div class="card"><h4>Transférer la partie</h4>
          <p style="margin:0 0 8px;font-size:13px;color:var(--muted)">Copiez ce code pour continuer ailleurs, ou collez un code puis importez.</p>
          <textarea id="codeBox" placeholder="Code de sauvegarde" spellcheck="false"></textarea>
          <div class="actions"><button class="btn" data-act="export">Générer le code</button><button class="btn" data-act="copy">Copier</button><button class="btn" data-act="import">Importer</button></div>
        </div>
      </div>
      <div class="actions"><button class="btn primary" data-act="resume">Reprendre</button><button class="btn" data-act="undo">Annuler la dernière action (Ctrl+Z)</button><button class="btn danger" data-act="new">Nouvelle partie</button></div>`);
    const body = $('modalBody');
    body.onchange = e => {
      const t = e.target;
      if (t.dataset.opt) c.options[t.dataset.opt] = t.checked;
      if (t.id === 'optName') { c.name = t.value.trim() || c.name; }
    };
    body.onclick = async e => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      if (act === 'save') { notify(Save.save('manuelle') ? 'Partie sauvegardée.' : 'Sauvegarde impossible dans ce navigateur : utilisez le code.', Save.meta('manuelle') ? 'good' : 'bad'); openMenu(); }
      else if (act === 'load') { const nc = Save.load(b.dataset.slot); if (nc) { Game.setCity(nc); closeModal(); notify('Partie chargée.', 'good'); } else notify('Chargement impossible.', 'bad'); }
      else if (act === 'export') { $('codeBox').value = 'Génération…'; $('codeBox').value = await Save.exportCode(); $('codeBox').select(); }
      else if (act === 'copy') { const v = $('codeBox').value; if (!v) return; try { await navigator.clipboard.writeText(v); notify('Code copié.', 'good'); } catch (er) { $('codeBox').select(); notify('Sélectionnez le texte puis Ctrl+C.', 'info'); } }
      else if (act === 'import') { try { const nc = await Save.importCode($('codeBox').value); Game.setCity(nc); closeModal(); notify('Partie importée.', 'good'); } catch (er) { notify('Code invalide.', 'bad'); } }
      else if (act === 'resume') closeModal();
      else if (act === 'undo') { closeModal(); undo(); }
      else if (act === 'new') {
        if (b.dataset.confirm) { closeModal(); Game.showTitle(); }
        else { b.dataset.confirm = '1'; b.textContent = 'Confirmer : quitter sans sauvegarder ?'; }
      }
    };
  }

  function openHelp() {
    modal('help', 'Aide du maire', `<div class="help grid2">
      <div>
        <h4>Faire démarrer la ville</h4>
        <ul>
          <li>Tracez une <b>route</b>. Les zones n’évoluent qu’à 3 cases maximum d’une route.</li>
          <li>Zonez du <b>résidentiel (R)</b>, du <b>commercial (C)</b> et de l’<b>industriel (I)</b>. Regardez les barres R C I en haut : elles indiquent ce que la ville demande.</li>
          <li>Posez une <b>centrale</b> qui touche la route : l’électricité circule par les routes, les lignes et les bâtiments.</li>
          <li>Ajoutez de l’<b>eau</b> (château d’eau ou pompe en bord de rivière) le long d’une route : l’eau circule sous les routes. Sans eau, les bâtiments restent au niveau 1.</li>
        </ul>
        <h4>Faire grandir les quartiers</h4>
        <ul>
          <li>École pour dépasser les maisons de ville, puis santé et police pour les immeubles, pompiers pour les tours.</li>
          <li>Les parcs, l’eau et les arbres font monter la valeur foncière ; la pollution et le crime la font baisser.</li>
          <li>Cliquez sur un bâtiment avec l’outil Inspecter : il vous dit ce qui lui manque pour évoluer.</li>
          <li>Les cartes de données (touche M) montrent électricité, eau, pollution, trafic…</li>
        </ul>
        <h4>Finances</h4>
        <ul><li>Les impôts tombent chaque mois. Au-dessus de 9 %, la croissance ralentit. Empruntez si besoin.</li></ul>
      </div>
      <div>
        <h4>Raccourcis</h4>
        <div class="keys">
          <span class="kbd">Clic droit</span><span>Déplacer la vue (ou clic gauche avec Inspecter)</span>
          <span class="kbd">ZQSD / flèches</span><span>Déplacer la vue</span>
          <span class="kbd">Molette</span><span>Zoomer</span>
          <span class="kbd">Espace</span><span>Pause / reprise</span>
          <span class="kbd">1 2 3</span><span>Vitesse</span>
          <span class="kbd">V</span><span>Route</span>
          <span class="kbd">N</span><span>Avenue</span>
          <span class="kbd">L</span><span>Ligne électrique</span>
          <span class="kbd">R C I</span><span>Zones</span>
          <span class="kbd">X</span><span>Dézoner</span>
          <span class="kbd">B</span><span>Bulldozer</span>
          <span class="kbd">T</span><span>Arbres</span>
          <span class="kbd">M</span><span>Cartes de données</span>
          <span class="kbd">F</span><span>Budget</span>
          <span class="kbd">G</span><span>Statistiques</span>
          <span class="kbd">Ctrl+Z</span><span>Annuler</span>
          <span class="kbd">Échap</span><span>Annuler l’outil, fermer une fenêtre</span>
        </div>
        <h4>Paliers</h4>
        <div class="rows">${MILESTONES.map(m => `<span>${m.name}</span><b>${fmtNum(m.pop)} hab.</b>`).join('')}</div>
      </div></div>`);
  }

  return {
    init, update, setTool, setSpeed, notify, milestone, inspect, renderInspector, cursorTip, moveTip, floatCost,
    tutorialCheck, onMonth, closeModal, openMenu, setOverlay, closeFlyout,
  };
})();
