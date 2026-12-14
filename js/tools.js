'use strict';
/* ============================================================
   Outils du maire : tracé, zonage, démolition, construction
   + gestion de la souris / du tactile sur la vue
   ============================================================ */

const Tools = (() => {
  const T = {
    hover: null, dragging: false, preview: null,
  };
  let start = null, pan = null, downPos = null, moved = false;
  const pointers = new Map();
  let pinch = null;

  const LINE_TOOLS = ['road', 'avenue', 'pline'];
  const AREA_TOOLS = ['bulldoze', 'zoneR', 'zoneC', 'zoneI', 'dezone', 'trees'];
  const isBuildingTool = t => !!BUILDINGS[t];

  function toolCost(t) { return (TOOL_INFO[t] && TOOL_INFO[t].cost) || (BUILDINGS[t] && BUILDINGS[t].cost) || 0; }

  /* ---------- Planification (sans effet) ---------- */
  function linePath(x0, y0, x1, y1) {
    const out = [];
    const sx = x1 >= x0 ? 1 : -1, sy = y1 >= y0 ? 1 : -1;
    if (Math.abs(x1 - x0) >= Math.abs(y1 - y0)) {
      for (let x = x0; ; x += sx) { out.push([x, y0]); if (x === x1) break; }
      for (let y = y0 + sy; sy > 0 ? y <= y1 : y >= y1; y += sy) out.push([x1, y]);
    } else {
      for (let y = y0; ; y += sy) { out.push([x0, y]); if (y === y1) break; }
      for (let x = x0 + sx; sx > 0 ? x <= x1 : x >= x1; x += sx) out.push([x, y1]);
    }
    return out;
  }

  function planLine(c, tool, x0, y0, x1, y1) {
    const tiles = [];
    let cost = 0;
    const locked = !Sim.unlocked(c, tool);
    for (const [x, y] of linePath(x0, y0, x1, y1)) {
      if (!Sim.inMap(c, x, y)) continue;
      const i = Sim.idx(c, x, y);
      let ok = !locked, cc = 0, skip = false;
      if (tool === 'pline') {
        if (c.bldAt[i] >= 0 || c.pline[i]) skip = true;
        else cc = c.terrain[i] ? 15 : 5;
      } else {
        const kind = tool === 'avenue' ? 2 : 1;
        if (c.bldAt[i] >= 0) ok = false;
        else if (c.road[i] >= kind) skip = true;
        else cc = c.terrain[i] ? (kind === 2 ? 120 : 60) : (kind === 2 ? 25 : 10);
      }
      if (!skip && ok && c.trees[i]) cc += 3;
      if (skip) { tiles.push({ i, ok: true, skip: true }); continue; }
      tiles.push({ i, ok, cost: cc });
      if (ok) cost += cc;
    }
    return { tiles, cost };
  }

  function planArea(c, tool, x0, y0, x1, y1) {
    const tiles = [];
    let cost = 0;
    const seen = new Set();
    const xa = Math.max(0, Math.min(x0, x1)), xb = Math.min(c.W - 1, Math.max(x0, x1));
    const ya = Math.max(0, Math.min(y0, y1)), yb = Math.min(c.H - 1, Math.max(y0, y1));
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const i = Sim.idx(c, x, y);
      const b = Sim.bAt(c, i);
      let ok = true, cc = 0, skip = false;
      switch (tool) {
        case 'zoneR': case 'zoneC': case 'zoneI': {
          const z = TOOL_INFO[tool].zone;
          if (c.terrain[i] || c.road[i] || c.pline[i] || (b && !b.z)) ok = false;
          else if (c.zone[i] === z) skip = true;
          else if (b) ok = false;
          else cc = 5;
          break;
        }
        case 'dezone':
          if (!c.zone[i]) skip = true;
          else cc = b ? 10 : 1;
          break;
        case 'trees':
          if (c.terrain[i] || c.road[i] || c.pline[i] || b || c.trees[i] >= 3) skip = true;
          else cc = 15;
          break;
        case 'bulldoze':
          if (b) {
            if (seen.has(b.id)) { tiles.push({ i, ok: true }); continue; }
            seen.add(b.id);
            cc = 10 * b.size * b.size;
          } else if (c.road[i] || c.pline[i]) cc = (c.road[i] ? 2 : 0) + (c.pline[i] ? 1 : 0);
          else if (c.rubble[i]) cc = 2;
          else if (c.trees[i]) cc = 3;
          else if (c.zone[i]) cc = 0;
          else skip = true;
          break;
      }
      if (skip) continue;
      tiles.push({ i, ok, cost: cc });
      if (ok) cost += cc;
    }
    return { tiles, cost };
  }

  function planBuilding(c, key, hx, hy) {
    const d = BUILDINGS[key], N = d.size;
    const x = hx - Math.floor((N - 1) / 2), y = hy - Math.floor((N - 1) / 2);
    let ok = true, reason = '', cost = d.cost;
    if (!Sim.unlocked(c, key)) { ok = false; reason = `Débloqué à ${fmtNum(d.unlock)} habitants`; }
    if (d.unique && c.buildings.some(b => b && b.type === key)) { ok = false; reason = 'Un seul exemplaire possible'; }
    for (let dy = 0; dy < N && ok; dy++) for (let dx = 0; dx < N; dx++) {
      const xx = x + dx, yy = y + dy;
      if (!Sim.inMap(c, xx, yy)) { ok = false; reason = 'Hors de la carte'; break; }
      const i = Sim.idx(c, xx, yy);
      if (c.terrain[i]) { ok = false; reason = 'Impossible sur l’eau'; break; }
      if (c.road[i] || c.pline[i]) { ok = false; reason = 'Une route ou une ligne gêne'; break; }
      if (c.bldAt[i] >= 0) { ok = false; reason = 'Emplacement occupé'; break; }
      if (c.trees[i]) cost += 3;
    }
    return { key, x, y, N, ok, reason, cost, radius: d.radius };
  }

  /* ---------- Application ---------- */
  function pay(c, cost) {
    if (cost <= 0) return true;
    if (c.funds < cost) {
      UI.notify(`Fonds insuffisants : il faut ${fmtMoney(cost)}.`, 'bad');
      Audio2.play('error');
      return false;
    }
    c.funds -= cost;
    UI.floatCost(-cost);
    return true;
  }
  function pushUndo() {
    G.undo.push(Save.snapshot());
    if (G.undo.length > 8) G.undo.shift();
  }

  function applyLine(c, tool, plan) {
    const valid = plan.tiles.filter(t => t.ok && !t.skip);
    if (!valid.length) return;
    if (!pay(c, plan.cost)) return;
    pushUndo();
    for (const t of valid) {
      const i = t.i;
      c.trees[i] = 0; c.rubble[i] = 0;
      if (tool === 'pline') { c.pline[i] = 1; if (c.zone[i]) c.zone[i] = 0; }
      else { c.road[i] = tool === 'avenue' ? 2 : 1; c.zone[i] = 0; }
    }
    Sim.flags.net = Sim.flags.maps = Sim.flags.zones = true;
    Sim.recomputeNetworks(c);
    Audio2.play('road');
  }

  function applyArea(c, tool, plan) {
    const valid = plan.tiles.filter(t => t.ok && t.cost !== undefined);
    if (!valid.length) return;
    if (!pay(c, plan.cost)) return;
    pushUndo();
    for (const t of valid) {
      const i = t.i, b = Sim.bAt(c, i);
      switch (tool) {
        case 'zoneR': case 'zoneC': case 'zoneI':
          c.zone[i] = TOOL_INFO[tool].zone; break;
        case 'dezone':
          if (b && b.z) Sim.removeBuilding(c, b, false);
          c.zone[i] = 0; break;
        case 'trees':
          c.trees[i] = c.trees[i] ? 3 : 2; break;
        case 'bulldoze':
          if (b) {
            Sim.removeBuilding(c, b, false);
            if (G.selected >= 0 && c.bldAt[G.selected] < 0) G.selected = -1;
            Render.burst(b.x + b.size / 2, b.y + b.size / 2);
          } else if (c.road[i] || c.pline[i]) { c.road[i] = 0; c.pline[i] = 0; }
          else if (c.rubble[i]) c.rubble[i] = 0;
          else if (c.trees[i]) c.trees[i] = 0;
          else if (c.zone[i]) c.zone[i] = 0;
          break;
      }
    }
    Sim.flags.net = Sim.flags.maps = Sim.flags.zones = true;
    Sim.recomputeNetworks(c);
    Audio2.play(tool === 'bulldoze' || tool === 'dezone' ? 'bulldoze' : tool === 'trees' ? 'click' : 'zone');
  }

  function applyBuilding(c, plan) {
    if (!plan.ok) { if (plan.reason) UI.notify(plan.reason, 'bad'); Audio2.play('error'); return; }
    if (!pay(c, plan.cost)) return;
    pushUndo();
    for (let dy = 0; dy < plan.N; dy++) for (let dx = 0; dx < plan.N; dx++) c.zone[Sim.idx(c, plan.x + dx, plan.y + dy)] = 0;
    Sim.addBuilding(c, { type: plan.key, x: plan.x, y: plan.y, size: plan.N, level: 1, variant: 0 });
    Sim.flags.zones = true;
    Sim.recomputeNetworks(c);
    Sim.recomputeMaps(c);
    Audio2.play('build');
    UI.tutorialCheck();
  }

  function applyDisaster(c, tool, x, y) {
    if (!Sim.inMap(c, x, y)) return;
    if (tool === 'dFire') {
      const b = Sim.bAt(c, Sim.idx(c, x, y));
      if (!b || !Sim.ignite(c, b)) UI.notify('Visez un bâtiment.', 'info');
    } else if (tool === 'dMeteor') Sim.startMeteor(c, x, y);
    else if (tool === 'dTornado') Sim.startTornado(c, x, y);
    UI.setTool('inspect');
  }

  /* ---------- Aperçu ---------- */
  function updatePreview() {
    const c = G.city, t = G.tool;
    T.preview = null;
    if (!c || !T.hover) { UI.cursorTip(null); return; }
    const [hx, hy] = T.hover;
    if (isBuildingTool(t)) {
      const p = planBuilding(c, t, hx, hy);
      T.preview = { building: p, radius: p.radius };
      UI.cursorTip(p.ok ? fmtMoney(p.cost) : p.reason, !p.ok || p.cost > c.funds);
      return;
    }
    if (!T.dragging || !start) {
      if (LINE_TOOLS.includes(t) || AREA_TOOLS.includes(t)) {
        const plan = LINE_TOOLS.includes(t) ? planLine(c, t, hx, hy, hx, hy) : planArea(c, t, hx, hy, hx, hy);
        T.preview = { tiles: plan.tiles.filter(x => !x.skip), color: previewColor(t) };
        if (LINE_TOOLS.includes(t) && !Sim.unlocked(c, t)) UI.cursorTip(`Débloqué à ${fmtNum(TOOL_INFO[t].unlock)} habitants`, true);
        else UI.cursorTip(null);
      } else UI.cursorTip(null);
      return;
    }
    let plan;
    if (LINE_TOOLS.includes(t)) plan = planLine(c, t, start[0], start[1], hx, hy);
    else if (AREA_TOOLS.includes(t)) {
      let ex = hx, ey = hy;
      ex = clamp(ex, start[0] - 60, start[0] + 60); ey = clamp(ey, start[1] - 60, start[1] + 60);
      plan = planArea(c, t, start[0], start[1], ex, ey);
    }
    if (plan) {
      T.preview = { tiles: plan.tiles.filter(x => !x.skip), color: previewColor(t), plan };
      UI.cursorTip(plan.cost ? fmtMoney(plan.cost) : null, plan.cost > c.funds);
    }
  }
  function previewColor(t) {
    if (t === 'zoneR') return 'rgba(63,191,95,0.55)';
    if (t === 'zoneC') return 'rgba(61,143,230,0.55)';
    if (t === 'zoneI') return 'rgba(230,180,34,0.55)';
    if (t === 'bulldoze' || t === 'dezone') return 'rgba(255,110,60,0.5)';
    if (t === 'trees') return 'rgba(60,160,60,0.5)';
    return 'rgba(255,255,255,0.4)';
  }

  function commit() {
    const c = G.city, t = G.tool;
    if (!c || !T.hover) return;
    const [hx, hy] = T.hover;
    if (LINE_TOOLS.includes(t) && start) applyLine(c, t, planLine(c, t, start[0], start[1], hx, hy));
    else if (AREA_TOOLS.includes(t) && start) {
      const ex = clamp(hx, start[0] - 60, start[0] + 60), ey = clamp(hy, start[1] - 60, start[1] + 60);
      applyArea(c, t, planArea(c, t, start[0], start[1], ex, ey));
    }
    UI.tutorialCheck();
  }

  /* ---------- Entrées pointeur ---------- */
  function attach(cv) {
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      if (G.titleMode) return;
      cv.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      Audio2.unlock();
      if (pointers.size === 2) {
        // pincement : annule l'outil en cours
        T.dragging = false; start = null; pan = null;
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
        return;
      }
      downPos = { x: e.clientX, y: e.clientY }; moved = false;
      const t = G.tool;
      if (e.button === 1 || e.button === 2 || (t === 'inspect' && e.button === 0)) {
        pan = { x: e.clientX, y: e.clientY, cx: Render.cam.x, cy: Render.cam.y };
        return;
      }
      if (e.button !== 0 || !G.city) return;
      const [tx, ty] = Render.screenToTile(e.clientX, e.clientY);
      T.hover = [tx, ty];
      if (isBuildingTool(t)) { applyBuilding(G.city, planBuilding(G.city, t, tx, ty)); updatePreview(); return; }
      if (t.startsWith('d') && TOOL_INFO[t] && t !== 'dezone') { applyDisaster(G.city, t, tx, ty); return; }
      start = [tx, ty]; T.dragging = true;
      updatePreview();
    });
    cv.addEventListener('pointermove', e => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        Render.zoomAt(cx, cy, d / pinch.d);
        Render.cam.x -= (cx - pinch.cx) / Render.cam.zoom; Render.cam.y -= (cy - pinch.cy) / Render.cam.zoom;
        Render.clampCam();
        pinch = { d, cx, cy };
        return;
      }
      if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) moved = true;
      if (pan) {
        Render.cam.x = pan.cx - (e.clientX - pan.x) / Render.cam.zoom;
        Render.cam.y = pan.cy - (e.clientY - pan.y) / Render.cam.zoom;
        Render.clampCam();
      }
      if (!G.city || G.titleMode) return;
      const h = Render.screenToTile(e.clientX, e.clientY);
      if (!T.hover || h[0] !== T.hover[0] || h[1] !== T.hover[1]) { T.hover = h; updatePreview(); }
      UI.moveTip(e.clientX, e.clientY);
    });
    const end = e => {
      pointers.delete(e.pointerId);
      if (pinch) { if (pointers.size < 2) pinch = null; return; }
      if (pan) {
        if (!moved && G.tool === 'inspect' && e.button === 0 && G.city) {
          const [tx, ty] = Render.screenToTile(e.clientX, e.clientY);
          UI.inspect(Sim.inMap(G.city, tx, ty) ? Sim.idx(G.city, tx, ty) : -1);
        }
        pan = null; downPos = null;
        return;
      }
      if (T.dragging) { commit(); T.dragging = false; start = null; updatePreview(); }
      downPos = null;
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); pinch = null; pan = null; T.dragging = false; start = null; });
    cv.addEventListener('pointerleave', () => { if (!T.dragging) { T.hover = null; T.preview = null; UI.cursorTip(null); } });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      if (G.titleMode) return;
      Render.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
      Render.clampCam();
    }, { passive: false });
  }

  function cancel() { T.dragging = false; start = null; updatePreview(); }

  return Object.assign(T, { attach, updatePreview, cancel, toolCost, planBuilding, isBuildingTool, LINE_TOOLS, AREA_TOOLS });
})();
