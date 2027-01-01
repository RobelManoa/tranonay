# Plan d'implémentation : DevSecOps et préparation à la production

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** corriger les vulnérabilités et les défauts de production, ajouter la CI (tests, Snyk, SonarQube Cloud) et optimiser le site public, les stocks et les réservations.

**Architecture:** on mesure d'abord, puis on met les dépendances à jour, on corrige, on optimise et on branche la CI. Les en-têtes de sécurité sont produits au build à partir d'une seule source et servis à l'identique par Netlify et `vite preview`.

**Tech Stack:** React 19, Vite 7, vite-react-ssg, Vitest 5, Playwright, Supabase (pgTAP), Netlify, GitHub Actions, Snyk, SonarQube Cloud.

**Spec:** `docs/superpowers/specs/2027-01-01-devsecops-production-design.md`

## Global Constraints

- Branche `feat/devsecops`. Ni push, ni PR, ni fusion, ni `supabase db push`.
- Messages de commit en français, terminés par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` (règle de `CLAUDE.md`).
- `.env.local` : ne jamais le lire ni le modifier. Aucune clé ni numéro MVola dans un fichier suivi.
- TDD : test rouge, puis vert. Textes d'interface et documents en français. Aucune donnée inventée.
- Les pages publiques ne chargent jamais `supabase-js` (`npm run check:bundle`).
- Lint React : pas de `setState` synchrone dans un effet.
- Node 22 en CI et sur Netlify. Adresse du site : `https://tranonayy.netlify.app`.
- Jamais `git commit` enchaîné après un lint avec `;`.

## Review Focus

1. Nombre de lignes multiple exact de la taille de page : aucune ligne perdue, pas de boucle sans fin (tâche 7).
2. Corps de demande de moins de 16 000 caractères mais de plus de 16 Ko (accents, emojis) : 413 (tâche 5).
3. `VITE_SUPABASE_URL` absente ou avec un chemin : la CSP reste valide et le site peut joindre Supabase (tâche 6).
4. Changement d'onglet pendant qu'un « Voir plus » charge : les lignes de l'ancien onglet n'apparaissent pas (tâche 9).
5. Réservation qui change de statut entre deux pages : jamais affichée en double (tâche 9).

---

### Task 1: Mesures de départ

**Files:** Create `docs/performance.md`.

**Interfaces:** Produces : le tableau « Avant » repris par les tâches 11 et 12.

- [ ] **Step 1:** `npm run build`, puis `npm run preview -- --port 4173 --strictPort` en arrière-plan.
- [ ] **Step 2:** pour `/`, `/tarifs-devis`, `/chambres` :
  `CHROME_PATH="$(node -e "console.log(require('@playwright/test').chromium.executablePath())")" npx --yes lighthouse@12 http://localhost:4173<chemin> --output=json --output-path=<scratchpad>/lh-<nom>.json --chrome-flags="--headless=new"` (profil mobile par défaut).
- [ ] **Step 3:** noter dans `docs/performance.md` : performance, LCP, CLS, TBT, octets d'images et de JavaScript par page, la commande exacte ; arrêter le serveur lancé.
- [ ] **Step 4:** commit `docs: mesures de performance avant optimisation`.

### Task 2: Vulnérabilités corrigeables sans montée majeure

**Files:** Modify `package.json`, `package-lock.json`, `.npmrc`.

- [ ] **Step 1:** `npm audit --json` dans le scratchpad : noter la liste de départ (26).
- [ ] **Step 2:** `npm update` puis `npm audit fix` (sans `--force`). Viser `vite` ≥ 7.3.8, `sharp` ≥ 0.35.6, `postcss` ≥ 8.5.35, `vite-react-ssg` 0.9.3.
- [ ] **Step 3:** pour chaque vulnérabilité restante hors `react-router`, ajouter un `overrides` ciblant la première version corrigée (dont `parse5` sous le `jsdom` de `vite-react-ssg`).
- [ ] **Step 4:** retirer `legacy-peer-deps=true`, lancer `npm ci`. En cas d'échec de résolution, le remettre et noter la raison en commentaire dans `.npmrc`.
- [ ] **Step 5:** `npm run lint && npm test && npm run build && npm run check:bundle` : tout passe, 479 tests ou plus ; `npm audit` ne liste plus que `react-router` et ses dépendants.
- [ ] **Step 6:** commit `fix(securite): dépendances vulnérables mises à jour`.

