---
statut: actif
maj: 2026-12-24
prochaine_etape: STEPH teste l'aperçu Vercel de la PR « Montée Astro 5 → 7 » (admin connecté, photos, formulaires) puis la fusionne.
bloque_par:
---
# Avancement — lodge-des-almadies

## Où on en est
Le site a été refondu le 05/11. Depuis le 17/11, le module « services hôtel » est construit par lots, fusionnés dans `main` jusqu'au lot 5 (fiches de ménage papier lues par IA, #11, en production le 22/11, migration 0008). Le lot 6 (registre des cartes RFID, objets trouvés, #12, migration 0009) est en production depuis le 22/11, vérifié (pages 302, API 401, tables vides). La lecture réelle d'écriture manuscrite reste à mesurer (pas de clé API ni de fiches réelles). Le plan ne prévoit pas de lot après le 6 ; l'onglet Rapports (occupation, délais, consommation) a été ajouté ensuite, sans migration. Audit de nuit du 24/12 : en-têtes de sécurité sur tout le site, dépendances corrigées sans changement majeur, photos allégées de 65 %, cache des ressources statiques. Montée vers Astro 7 en pull request (24/12), à tester par STEPH avant fusion.

## Évolutions proposées
- Fixer une durée de conservation des noms de clients (séjours) et du journal d'audit, puis une purge automatique (RGPD).
- Ajouter `ANTHROPIC_API_KEY` sur Vercel, puis mesurer la lecture des fiches sur 10 fiches réelles et fixer le modèle (`SHEETS_MODEL`).
- Vérifier en production les alertes WhatsApp (lot 3b), l'e-mail du matin et les impressions A4 réelles.
- Installer le site sur la VM Oracle (Caddy) puis basculer le domaine lodgedesalmadies.com vers la VM (docs/MIGRATION_ORACLE.md).

