'use strict';
/* ============================================================
   MÉTROPOLE — configuration du jeu
   Toutes les valeurs d'équilibrage sont ici.
   ============================================================ */

const TW = 64;          // largeur d'une case iso (px logiques)
const TH = 32;          // hauteur d'une case iso
const SS = 2;           // sur-échantillonnage des sprites (netteté au zoom)
const WATER_DROP = 5;   // l'eau est un peu plus basse que la terre

const START_YEAR = 2027;
const DAYS_PER_MONTH = 30;
const MONTHS = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];

// Durée d'un jour de jeu en ms selon la vitesse (0 = pause)
const SPEEDS = [0, 200, 90, 35];

// ---- Zones -------------------------------------------------
const Z_NONE = 0, Z_R = 1, Z_C = 2, Z_I = 3;
const ZONES = {
  1: { key: 'R', name: 'Résidentiel', short: 'Logements', color: '#3fbf5f', max: 5 },
  2: { key: 'C', name: 'Commercial', short: 'Commerces et bureaux', color: '#3d8fe6', max: 5 },
  3: { key: 'I', name: 'Industriel', short: 'Industrie', color: '#e6b422', max: 4 },
};
// Habitants (R) ou emplois (C, I) par niveau
const CAP = {
  1: [0, 6, 16, 40, 90, 210],
  2: [0, 4, 10, 24, 52, 120],
  3: [0, 8, 20, 45, 90],
};
const POWER_USE = {
  1: [0, 1, 2, 4, 8, 15],
  2: [0, 2, 3, 6, 11, 20],
  3: [0, 4, 7, 12, 20],
};
const WATER_USE = {
  1: [0, 1, 2, 5, 10, 18],
  2: [0, 1, 2, 4, 8, 14],
  3: [0, 3, 5, 9, 14],
};
// Attractivité minimale pour atteindre un niveau
const DES_MIN = {
  1: [0, 0, 0.28, 0.40, 0.52, 0.64],
  2: [0, 0, 0.26, 0.38, 0.50, 0.62],
  3: [0, 0, 0.18, 0.28, 0.38],
};
const LEVEL_NAMES = {
  1: ['', 'Maison', 'Maison de ville', 'Petit immeuble', 'Immeuble', 'Tour résidentielle'],
  2: ['', 'Boutique', 'Commerces', 'Petits bureaux', 'Immeuble de bureaux', 'Gratte-ciel'],
  3: ['', 'Atelier', 'Entrepôt', 'Usine', 'Complexe industriel'],
};