### Task 3: react-router 7

**Files:** Modify `package.json`, `package-lock.json`, les imports signalés par les tests.

- [ ] **Step 1:** `npm install react-router-dom@^7.18.8` ; si le pair `vite-react-ssg` bloque, déclarer `overrides` `"vite-react-ssg": { "react-router-dom": "$react-router-dom" }`.
- [ ] **Step 2:** `npm run lint && npm test && npm run build && npm run check:bundle` : tout passe, les 23 pages sont pré-rendues.
- [ ] **Step 3:** `npm run db:start`, `npm run db:test` après `npm run db:reset`, puis `npm run e2e` (avec les variables vides de `CLAUDE.md`) : tout passe, sans erreur d'hydratation dans la console.
- [ ] **Step 4:** si l'étape 2 ou 3 échoue et n'a pas de correctif simple : `git checkout package.json package-lock.json`, **s'arrêter** et présenter les options au propriétaire.
- [ ] **Step 5:** `npm audit` : 0 vulnérabilité. Commit `fix(securite): react-router 7`.

### Task 4: Adresse du site

**Files:** Modify `src/data/site.js:9-10`, `README.md`, tests et fixtures qui citent `ny-tranonay.netlify.app` ; Test `src/data/site.test.js`.

- [ ] **Step 1:** test `utilise l'adresse de production` : `expect(SITE_URL).toBe('https://tranonayy.netlify.app')`. Rouge.
- [ ] **Step 2:** corriger la constante et les mentions ; `grep -rn "ny-tranonay.netlify" src scripts e2e public index.html README.md` ne renvoie rien.
- [ ] **Step 3:** `npm test && npm run build` ; `grep -c tranonayy dist/sitemap.xml` > 0. Commit `fix(seo): adresse de production`.

### Task 5: Fonctions Netlify

**Files:** Modify `netlify/lib/handlers.js`, `netlify/lib/http.js` ; Test `netlify/lib/handlers.test.js`, Create `netlify/lib/http.test.js`.

**Interfaces:** Produces : `respond(request, handler, deps = {})` avec `deps.supabase` et `deps.logger` (défauts : `serviceClient()` et `console`) ; les handlers reçoivent `{ supabase, content, logger }`.

- [ ] **Step 1:** tests, rouges :
  - `refuse une réception au-delà de la capacité` : `request({ formula: 'reception', provider: 'externe', slots: undefined, guests: 51 })` → 400, `La réception accueille 50 personnes maximum.` ; 50 invités accepté.
  - `refuse un corps de plus de 16 Ko` : `'é'.repeat(9000)` dans `message` → 413, `Demande trop volumineuse.`, handler non appelé.
  - `journalise une erreur 500 sans jeton ni message` : handler qui lève `new Error('secret 0340000000')` → 500, `logger.error` appelé une fois, ses arguments ne contiennent ni `secret` ni le jeton.
  - `journalise le code d'une erreur SQL masquée` : rpc `{ code: '23505' }` → 500 et `23505` journalisé.
- [ ] **Step 2:** implémenter. Taille mesurée en octets (`request.text()` puis `Buffer.byteLength`, limite 16 384). Journal : nom de la fonction, `error.name`, `error.code` seulement.
- [ ] **Step 3:** `npm test` vert. Commit `fix(securite): capacité de la réception, taille des demandes et journal des erreurs`.

### Task 6: CSP et en-têtes

