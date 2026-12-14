'use strict';
/* Sauvegarde locale (localStorage), export/import par code, annulation */

const Save = (() => {
  const KEYS = { manuelle: 'metropole.save.manuelle', auto: 'metropole.save.auto' };
  const ARR = ['terrain', 'trees', 'road', 'pline', 'zone', 'rubble'];
  const SCAL = ['name', 'seed', 'mapType', 'difficulty', 'funds', 'tick', 'taxes', 'funding', 'loans', 'history',
    'milestone', 'approval', 'maxPop', 'options', 'tutorialDone', 'lastMonth', 'demand'];

  function serialize(c) {
    const o = { v: 1, W: c.W, H: c.H };
    for (const k of SCAL) o[k] = c[k];
    for (const k of ARR) o[k] = bytesToB64(c[k]);
    o.b = c.buildings.filter(Boolean).map(b => [b.type || '', b.z, b.x, b.y, b.size, b.level, b.variant, b.abandoned ? 1 : 0, b.construct, b.prev, b.fire]);
    return o;
  }
  function deserialize(o) {
    if (!o || o.v !== 1 || !o.W) throw new Error('Sauvegarde invalide');
    const c = createCity({ name: o.name, size: o.W, seed: o.seed, mapType: o.mapType, difficulty: o.difficulty });
    for (const k of SCAL) if (o[k] !== undefined) c[k] = o[k];
    for (const k of ARR) c[k].set(b64ToBytes(o[k]));
    c.bldAt.fill(-1);
    c.buildings = [];
    const rubble = c.rubble.slice(), trees = c.trees.slice();
    for (const a of o.b) {
      const b = Sim.addBuilding(c, { type: a[0] || null, z: a[1], x: a[2], y: a[3], size: a[4], level: a[5], variant: a[6], construct: a[8] });
      b.abandoned = !!a[7]; b.prev = a[9] || 0; b.fire = a[10] || 0;
    }
    c.rubble.set(rubble); c.trees.set(trees);
    c.options = Object.assign({ disasters: true, dayNight: true, sound: true }, c.options);
    return c;
  }

  function snapshot() { return serialize(G.city); }
  function restore(o) {
    const c = deserialize(o);
    Game.setCity(c, { keepCamera: true });
  }

  function save(slot) {
    const c = G.city;
    if (!c) return false;
    try {
      localStorage.setItem(KEYS[slot], JSON.stringify(serialize(c)));
      localStorage.setItem(KEYS[slot] + '.meta', JSON.stringify({ name: c.name, pop: c.stats.pop, date: Sim.dateStr(c), savedAt: Date.now() }));
      return true;
    } catch (e) { return false; }
  }
  function autosave() {
    if (save('auto')) UI.notify('Sauvegarde automatique effectuée.', 'info');
  }
  function meta(slot) {
    try { const m = localStorage.getItem(KEYS[slot] + '.meta'); return m ? JSON.parse(m) : null; } catch (e) { return null; }
  }
  function load(slot) {
    try {
      const s = localStorage.getItem(KEYS[slot]);
      return s ? deserialize(JSON.parse(s)) : null;
    } catch (e) { return null; }
  }
  function remove(slot) {
    try { localStorage.removeItem(KEYS[slot]); localStorage.removeItem(KEYS[slot] + '.meta'); } catch (e) { /* rien */ }
  }

  async function exportCode() {
    const json = JSON.stringify(serialize(G.city));
    if (window.CompressionStream) {
      try {
        const cs = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
        const buf = new Uint8Array(await new Response(cs).arrayBuffer());
        return 'MTP1z:' + bytesToB64(buf);
      } catch (e) { /* on retombe sur le format simple */ }
    }
    return 'MTP1:' + bytesToB64(new TextEncoder().encode(json));
  }
  async function importCode(str) {
    str = (str || '').trim();
    if (str.startsWith('MTP1z:')) {
      const bytes = b64ToBytes(str.slice(6));
      const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const json = await new Response(ds).text();
      return deserialize(JSON.parse(json));
    }
    if (str.startsWith('MTP1:')) return deserialize(JSON.parse(new TextDecoder().decode(b64ToBytes(str.slice(5)))));
    if (str.startsWith('{')) return deserialize(JSON.parse(str));
    throw new Error('Code non reconnu');
  }

  return { serialize, deserialize, snapshot, restore, save, autosave, meta, load, remove, exportCode, importCode };
})();