// ---- Bâtiments posés par le maire --------------------------
// cat : catégorie de budget ; cover : type de couverture ; radius en cases
const BUILDINGS = {
  wind:      { name: 'Éolienne', cat: 'energie', size: 1, cost: 400, upkeep: 8, power: 25, unlock: 0, desc: 'Électricité propre, mais faible production.' },
  coal:      { name: 'Centrale à charbon', cat: 'energie', size: 3, cost: 5000, upkeep: 100, power: 500, pollution: 1.7, unlock: 0, desc: 'Beaucoup d’énergie pour pas cher. Très polluante.' },
  gas:       { name: 'Centrale à gaz', cat: 'energie', size: 2, cost: 7000, upkeep: 110, power: 340, pollution: 0.6, unlock: 400, desc: 'Moins polluante que le charbon.' },
  solar:     { name: 'Ferme solaire', cat: 'energie', size: 3, cost: 11000, upkeep: 60, power: 280, unlock: 5000, desc: 'Énergie propre, prend de la place.' },
  nuclear:   { name: 'Centrale nucléaire', cat: 'energie', size: 3, cost: 38000, upkeep: 380, power: 2400, unlock: 15000, desc: 'Énorme production, aucune pollution de l’air.' },
  pump:      { name: 'Pompe à eau', cat: 'eau', size: 1, cost: 700, upkeep: 25, water: 180, unlock: 0, desc: 'À placer au bord de l’eau et le long d’une route. Débit réduit loin de l’eau.' },
  tower:     { name: 'Château d’eau', cat: 'eau', size: 1, cost: 1100, upkeep: 30, water: 90, unlock: 0, desc: 'Fournit de l’eau partout, à relier à une route.' },
  police:    { name: 'Commissariat', cat: 'police', size: 2, cost: 2000, upkeep: 70, cover: 'police', radius: 13, unlock: 0, desc: 'Fait baisser la criminalité alentour.' },
  fire:      { name: 'Caserne de pompiers', cat: 'pompiers', size: 2, cost: 2000, upkeep: 70, cover: 'fire', radius: 13, unlock: 0, desc: 'Prévient et éteint les incendies.' },
  clinic:    { name: 'Clinique', cat: 'sante', size: 2, cost: 1800, upkeep: 60, cover: 'health', radius: 11, unlock: 0, desc: 'Soins de proximité.' },
  hospital:  { name: 'Hôpital', cat: 'sante', size: 3, cost: 9000, upkeep: 230, cover: 'health', radius: 24, unlock: 1500, desc: 'Grande couverture santé.' },
  school:    { name: 'École', cat: 'education', size: 2, cost: 2500, upkeep: 80, cover: 'edu', radius: 13, unlock: 0, desc: 'Indispensable pour les immeubles.' },
  university:{ name: 'Université', cat: 'education', size: 3, cost: 16000, upkeep: 320, cover: 'edu', radius: 30, unlock: 5000, desc: 'Éducation supérieure sur un large rayon.' },
  park:      { name: 'Square', cat: 'loisirs', size: 1, cost: 150, upkeep: 4, cover: 'park', radius: 4, strength: 0.7, unlock: 0, desc: 'Un peu de verdure : +valeur foncière.' },
  plaza:     { name: 'Place publique', cat: 'loisirs', size: 2, cost: 900, upkeep: 15, cover: 'park', radius: 7, strength: 0.85, unlock: 400, desc: 'Fontaine et platanes.' },
  bigpark:   { name: 'Grand parc', cat: 'loisirs', size: 3, cost: 2600, upkeep: 40, cover: 'park', radius: 11, strength: 1, unlock: 1500, desc: 'Étang et pelouses : forte hausse de valeur foncière.' },
  stadium:   { name: 'Stade', cat: 'loisirs', size: 3, cost: 22000, upkeep: 260, cover: 'park', radius: 26, strength: 0.8, unlock: 15000, desc: 'Les habitants adorent : +opinion.' },
  bus:       { name: 'Gare routière', cat: 'transports', size: 1, cost: 1200, upkeep: 45, cover: 'transit', radius: 12, unlock: 400, desc: 'Réduit le trafic alentour.' },
  cityhall:  { name: 'Mairie', cat: 'loisirs', size: 3, cost: 6000, upkeep: 90, cover: 'park', radius: 14, strength: 0.6, unlock: 1500, unique: true, desc: 'Le cœur de la ville : +opinion.' },
  monument:  { name: 'Tour Métropole', cat: 'loisirs', size: 3, cost: 60000, upkeep: 300, cover: 'park', radius: 30, strength: 1, unlock: 40000, unique: true, desc: 'Le symbole de votre métropole.' },
};

