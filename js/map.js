'use strict';
/* Création d'une ville et génération du terrain */

const MAP_TYPES = {
  riviere: 'Rivière',
  lacs: 'Lacs',
  cote: 'Côte',
  ile: 'Île',
};

function createCity(opts) {
  const W = opts.size, H = opts.size, N = W * H;
  const diff = DIFFICULTY[opts.difficulty] || DIFFICULTY.normal;
  const c = {
    v: 1,
    name: opts.name || 'Nouvelle ville',
    W, H, N,
    seed: opts.seed >>> 0,
    mapType: opts.mapType || 'riviere',
    difficulty: opts.difficulty || 'normal',
    terrain: new Uint8Array(N),
    trees: new Uint8Array(N),
    road: new Uint8Array(N),
    pline: new Uint8Array(N),
    zone: new Uint8Array(N),
    rubble: new Uint8Array(N),
    bldAt: new Int32Array(N).fill(-1),
    buildings: [],
    funds: diff.funds,
    tick: 0,
    taxes: { 1: 9, 2: 9, 3: 9 },
    funding: { energie: 100, eau: 100, police: 100, pompiers: 100, sante: 100, education: 100, loisirs: 100, transports: 100 },
    loans: [],
    history: [],
    milestone: 0,
    approval: 0.6,
    lastMonth: { income: {}, expense: {}, net: 0 },
    options: { disasters: true, dayNight: true, sound: true },
    tutorialDone: false,
  };
  generateTerrain(c);
  return c;
}

function generateTerrain(c) {
  const { W, H, terrain: t, trees } = c;
  const rng = mulberry32(c.seed ^ 0x9e3779b9);
  const fbm = makeNoise(c.seed * 7 + 3);
  const fbmT = makeNoise(c.seed * 13 + 11);
  const fbmR = makeNoise(c.seed * 29 + 5);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const nx = x / W, ny = y / H;
      const n = fbm(x * 0.055, y * 0.055, 4);
      let water = false;
      switch (c.mapType) {
        case 'lacs':
          water = n < 0.36;
          break;
        case 'cote': {
          const edge = 0.7 + (fbmR(y * 0.045, 3.7, 3) - 0.5) * 0.4;
          water = nx > edge || n < 0.27;
          break;
        }
        case 'ile': {
          const d = Math.hypot(nx - 0.5, ny - 0.5) * 2;
          water = d + (n - 0.5) * 0.55 > 0.8;
          break;
        }
        default:
          water = n < 0.27;
      }
      if (water) t[y * W + x] = 1;
    }
  }

  if (c.mapType === 'riviere') {
    const ph = rng() * Math.PI * 2;
    for (let y = 0; y < H; y++) {
      const cx = W * 0.58 + Math.sin(y * 0.06 + ph) * W * 0.11 + (fbmR(y * 0.03, 9.1, 3) - 0.5) * W * 0.3;
      const w = 1.3 + fbmR(y * 0.08, 2.3, 2) * 1.8;
      for (let x = Math.floor(cx - w); x <= Math.ceil(cx + w); x++) {
        if (x >= 0 && x < W && Math.abs(x - cx) <= w) t[y * W + x] = 1;
      }
    }
  }

  // Lissage : retire les cases isolées
  for (let pass = 0; pass < 2; pass++) {
    const copy = t.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let wn = 0, cnt = 0;
      for (const [dx, dy] of DIRS) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        cnt++;
        wn += copy[yy * W + xx];
      }
      const i = y * W + x;
      if (copy[i] === 0 && wn >= 3) t[i] = 1;
      else if (copy[i] === 1 && wn <= 1) t[i] = 0;
    }
  }

  // Forêts
  const cxm = W / 2, cym = H / 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (t[i]) continue;
    const f = fbmT(x * 0.075, y * 0.075, 3);
    const center = Math.hypot(x - cxm, y - cym) < W * 0.12 ? 0.07 : 0;
    if (f > 0.62 + center) trees[i] = 3;
    else if (f > 0.57 + center) trees[i] = 2;
    else if (f > 0.53 + center && rng() < 0.6) trees[i] = 1;
    else if (rng() < 0.02) trees[i] = 1;
  }
}
