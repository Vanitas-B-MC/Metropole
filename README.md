# MÉTROPOLE

City builder en vue isométrique, à la manière de SimCity, jouable directement dans le navigateur.
Tracez les routes, zonez les quartiers, fournissez électricité, eau et services publics,
gérez impôts et budget, et faites grandir un hameau jusqu’à la mégapole.

100 % HTML / CSS / JavaScript, sans dépendance ni étape de build. Tous les graphismes
(bâtiments, arbres, routes, voitures) sont dessinés en code dans un Canvas 2D.

## Lancer le jeu

- **En local** : ouvrez `index.html` dans Chrome, Firefox ou Edge (double-clic suffit).
- **En ligne** : poussez le dossier sur GitHub puis activez GitHub Pages
  (Settings → Pages → branche `main`, dossier `/root`).

## Fonctionnalités

- **Carte isométrique** générée aléatoirement : rivière, lacs, côte ou île ; 64, 96 ou 128 cases de côté.
- **Zonage R / C / I** : les bâtiments poussent seuls selon la demande et évoluent sur 5 niveaux
  (maison → maison de ville → petit immeuble haussmannien → immeuble → tour ; boutique → gratte-ciel ; atelier → complexe industriel).
- **Réseaux** : l’électricité circule par les routes, les lignes et les bâtiments ; l’eau circule sous les routes.
  Capacités limitées, pannes visibles.
- **20 bâtiments publics** : éolienne, centrales (charbon, gaz, solaire, nucléaire), pompe, château d’eau,
  commissariat, caserne, clinique, hôpital, école, université, square, place, grand parc, stade, gare routière, mairie, Tour Métropole.
- **Simulation** : demande RCI, valeur foncière, pollution, criminalité, trafic, couverture des services,
  chômage, opinion publique, bâtiments abandonnés.
- **Budget** : impôts par zone, financement de chaque service, emprunts, bilan mensuel.
- **Paliers** : Hameau → Village → Bourg → Ville → Grande ville → Métropole → Mégapole, avec primes et déblocages.
- **Catastrophes** : incendies (qui se propagent), tornades, météorites.
- **Cycle jour / nuit** avec fenêtres éclairées et réverbères, voitures sur les routes, fumées d’usines.
- **12 cartes de données** : électricité, eau, valeur foncière, pollution, criminalité, trafic, couvertures.
- **Inspecteur** : cliquez sur un bâtiment pour voir ce qui lui manque pour évoluer.
- **Conseiller**, tutoriel « Premiers pas », minicarte, annulation (Ctrl+Z).
- **Sauvegarde** locale (manuelle + automatique chaque janvier) et **export / import** par code.
- Sons synthétisés (Web Audio), interface adaptée au mobile.

## Commandes

| Touche | Action |
| --- | --- |
| Clic droit glissé (ou clic gauche avec Inspecter) | Déplacer la vue |
| ZQSD / WASD / flèches | Déplacer la vue |
| Molette, + / − | Zoom |
| Espace / P | Pause |
| 1 2 3 | Vitesse |
| V / N | Route / avenue |
| L | Ligne électrique |
| R / C / I / X | Zones résidentielle, commerciale, industrielle / dézoner |
| B | Bulldozer |
| T | Planter des arbres |
| M | Cartes de données |
| F / G / H | Budget / statistiques / aide |
| Ctrl+Z | Annuler |
| Échap | Annuler l’outil, fermer une fenêtre |

## Structure

```
Metropole/
├── index.html
├── css/style.css
└── js/
    ├── config.js    équilibrage : bâtiments, coûts, capacités, paliers
    ├── utils.js     aléatoire, bruit, couleurs, flou
    ├── map.js       création de la ville et génération du terrain
    ├── sprites.js   dessin procédural des sprites isométriques (jour, nuit, abandonné)
    ├── audio.js     sons synthétisés
    ├── sim.js       simulation (réseaux, croissance, cartes, budget, catastrophes)
    ├── render.js    rendu Canvas, tri de profondeur, voitures, particules, minicarte
    ├── tools.js     outils du maire et gestion souris / tactile
    ├── save.js      sauvegarde, export / import, annulation
    ├── ui.js        interface : barre, outils, inspecteur, fenêtres
    └── main.js      écran titre, ville de démo, boucle de jeu
```

Pour rééquilibrer le jeu, tout se règle dans `js/config.js` (coûts, capacités, rayons, paliers)
et dans `js/sim.js` (formules de demande, de valeur foncière et de croissance).

## Notes techniques

- Le rendu dessine d’abord le sol, puis les objets triés par profondeur. Les bâtiments de 2×2 et 3×3
  sont découpés en bandes verticales d’une demi-case pour éviter les erreurs de superposition.
- En vue éloignée, le sol est mis en cache par blocs de 16×16 cases et les sprites utilisent des
  versions à résolution réduite.
- Le jeu fonctionne en `file://` : les scripts sont classiques (pas de modules ES).