// Outils linéaires / surfaciques
const TOOL_INFO = {
  inspect:  { name: 'Inspecter', key: 'Échap', desc: 'Cliquez sur un bâtiment pour voir ses détails.' },
  bulldoze: { name: 'Bulldozer', key: 'B', cost: 5, desc: 'Démolit bâtiments, routes, arbres. Sur une zone vide : retire la zone.' },
  road:     { name: 'Route', key: 'V', cost: 10, desc: 'Transporte voitures, électricité et eau. 60 €/case en pont.' },
  avenue:   { name: 'Avenue', key: 'N', cost: 25, unlock: 400, desc: 'Deux fois plus de capacité de trafic. Peut remplacer une route.' },
  pline:    { name: 'Ligne électrique', key: 'L', cost: 5, desc: 'Relie une centrale éloignée au réseau.' },
  zoneR:    { name: 'Zone résidentielle', key: 'R', cost: 5, zone: Z_R, desc: 'Des logements y pousseront s’il y a route, électricité et demande.' },
  zoneC:    { name: 'Zone commerciale', key: 'C', cost: 5, zone: Z_C, desc: 'Commerces puis bureaux. Aiment la population proche.' },
  zoneI:    { name: 'Zone industrielle', key: 'I', cost: 5, zone: Z_I, desc: 'Beaucoup d’emplois, mais polluante.' },
  dezone:   { name: 'Dézoner', key: 'X', cost: 1, desc: 'Retire la zone (et démolit ce qui s’y trouve).' },
  trees:    { name: 'Planter des arbres', key: 'A', cost: 15, desc: 'Absorbe la pollution, embellit le quartier.' },
  dFire:    { name: 'Incendie', desc: 'Met le feu au bâtiment ciblé.' },
  dMeteor:  { name: 'Météorite', desc: 'Une météorite s’écrase sur la case visée.' },
  dTornado: { name: 'Tornade', desc: 'Une tornade se forme et ravage tout sur son passage.' },
};

const TOOLBAR = [
  { id: 'inspect', name: 'Inspecter', single: 'inspect' },
  { id: 'bulldoze', name: 'Bulldozer', single: 'bulldoze' },
  { id: 'roads', name: 'Routes', tools: ['road', 'avenue', 'bus'] },
  { id: 'zones', name: 'Zones', tools: ['zoneR', 'zoneC', 'zoneI', 'dezone'] },
  { id: 'power', name: 'Énergie', tools: ['pline', 'wind', 'coal', 'gas', 'solar', 'nuclear'] },
  { id: 'water', name: 'Eau', tools: ['tower', 'pump'] },
  { id: 'safety', name: 'Sécurité et santé', tools: ['police', 'fire', 'clinic', 'hospital'] },
  { id: 'edu', name: 'Éducation', tools: ['school', 'university'] },
  { id: 'leisure', name: 'Loisirs', tools: ['trees', 'park', 'plaza', 'bigpark', 'stadium'] },
  { id: 'special', name: 'Monuments', tools: ['cityhall', 'monument'] },
  { id: 'disaster', name: 'Catastrophes', tools: ['dFire', 'dMeteor', 'dTornado'] },
];

// Paliers de population
const MILESTONES = [
  { pop: 0, name: 'Hameau', bonus: 0 },
  { pop: 400, name: 'Village', bonus: 3000 },
  { pop: 1500, name: 'Bourg', bonus: 6000 },
  { pop: 5000, name: 'Ville', bonus: 12000 },
  { pop: 15000, name: 'Grande ville', bonus: 25000 },
  { pop: 40000, name: 'Métropole', bonus: 50000 },
  { pop: 100000, name: 'Mégapole', bonus: 100000 },
];

const BUDGET_CATS = {
  energie: 'Énergie', eau: 'Eau', police: 'Police', pompiers: 'Pompiers',
  sante: 'Santé', education: 'Éducation', loisirs: 'Loisirs et monuments', transports: 'Routes et transports',
};

const OVERLAYS = [
  { id: null, name: 'Aucune' },
  { id: 'power', name: 'Électricité' },
  { id: 'water', name: 'Eau' },
  { id: 'land', name: 'Valeur foncière' },
  { id: 'pollution', name: 'Pollution' },
  { id: 'crime', name: 'Criminalité' },
  { id: 'traffic', name: 'Trafic' },
  { id: 'police', name: 'Police' },
  { id: 'fire', name: 'Pompiers' },
  { id: 'health', name: 'Santé' },
  { id: 'edu', name: 'Éducation' },
  { id: 'park', name: 'Loisirs' },
  { id: 'transit', name: 'Transports' },
];

const DIFFICULTY = {
  facile: { funds: 60000, name: 'Facile' },
  normal: { funds: 30000, name: 'Normale' },
  difficile: { funds: 14000, name: 'Difficile' },
};

const LOAN_AMOUNT = 10000, LOAN_MONTHS = 12, LOAN_PAYMENT = 920, LOAN_MAX = 3;