**Files:** Create `scripts/lib/security-headers.mjs`, `scripts/lib/security-headers.test.js` ; Modify `vite.config.js`, `netlify.toml` (retirer les blocs `[[headers]]`), `e2e/helpers.js`, `e2e/reservation.spec.js`, `e2e/admin.spec.js`.

**Interfaces:** Produces :
- `inlineScriptHashes(html: string): string[]` (`'sha256-…'` des `<script>` sans `src` et exécutables ; `ld+json` ignoré)
- `buildHeadersFile({ hashes: string[], supabaseUrl?: string }): string` (format `_headers` Netlify)
- `parseHeadersFile(text: string): { path: string, headers: Record<string,string> }[]`

- [ ] **Step 1:** tests, rouges :
  - `ignore le JSON-LD et les scripts externes`, `ne répète pas une empreinte`.
  - la CSP contient : `default-src 'self'`, `script-src 'self' <empreintes>` sans `unsafe-inline`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:`, `font-src 'self'`, `frame-src https://www.google.com`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'self'`.
  - `connect-src` : `'self'` + origine seule de `supabaseUrl` ; sans URL, `https://*.supabase.co`.
  - `/*` porte aussi `Strict-Transport-Security: max-age=31536000`, `Cross-Origin-Opener-Policy: same-origin` et les quatre en-têtes actuels ; `/assets/*` garde le cache d'un an.
- [ ] **Step 2:** implémenter ; dans `onFinished`, lire tous les `.html` de `dist` (récursif), écrire `dist/_headers`. L'URL Supabase vient de `loadEnv(mode)`.
- [ ] **Step 3:** plugin `preview` : `configurePreviewServer` applique `dist/_headers`, relu à chaque requête (le test e2e reconstruit `dist`).
- [ ] **Step 4:** aide e2e `collectCspViolations(page): string[]` (messages console contenant `Content Security Policy`) ; les parcours réservation et admin, plus une visite de `/` et `/contact`, attendent `[]`.
- [ ] **Step 5:** `npm test && npm run build && npm run e2e` verts. Commit `feat(securite): CSP et en-têtes générés au build`.

### Task 7: Lecture complète au-delà de 1 000 lignes

**Files:** Create `src/lib/fetch-all.js`, `src/lib/fetch-all.test.js` ; Modify `src/admin/fake-supabase.js`, `src/admin/stock/api.js`, `src/admin/equipment/api.js`, `src/booking/api.js`, `src/admin/bookings/api.js`, leurs tests.

**Interfaces:** Produces : `fetchAll(page: (from: number, to: number) => Promise<{data, error}>, { size = 500 } = {}): Promise<{ data: any[] | null, error }>`, compatible avec `unwrap`.

- [ ] **Step 1:** tests, rouges : 0 ligne (1 appel) ; 499 (1 appel) ; 500 (2 appels, 500 lignes) ; 1 200 (3 appels : `0-499`, `500-999`, `1000-1499`) ; une erreur à la 2ᵉ page est renvoyée avec `data: null`.
- [ ] **Step 2:** implémenter ; faire renvoyer par `rpc` du faux client un résultat qui accepte aussi `.range()`.
- [ ] **Step 3:** l'appliquer, avec un ordre stable, à : `listProducts`, `listItems`, `loadEquipmentStock` (`item_id, location_id`), `loadRecentMovements` (`id`), `getAvailability` (`day, resource`), `listBlocking`, `listBlocked`, `listMyBookings`. Un test par API vérifie la présence de `range`.
- [ ] **Step 4:** `npm test` vert. Commit `fix(donnees): plus de listes tronquées à 1 000 lignes`.

### Task 8: Stocks calculés par la base

**Files:** Create `supabase/migrations/20270102000001_stock_overview.sql` ; Modify `supabase/tests/07_stock.test.sql`, `src/admin/stock/api.js` et son test, `src/admin/pages/Stocks.jsx`, `Stocks.test.jsx`, `ComptesDuJour.test.jsx` ; Delete `src/admin/stock/stock-stats.js` et son test (plus utilisés).

