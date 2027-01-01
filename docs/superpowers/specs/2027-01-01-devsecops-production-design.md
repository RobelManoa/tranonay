# DevSecOps et préparation à la production

Date : 1er janvier 2027. Branche : `feat/devsecops` (partie de `feat/stocks-materiel`). Design validé par le propriétaire.

## 1. Objectif

Préparer le projet à la production : à chaque changement, la qualité et la sécurité sont vérifiées automatiquement, les
vulnérabilités connues sont corrigées, les défauts qui apparaîtraient en production sont traités, et le site public comme
l'administration (stocks, réservations) sont optimisés, avec des mesures avant et après.

Hors périmètre : nouvel écran, refonte visuelle, paiement, montée de Tailwind 4 ou de Vite 8, double authentification
administrateur, limitation de débit au-delà de celle de Supabase.

## 2. État de départ

- 479 tests, lint et build : au vert. Aucune CI, hormis `.github/workflows/build.yml` (analyse SonarQube seule) et
  `sonar-project.properties`, ajoutés par le propriétaire.
- `npm audit` : 26 vulnérabilités (2 critiques, 16 élevées, 6 modérées, 2 faibles) ; sans les dépendances de développement :
  5 (4 élevées, 1 modérée).
- Relus : fonctions Netlify, migrations des réservations, des stocks et du matériel, authentification, accès aux données
  admin. Le reste est relu pendant le lot 2.

## 3. Lot 1 — Vulnérabilités

Critiques (`vite`, `cross-spawn`) et élevées d'abord, puis le reste. Ordre des moyens : mise à jour compatible, puis
`overrides` dans `package.json` pour les dépendances indirectes, puis montée de version majeure.

**Point à risque : `react-router`.** Aucun correctif en 6.x ; il faut la 7.18.8 ou plus. `vite-react-ssg` 0.9.3 déclare
`react-router-dom ^6.14.1`. On tente la 7, vérifiée par les tests, le build (23 pages pré-rendues), `check:bundle` et les
parcours e2e. En cas d'échec, on s'arrête et on présente les options au propriétaire.

`.npmrc` contient `legacy-peer-deps=true` : à retirer si l'installation passe sans lui.

Fin du lot : `npm audit` à 0. Toute exception restante est nommée et justifiée dans `docs/securite.md` ; aucune exception
critique ou élevée sans accord du propriétaire.

## 4. Lot 2 — Sécurité et production

Chaque correctif est précédé d'un test qui échoue.

| Défaut constaté | Correction |
|---|---|
| Lectures limitées à 1 000 lignes sans erreur (`max_rows`) : ventes sur 30 jours, listes de réservations, disponibilités | Agrégation en base, pagination, ou lecture par pages (voir lot 4) |
| Nombre maximal d'invités de la réception contrôlé seulement dans l'interface | Refus dans `parseBookingRequest` (la création passe uniquement par la fonction Netlify) |
| Aucune politique de sécurité du contenu | CSP et en-têtes (`Strict-Transport-Security`, `frame-ancestors`, `Cross-Origin-Opener-Policy`) |
| Fonctions Netlify sans trace des erreurs 500, sans limite de taille | Journal serveur sans donnée personnelle ni jeton ; corps limité à 16 Ko (413) |
| `SITE_URL` vaut `ny-tranonay.netlify.app`, alors que l'adresse réelle est `tranonayy.netlify.app` (confirmé par le propriétaire) | Corriger (canoniques, sitemap, Open Graph, README). Un nom de domaine est envisagé : `SITE_URL` reste le seul endroit du code à changer, et `docs/securite.md` liste les réglages hors code à mettre à jour (Netlify, Supabase Auth, Google OAuth) |

**CSP.** Écrite à partir d'une seule source, qui produit les en-têtes servis par Netlify et ceux de `vite preview`, pour que
les parcours e2e la vérifient. Elle autorise le site, Supabase et la carte Google. Les scripts en ligne générés par le
pré-rendu sont autorisés par empreinte, pas par `unsafe-inline` ; les styles en ligne le restent (animations).