## Journal
### 2026-12-24 (montée Astro 7, branche chore/astro-7)
- Astro 5.18 → 7.5 en deux étapes (6.4 puis 7.5), @astrojs/vercel 9 → 12, @astrojs/node 9 → 11, @astrojs/sitemap 3.7.8, @vercel/blob 3, Vite 8. npm audit : 20 failles (1 critique, 13 élevées) → 0.
- Faille x-astro-path fermée (en-tête ignoré sans le secret du build, testé sur la fonction construite). Overrides limités aux outils de build (path-to-regexp, tar, css-select/css-what de svgo).
- `astro.config.mjs` : `compressHTML: true` (garde les espaces d'Astro 6) et `vite.build.cssTarget` (garde `-webkit-backdrop-filter` pour Safari/iOS < 18). `engines.node` ≥ 22.23.4.
- Vérifié en local (Node) contre Astro 5 : 66 adresses (statuts, redirections FR/EN/ES, HTML), captures 390 px et 1366 px identiques au pixel près, connexion de secours et déconnexion. `/sitemap.xml/` (avec « / ») répond désormais 404 (changement d'Astro 6).
- Redirection `/en/chambres/<type>` corrigée : sans « / » final, Vercel renvoyait vers `/en/rooms/[slug]/` en toutes lettres (règle statique de l'adaptateur). Elle passe par une route serveur (`src/pages/en/chambres/[slug].ts`), avec ou sans « / ».
- `astro check` à 0 erreur : les listes vides du contenu par défaut (lignes internes et menus du restaurant) sont typées dans `src/lib/content.ts` (8 erreurs dans `restaurant.astro`, présentes avant la montée).
### 2026-12-24 (audit de nuit)
- En-têtes de sécurité posés par le middleware sur toutes les pages (nosniff, X-Frame-Options, CSP `frame-ancestors`/`object-src`/`base-uri`, Referrer-Policy, Permissions-Policy) ; l'espace protégé garde sa version stricte (`src/lib/http.ts`, `src/middleware.ts`, test `tests/security-headers.test.ts`).
- JSON des balises `<script>` échappé (`scriptJson`, JSON-LD de `Base.astro` et `contact.astro`) ; nom du formulaire de contact ramené sur une ligne.
- `npm audit fix` sans changement majeur (vite, cross-spawn, tar…) ; 40 photos recompressées (12,6 Mo → 4,4 Mo, mêmes dimensions) ; cache navigateur `/_astro/` (1 an) et `/img/` (1 jour) dans `vercel.json`.
- Redirections anglaises en double retirées d'`astro.config.mjs` (collision signalée par Astro).
### 2026-12-15
- Hébergement sur la VM Oracle existante (celle de Dolibarr), derrière son Caddy au lieu de Cloudflare Tunnel : `deploy/oracle/install.sh` (idempotent : place disque, image Alpine, migrations, bloc Caddy balisé validé avant rechargement), guide `docs/MIGRATION_ORACLE.md`. Neon et Vercel Blob inchangés. `pg` passe en dépendance d'exécution (migrations depuis l'image). Vercel reste la production jusqu'à la bascule.
### 2026-12-08
- Onglet Rapports (hors plan) : occupation (taux, nuitées, durée moyenne, nuit la plus chargée), délais de prise en charge et de réalisation des demandes (par service) et des pannes (par priorité), consommation et pertes d'articles. Chiffres seulement, aucun nom de client.
- Fichiers clés : `src/lib/hotel/reports-core.ts` (logique pure, 11 tests), `reports.ts`, route `/api/hotel/reports`, page `/admin/hotel/rapports/`. Module `reports` : direction E, réception et gouvernante L. Aucune migration.
### 2026-11-29 (mise en ligne, réunion du 28/11)
- Espagnol sous `/es/` (adresses `/es/tarifas/`, `/es/seminarios/`, `/es/habitaciones/…`, `/es/restaurante/`, `/es/servicios/`, `/es/contacto/`), dictionnaire `src/i18n/es.json`, sélecteur FR | EN | ES, `hreflang` et plan du site à trois langues. Admin > onglet « Traductions » : choix de la langue (EN ou ES). Les noms de types de chambre de la base restent en français en espagnol (pas de colonne espagnole). Page client QR `/c/` inchangée (FR/EN).
- Page et onglet Boutique supprimés (les anciennes adresses redirigent vers Services) ; ils sont aussi retirés du contenu déjà enregistré dans l'admin. Séminaires placé avant le Restaurant (menu, accueil, services). Restaurant L'ENVERS présenté comme indépendant (restaurant d'Yve).
- Bouton WhatsApp flottant : numéro dans admin > Réglages (chiffres, ex. 221771234567) ; tant qu'il est vide, le bouton n'apparaît pas.
### 2026-11-27 (suite)
- Prix sur une seule ligne sur /tarifs/ et les pages chambres (« 49 000 FCFA ≈ 75 € » ne se coupe plus, c'est le libellé qui passe à la ligne).
- Nombre de personnes par chambre : migration 0012 (`rooms.base_capacity` et `max_capacity`, vides = comme le type). Réglable dans la fiche chambre du back-office (2/2 sans lit supplémentaire, 2/3 avec, 3/3 chambre triple). Le contrôle de capacité des séjours et la page client du QR code utilisent la capacité effective.
### 2026-11-27 (anglais)
- Site public en anglais sous `/en/` (accueil, hôtel, chambres, tarifs, restaurant, séminaires, boutiques, galerie, FAQ, contact), sélecteur FR | EN, `hreflang`, plan du site bilingue. Dictionnaire `src/i18n/en.json`, mode d'emploi et glossaire dans `docs/i18n.md`. Les textes de la base utilisent les colonnes anglaises déjà présentes. Admin et page QR `/c/` restent en français.

### 2026-11-26
- Mise à jour du descriptif des chambres (nouveau tableau de STEPH) : migration 0011 (superficies, literie « triple », « frigo bar », nouveau type STD-B2 pour les 13 standards du bâtiment B sans lit supplémentaire).
- Équipements par chambre : une chambre hérite de la grille de son type, `room_amenities` ne garde que les écarts (203 communique avec la 201 ; les 205 et 207 forment le type STD-AR2, sans communication). Réglable dans le back-office Chambres, listing Excel (`/api/hotel/rooms/amenities`).
- Page client du QR code : bloc « Votre chambre en détail » (inclus / sur demande / en supplément). Pages chambres du site : équipements lus dans la base.
- Réponses de STEPH (27/11) : les chambres 103 à 106 restent à 49 000 FCFA ; « double ou twin » = lits collés ou séparés, « double » = pas de twin ; lit supplémentaire seulement dans les types indiqués ; « minibar » retiré de la description de la suite (on garde « frigo bar »). Le tableau compte maintenant 13 types : STD-B2, STD-AR2 (205, 207) et STD-AP2 (202, 204, 208) sont « sans lit supplémentaire ».

### 2026-11-25
- Descriptif des chambres (tableau Excel de STEPH) en PR : migration 0010 avec 10 types de chambre (tarif 2027, lit sup., descriptions FR/EN), 32 équipements par type et les 36 chambres. Insertion seulement si absent : rien de saisi dans l'application n'est écrasé. C'est la seule migration qui contient des données de l'hôtel (base de production vide le 25/11).
- Back-office chambres : tarif, emplacement, descriptions et grille d'équipements modifiables par type.
- Site : tableau des tarifs en 10 catégories (36 chambres), pages Suites / Double / Twin et llms.txt alignés sur le descriptif.
- Réponses de STEPH (25/11) : pas de balcon dans les 15 standards B, la 201 est à 63 000 FCFA. Les 103 à 106 (balcon côté route, 63 000 FCFA) sont bien au bâtiment A. Restent à confirmer : superficies, répartition twin / double.

### 2026-11-22 (nuit)
- Lot 6 fusionné et en production (#12) : registre des cartes RFID (client, passe, personnel) et objets trouvés (`src/lib/hotel/keys*.ts`, routes `cards` et `lost`, page `/admin/hotel/cartes/`, migration 0009).
- Une carte déclarée perdue ou retirée ne redevient jamais active ; une carte perdue sort du registre actif, écrit dans le cahier de liaison et le journal d'audit.
- Lot 5 fusionné et vérifié en production (#11).

### 2026-11-22 (soir)
- Lot 4 en production : dossiers de groupes, calendrier des salles sans chevauchement, devis et feuille de fonction (#10).
- Lot 5 en PR n°11 : fiche de ménage A4, photo lue par l'API Claude, validation par la gouvernante (`src/lib/hotel/sheets*.ts`, `vision.ts`, migration 0008). Photos purgées après 30 jours.
- Nouvelles variables : `ANTHROPIC_API_KEY`, `SHEETS_MODEL` (facultative) ; fonctions Vercel limitées à 60 s.

### 2026-11-22
- Création du suivi (inventaire automatique, fiches complétées à partir des docs et des derniers commits).
- Lots 1a à 3b du module services hôtel, fusionnés dans `main` (#4 à #9).
- CI : build à chaque pull request et push sur `main`.