**Interfaces:** Consumes : `fetchAll`. Produces : SQL `public.stock_overview(p_today date) returns table(product_id bigint, stock integer, sold30 integer)` ; JS `loadStockOverview(today)` → `{ products: [{ ...produit, stock, sold30 }] }`.

- [ ] **Step 1:** pgTAP, rouge : ajuster `plan()` ; vente à J-29 comptée, à J-30 non, à J+1 non ; produit sans vente → `sold30 = 0` ; client connecté → `Accès refusé.` ; `anon` sans droit d'exécution.
- [ ] **Step 2:** migration : `security definer`, `set search_path = ''`, `stock_assert_admin()`, `revoke` de `public, anon`, `grant` à `authenticated`. `npm run db:reset && npm run db:test` verts.
- [ ] **Step 3:** adapter les tests JS (rouge), puis l'API et la page (« Vendus (30 jours) » lit `product.sold30`). `npm test && npm run lint` verts.
- [ ] **Step 4:** commit `perf(admin): stocks et ventes sur 30 jours calculés par la base`.

### Task 9: Réservations paginées

**Files:** Modify `src/admin/bookings/api.js`, `src/admin/pages/Reservations.jsx`, `src/admin/AdminLayout.jsx`, tests associés, `e2e/reservation.spec.js` si besoin.

**Interfaces:** Produces : `list({ tab, search, page = 0 })` → `{ rows, hasMore }` (pages de 50, 51 lignes demandées par `range`) ; `Shell` fournit `<Outlet context={{ pending }} />`.

- [ ] **Step 1:** tests, rouges :
  - API : `range(0, 50)` puis `range(50, 100)` ; 51 lignes → 50 et `hasMore` ; colonnes demandées = `id, ticket_number, status, declared_at, contact_name, formula, start_date, end_date, total, deposit_amount` ; ordre départagé par `id`.
  - Page : « Voir plus » ajoute la page suivante ; une ligne déjà affichée n'est pas doublée ; changer d'onglet pendant le chargement ignore la réponse en retard ; `pendingCount` n'est pas appelé par la page.
- [ ] **Step 2:** implémenter. Bouton « Voir plus », libellé « Chargement… » pendant l'appel.
- [ ] **Step 3:** `npm test && npm run lint` verts. Commit `perf(admin): réservations par pages de 50`.

### Task 10: CI, Snyk et SonarQube

**Files:** Create `.github/workflows/ci.yml`, `.github/dependabot.yml`, `.nvmrc` (`22`) ; Delete `.github/workflows/build.yml` ; Modify `sonar-project.properties`, `vite.config.js`, `package.json`, `.gitignore` (`coverage`).

**Interfaces:** Produces : script `test:coverage` = `vitest run --coverage` → `coverage/lcov.info` ; jobs `qualite`, `base`, `snyk`, `sonar`.

- [ ] **Step 1:** ajouter `@vitest/coverage-v8` (même version que `vitest`), `coverage` v8 avec `lcov` et `text-summary`, sur `src`, `netlify`, `scripts`. `npm run test:coverage` produit le fichier.
- [ ] **Step 2:** écrire `ci.yml` selon le tableau de la spec (§5) : déclencheurs `push` (toutes branches), `pull_request`, `schedule` hebdomadaire ; `permissions: contents: read` ; `concurrency` par référence.
  - `qualite` : `npm ci`, lint, `test:coverage` (artefact `coverage`), build, `check:bundle`, `npm audit --audit-level=high`.
  - `base` : `npx supabase start`, `npm run db:test`, `npx playwright install --with-deps chromium`, `npm run e2e`.
  - `snyk` : `npx --yes snyk@<version figée> test --severity-threshold=high` puis `... code test --severity-threshold=high`.
  - `sonar` : `needs: qualite`, `fetch-depth: 0`, récupère l'artefact, action Sonar.
  - Sans jeton : message et sortie réussie, **uniquement** pour les PR de fork et de Dependabot ; ailleurs, échec.