**Relecture du reste** (composants publics, écrans de compte, réservation, autres pages admin, configuration Auth) : les
défauts de sécurité ou bloquants en production sont corrigés ; les mineurs vont dans `CLAUDE.md`.

Toute modification de la base passe par une nouvelle migration, testée en local. Rien n'est appliqué en ligne.

## 5. Lot 3 — CI (GitHub Actions)

| Job | Contenu | Quand |
|---|---|---|
| `qualite` | `npm ci`, lint, tests avec couverture, build, `check:bundle`, `npm audit` (échec dès « élevé ») | toutes les branches |
| `base` | Supabase local, pgTAP, parcours Playwright | toutes les branches |
| `snyk` | dépendances (Open Source) et code (Snyk Code), échec dès « élevé » | PR, `main`, et une fois par semaine |
| `sonar` | analyse avec la couverture, attente de la quality gate | PR et `main` |

- Permissions en lecture seule par défaut ; actions épinglées par empreinte de commit.
- Node 22, comme sur Netlify (`.nvmrc`).
- Sans secret disponible (PR de fork ou de Dependabot), `snyk` et `sonar` sont ignorés avec un message.
- Dependabot : npm et actions, chaque semaine, mises à jour mineures groupées.
- `sonar-project.properties` : sources limitées à `src`, `netlify`, `scripts` et `supabase` ; tests déclarés ; `dist`,
  données et images exclues ; rapport `coverage/lcov.info`.

**Offres gratuites.** SonarQube Cloud : projets publics sans limite de lignes ; l'analyse par branche est limitée à `main` et
aux PR, avec la quality gate par défaut (dont 80 % de couverture sur le nouveau code). Snyk : l'offre gratuite compte les
tests par mois ; la documentation indique que ces limites visent les dépôts privés. D'où les déclencheurs réduits.

**À faire par le propriétaire :** secrets `SNYK_TOKEN` et `SONAR_TOKEN` ; désactiver « Automatic Analysis » dans SonarQube
Cloud ; après la première exécution, protéger `main` en exigeant les quatre jobs. Netlify construit `main` sans attendre la
CI : la protection de branche est ce qui empêche un code rouge d'arriver en production.

## 6. Lot 4 — Optimisation

Mesure avant tout changement, puis après, consignée dans `docs/performance.md`.

**Site public.** Lighthouse mobile sur l'accueil, les tarifs et les chambres ; poids des images et du JavaScript. Leviers :
dimensions et qualité des images, chargement différé, priorité à la première image, découpage du JavaScript. Cible : score
de performance d'au moins 90 ; un écart est expliqué, pas masqué.

**Stocks.** Une fonction SQL réservée à l'administrateur renvoie par produit le stock et les ventes sur 30 jours (au lieu de
quatre lectures et d'un calcul dans le navigateur). Les lectures du matériel qui peuvent dépasser 1 000 lignes sont lues en
entier, par pages.

**Réservations.** Listes par pages de 50 avec « Voir plus » ; seules les colonnes affichées sont lues ; la pastille « à
vérifier » n'est plus relue en double à chaque changement de page ; les disponibilités sont lues en entier.

## 7. Critères de réussite

1. `npm audit` à 0, ou exceptions documentées et acceptées.
2. Les quatre jobs passent sur une pull request, quality gate comprise (vérifiable après le push, demandé par le
   propriétaire).
3. Les défauts du tableau du lot 2 sont couverts par des tests.
4. `npm test`, `npm run lint`, `npm run build`, `check:bundle`, `db:test` et `e2e` au vert.
5. Mesures avant et après dans `docs/performance.md`.

## 8. Ordre et livraison

Lots 1 à 4 dans l'ordre, avec des commits au fil du travail. Le propriétaire teste à la main à la fin. Ni push, ni PR, ni
fusion, ni migration en ligne sans sa demande.