- [ ] **Step 3:** actions épinglées par empreinte, lue avec `gh api repos/<dépôt>/commits/<tag> --jq .sha`, version en commentaire.
- [ ] **Step 4:** `sonar-project.properties` : `sonar.sources=src,netlify,scripts,supabase`, `sonar.tests=src,netlify,scripts`, `sonar.test.inclusions=**/*.test.js,**/*.test.jsx`, exclusions (`**/*.jpg,**/*.fixture.json,src/data/content.seed.json`, tests côté sources), `sonar.coverage.exclusions=scripts/**,supabase/**`, `sonar.javascript.lcov.reportPaths=coverage/lcov.info`, `sonar.qualitygate.wait=true`.
- [ ] **Step 5:** `dependabot.yml` : `npm` et `github-actions`, hebdomadaire, mineures et correctifs groupés.
- [ ] **Step 6:** valider avec `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:1.7.7` (aucune erreur). Commit `ci: tests, base, Snyk et SonarQube Cloud`.

### Task 11: Optimisation du site public

**Files:** Modify selon les mesures : `src/lib/images.js`, `src/components/Photo.jsx`, `src/components/HeroSlider.jsx`, `src/components/Layout.jsx`, `vite.config.js`, `scripts/check-public-bundle.mjs` et son test.

- [ ] **Step 1:** lire les audits Lighthouse de la tâche 1 ; lister les trois plus gros gains (LCP, poids d'image, JavaScript inutilisé).
- [ ] **Step 2:** les appliquer un par un, en remesurant après chacun ; ne garder que ce qui améliore. Toute logique nouvelle a son test. La qualité visuelle des photos reste identique à l'œil.
- [ ] **Step 3:** budget : `checkPublicBundle(dir, { maxBytes })` additionne les fichiers JavaScript de l'accueil et échoue au-delà ; test rouge puis vert ; `maxBytes` = valeur obtenue + 10 %.
- [ ] **Step 4:** colonne « Après » dans `docs/performance.md` ; cible ≥ 90 en performance mobile, sinon expliquer l'écart.
- [ ] **Step 5:** `npm test && npm run build && npm run check:bundle && npm run e2e` verts. Commit `perf: site public`.

### Task 12: Relecture du reste, documentation, vérification finale

**Files:** Create `docs/securite.md` ; Modify `README.md`, `CLAUDE.md`, plus les fichiers corrigés.

- [ ] **Step 1:** relire ce qui ne l'a pas été : `src/components`, `src/pages`, `src/account`, `src/booking`, le reste de `src/admin`, `supabase/config.toml`, `e2e`. Chercher : injection, redirection ouverte, donnée sensible exposée ou journalisée, action double, échec silencieux, page blanche sur erreur.
- [ ] **Step 2:** corriger les défauts de sécurité ou bloquants, test d'abord, un commit par défaut ; noter les mineurs dans `CLAUDE.md`.
- [ ] **Step 3:** `docs/securite.md` : contrôles en place, exceptions d'audit (aucune attendue), secrets et réglages à faire (GitHub, SonarQube « Automatic Analysis », Snyk Code activé, protection de `main`), liste à mettre à jour au changement de domaine (`SITE_URL`, Netlify, Supabase Auth, Google OAuth), recommandations hors périmètre.
- [ ] **Step 4:** `npm audit`, `npm run lint`, `npm run test:coverage`, `npm run build`, `npm run check:bundle`, `npm run db:reset`, `npm run db:test`, `npm run e2e` : tout vert ; recopier les résultats dans le compte rendu.
- [ ] **Step 5:** commit `docs: sécurité, README et mémoire de projet`.
