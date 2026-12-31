# Phase 4 — produits, stocks et matériel du lieu (administration) — plan d'implémentation

> **Pour les agents d'exécution :** SOUS-COMPÉTENCE REQUISE : utiliser superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans pour exécuter ce plan tâche par tâche. Les étapes utilisent la syntaxe à cases (`- [ ]`).

**Objectif :** L'administrateur peut, depuis son téléphone, gérer les boissons (produits, comptes du jour saisis à la main, stock avec alertes « À racheter ») et l'inventaire du matériel du lieu réparti par étage (ajout, déplacement, casse, perte, inventaire).

**Architecture :** Tables Postgres protégées par la RLS (administrateur seul). Les stocks ne sont **jamais stockés** : ils se déduisent d'un journal de mouvements en ajout seul, écrit uniquement par des fonctions SQL transactionnelles (`security definer`, contrôle `is_admin()`). Côté interface : bibliothèques pures testées (dates d'Antananarivo, quantités, statistiques), une couche d'accès fine au client Supabase qui traduit les erreurs en français, puis des écrans React chargés à la demande sous `/admin`.

**Pile :** Postgres/Supabase (pgTAP), React 19, react-router 6, Tailwind 3 (classes existantes `card-surface`, `input-field`, `field-label`, `btn-primary`, `btn-outline`, `touch-target`), Vitest + Testing Library (jsdom), Playwright.

**Spec :** `docs/superpowers/specs/2026-12-23-stocks-ventes-recettes-design.md` (sections « Décisions validées », « Données », « Matériel du lieu », « Fonctions SQL », « Écrans », « Erreurs et cas limites », phase 4). Hors de ce plan : recettes, `other_income`, `collect_balance`, vue `revenue_entries` (phase 5), dépenses, bénéfices.

## Contraintes globales

- Interface, messages et erreurs **en français** ; jamais de message technique brut ni de clé dans un message.
- Branche : **`feat/stocks-materiel`**, créée depuis `feat/application-reservation` (la phase 1, non fusionnée, fournit la coque `/admin`). Chaque commit se termine par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Aucun push, aucune fusion, **aucune migration appliquée à la base en ligne**.
- Toute écriture passe par une fonction SQL ; les tables de mouvements sont **en ajout seul** (déclencheur qui refuse `update`, `delete` et `truncate`). Aucune écriture directe dans `stock_movements`, `equipment_movements`.
- Seul l'administrateur lit et écrit (`public.is_admin()`) ; `anon` n'a aucun droit ; un compte client ne voit rien.
- Les montants et quantités sont des **entiers** (ariary, unités). Les jours (`day`) sont des dates **d'Antananarivo** (UTC+3, sans heure d'été) : `(now() at time zone 'Indian/Antananarivo')::date` en SQL, `todayInAntananarivo()` en JavaScript.
- **Convention d'erreur** : les fonctions SQL signalent une règle métier avec `raise exception '<message en français>'` (SQLSTATE `P0001`) ; la couche d'accès n'affiche **que** les messages `P0001` ; toute autre erreur devient un message générique.
- Interface d'abord pensée pour le téléphone : cartes plutôt que tableaux sous 640 px, zones tactiles `touch-target`, champs numériques `inputMode="numeric"`.
- `supabase-js` reste hors des bundles publics : `npm run build && npm run check:bundle` réussit à la fin.
- Stock des **boissons** : peut devenir négatif à la saisie des ventes (les ventes ont eu lieu ; le produit est signalé « stock à vérifier »). Stock du **matériel** : ne peut **jamais** devenir négatif (opération refusée).
- Alerte « À racheter » : `stock <= low_stock_threshold` **ou** jours de stock restants `< 7`.

## Revue ciblée (cas que la spec sous-entend sans les tester)

1. **Double clic / double envoi** : chaque bouton d'action est désactivé pendant l'appel ; un seul appel part (tâches 5 à 8).
2. **Saisie à minuit** : 23 h 50 UTC est déjà le lendemain à Antananarivo ; « aujourd'hui » et « jour futur » se calculent en UTC+3 (tâches 3, 6).
3. **Quantité mal saisie** : « 2,5 », « 2.5 », « -3 », « abc », vide : refusées en français ; « 007 » vaut 7 (tâche 3).
4. **Enregistrer deux fois la même journée** ne change rien ; modifier une journée n'écrit que l'écart ; changer un prix ne touche pas les journées passées (tâche 1).
5. **Matériel** : déplacer ou retirer plus que le disponible est refusé avec le nombre disponible ; déplacer vers le même emplacement refusé ; l'ordre des deux lignes d'un déplacement ne laisse jamais un total faux (tâches 2, 8).
6. **Compte client sur `/admin/…`** : ne lit ni ne modifie rien (pgTAP tâches 1 et 2, e2e tâche 9).

---

## Carte des fichiers

| Fichier | Rôle |
|---|---|
| `supabase/migrations/20261231000001_stock_products.sql` | produits, mouvements de stock, journées de ventes, vue `product_stock`, fonctions `save_sales_day`, `receive_stock`, `record_loss`, `record_count` |
| `supabase/migrations/20261231000002_equipment.sql` | emplacements, articles, mouvements de matériel, vue `equipment_stock`, fonctions `create_equipment_item`, `add_equipment`, `remove_equipment`, `move_equipment`, `count_equipment` |
| `supabase/tests/07_stock.test.sql`, `08_equipment.test.sql` | pgTAP |
| `src/admin/stock/dates.js` | `todayInAntananarivo`, `addDays`, `isFutureDay` |
| `src/admin/stock/quantity.js` | `parseQuantity` |
| `src/admin/stock/stock-stats.js` | `daysOfStockLeft`, `needsRestock`, `missingDays`, `bestSellers` |
| `src/admin/equipment/equipment-stats.js` | `itemTotals`, `summarize`, `filterByLocation`, `groupByCategory` |
| `src/admin/db-error.js` | `dbErrorMessage(error)` |
| `src/admin/stock/api.js`, `src/admin/equipment/api.js` | `createStockApi(supabase)`, `createEquipmentApi(supabase)` + `getStockApi()`, `getEquipmentApi()` |
| `src/admin/components/` (recréé) | `QuantityStepper.jsx`, `ActionButton.jsx`, `Notice.jsx` |
| `src/admin/pages/Produits.jsx`, `ComptesDuJour.jsx`, `Stocks.jsx`, `Materiel.jsx`, `MaterielFiche.jsx`, `Emplacements.jsx` | écrans |
| `src/admin/AdminLayout.jsx`, `src/routes.jsx` (modifiés) | navigation et routes |
| `e2e/stocks.spec.js`, `e2e/materiel.spec.js`, `e2e/helpers.js` (`loginAsAdmin`) | bout en bout |

---

### Tâche 1 : base de données — produits, mouvements de stock, comptes du jour

**Fichiers :**
- Créer : `supabase/migrations/20261231000001_stock_products.sql`, `supabase/tests/07_stock.test.sql`
- Branche : `git switch -c feat/stocks-materiel` (depuis `feat/application-reservation`), puis commit des docs (spec modifiée et ce plan) : `docs: matériel du lieu dans la spec des stocks, plan de la phase 4`.

**Interfaces — produit (schéma `public`) :**
- `products(id bigint identity pk, name text not null, category text not null default 'Autres', unit text not null default 'unité', sell_price integer not null check (>= 0), low_stock_threshold integer not null default 6 check (>= 0), active boolean not null default true, position integer not null default 0, created_at timestamptz default now())` ; `name` : 1 à 80 caractères après `btrim`, **unique sans tenir compte de la casse** (index unique sur `lower(btrim(name))`).
- `stock_movements(id bigint identity pk, product_id bigint not null references products (on delete restrict), kind text check in ('restock','sale','loss','count'), quantity integer not null check (<> 0), day date not null, note text, created_at timestamptz default now())` ; déclencheur « ajout seul » (update/delete/truncate refusés).
- `sales_days(day date pk, note text, updated_at timestamptz default now())`, `sales_day_items(day date references sales_days on delete cascade, product_id bigint references products, quantity integer not null check (> 0), unit_price integer not null check (>= 0), line_total integer generated always as (quantity * unit_price) stored, primary key (day, product_id))`.
- Vue `product_stock` (`security_invoker = true`) : `product_id`, `quantity int` = somme des mouvements (0 sans mouvement), pour **tous** les produits.
- Fonctions (`security definer`, `set search_path = ''`, `revoke … from public, anon`, `grant execute … to authenticated`, chacune commence par `if not public.is_admin() then raise exception 'Accès refusé.'`) :
  - `save_sales_day(p_day date, p_items jsonb, p_note text default null) returns void` — `p_items` = `[{"product_id": 1, "quantity": 3}, …]`.
  - `receive_stock(p_product_id bigint, p_quantity integer, p_day date, p_note text default null) returns void`
  - `record_loss(p_product_id bigint, p_quantity integer, p_day date, p_note text default null) returns void`
  - `record_count(p_product_id bigint, p_counted integer, p_note text default null) returns integer` — renvoie l'écart (constaté − théorique) ; jour = aujourd'hui à Antananarivo ; écart 0 : aucune ligne écrite.
- Règles de `save_sales_day` (spec « Fonctions SQL ») : une transaction ; verrouille (`for update`) les produits concernés ; jour futur refusé (« Cette date est dans le futur. ») ; quantité entière ≥ 0 sinon « Quantité invalide. » ; remplace les lignes de la journée ; n'écrit dans `stock_movements` **que l'écart** avec l'enregistrement précédent (un mouvement `sale` de signe − pour des ventes en plus, + pour des ventes en moins) ; ligne inchangée → **garde son prix figé**, ligne nouvelle ou modifiée → prix `products.sell_price` du moment ; quantité 0 retire la ligne ; journée sans ligne = journée saisie à zéro (ligne `sales_days` conservée) ; stock négatif **accepté**. `receive_stock` / `record_loss` : quantité entière > 0 (« Quantité invalide. »), jour non futur.

- [ ] **Étape 1 : créer la branche et enregistrer la documentation** (commit ci-dessus).
- [ ] **Étape 2 : écrire `07_stock.test.sql` (pgTAP) qui échoue** — rôles simulés comme dans `06_profiles.test.sql` (`set local role authenticated` + `request.jwt.claims`), un administrateur, un client. Assertions : (a) `anon` et un client ne lisent aucune table ni la vue (`throws_ok 42501` ou 0 ligne) et ne peuvent appeler aucune fonction (`throws_ok` « Accès refusé. » ou 42501) ; (b) l'administrateur crée deux produits, `product_stock` vaut 0 ; nom en double ignorant la casse refusé (23505), nom vide refusé (23514) ; (c) `receive_stock(p, 24, jour)` → stock 24 ; `record_loss(p, 2, …)` → 22 ; quantité 0 ou −1 → « Quantité invalide. » ; (d) `record_count(p, 20)` renvoie −2 et le stock vaut 20 ; `record_count(p, 20)` à nouveau renvoie 0 et n'écrit rien (compter `stock_movements`) ; (e) `save_sales_day(hier, [{p,5}])` → stock 15, ligne `sales_day_items` avec `unit_price` = prix du moment, un mouvement `sale` de −5 ; **le refaire à l'identique** ne change ni le stock ni le nombre de mouvements ; (f) après `update products set sell_price = …`, resauvegarder la même journée garde l'ancien prix figé ; passer la quantité à 7 écrit **un** mouvement de −2 et la ligne prend le nouveau prix ; passer à 0 retire la ligne et restitue le stock ; (g) journée sans ligne : `sales_days` contient la date ; (h) jour futur refusé (« Cette date est dans le futur. ») ; quantité −1 refusée ; **atomicité** : un `p_items` dont le 2ᵉ produit n'existe pas échoue et laisse la journée et le stock inchangés ; (i) stock négatif accepté (ventes > stock) ; (j) `update`, `delete`, `truncate` sur `stock_movements` refusés ; insertion directe par l'administrateur refusée (42501) ; (k) un produit qui a des mouvements ne se supprime pas (23503).
- [ ] **Étape 3 : vérifier l'échec** — `npm run db:start` (Docker), `npm run db:reset && npm run db:test` : `07_stock` échoue (objets absents).
- [ ] **Étape 4 : écrire la migration** (tables, index, RLS, vue, déclencheur, fonctions) : RLS activée partout, politique `for all to authenticated using (public.is_admin()) with check (public.is_admin())` sur `products`, `sales_days`, `sales_day_items` ; sur `stock_movements`, politique **`for select` seulement** ; `revoke all … from anon` sur chaque table et sur la vue.
- [ ] **Étape 5 : vérifier** — `npm run db:reset && npm run db:test` : tout vert (les tests 01 et 06 aussi).
- [ ] **Étape 6 : commit** `feat(db): produits, mouvements de stock et comptes du jour`.

---

### Tâche 2 : base de données — matériel du lieu

**Fichiers :** Créer `supabase/migrations/20261231000002_equipment.sql`, `supabase/tests/08_equipment.test.sql`.

**Interfaces — produit :**
- `equipment_locations(id bigint identity pk, name text not null, position integer not null default 0, active boolean not null default true)` ; `name` 1 à 60 caractères, unique ignorant la casse. La migration insère « Rez-de-chaussée » (position 0), « 1er étage » (1), « 2e étage » (2).
- `equipment_items(id bigint identity pk, name text not null, category text not null default 'Autres', replacement_value integer check (>= 0), active boolean not null default true, created_at timestamptz default now())` ; `name` 1 à 80 caractères, unique ignorant la casse.
- `equipment_movements(id bigint identity pk, item_id bigint not null references equipment_items, location_id bigint not null references equipment_locations, kind text check in ('add','breakage','loss','move','count'), quantity integer not null check (<> 0), day date not null, note text, transfer_id uuid, created_at timestamptz default now())` ; ajout seul (comme `stock_movements`).
- Vue `equipment_stock` (`security_invoker = true`) : `item_id`, `location_id`, `quantity int` (somme), **uniquement les lignes dont la somme est ≠ 0**.
- Fonctions (mêmes règles de sécurité que la tâche 1) :
  - `create_equipment_item(p_name text, p_category text, p_replacement_value integer, p_quantities jsonb) returns bigint` — `p_quantities` = `[{"location_id": 1, "quantity": 80}, …]` ; crée l'article et un mouvement `add` « Stock initial » par quantité > 0 ; **atomique**.
  - `add_equipment(p_item_id bigint, p_location_id bigint, p_quantity integer, p_day date, p_note text default null) returns void`
  - `remove_equipment(p_item_id bigint, p_location_id bigint, p_quantity integer, p_kind text, p_day date, p_note text default null) returns void` — `p_kind` ∈ `breakage`, `loss` sinon « Type de retrait invalide. »
  - `move_equipment(p_item_id bigint, p_from bigint, p_to bigint, p_quantity integer, p_day date, p_note text default null) returns void` — deux lignes `move` de même `transfer_id` (`gen_random_uuid()`).
  - `count_equipment(p_item_id bigint, p_location_id bigint, p_counted integer, p_day date, p_note text default null) returns integer` — renvoie l'écart.
- Règles : verrou `for update` sur l'article ; quantité entière > 0 sinon « Quantité invalide. » (inventaire : ≥ 0) ; **retrait ou déplacement supérieur au disponible refusé** : « Il n'y a que N à cet endroit. » (N = disponible) ; origine = arrivée refusée (« Choisissez deux emplacements différents. ») ; emplacement ou article désactivé refusé pour `add`/`move` d'arrivée (« Cet emplacement n'est plus utilisé. ») ; jour futur refusé (« Cette date est dans le futur. »).

- [ ] **Étape 1 : écrire `08_equipment.test.sql` qui échoue.** Assertions : (a) trois emplacements par défaut, dans l'ordre RDC, 1er, 2e ; (b) accès refusés à `anon` et à un client (tables, vue, fonctions) ; (c) `create_equipment_item('Chaise blanche','Mobilier',15000, '[{"location_id":<RDC>,"quantity":80},{"location_id":<1er>,"quantity":30}]')` → `equipment_stock` : 80 et 30, total 110 ; une quantité de 0 ne crée aucun mouvement ; nom en double (casse différente) refusé ; (d) `add_equipment` +10 au 2ᵉ étage ; (e) `remove_equipment(…, 6, 'breakage')` baisse de 6, `'loss'` accepté, `'autre'` refusé, 200 refusé avec « Il n'y a que 80 à cet endroit. » et rien n'est écrit ; (f) `move_equipment` de 20 du RDC au 1er : deux lignes de même `transfer_id`, total inchangé, stocks 60 et 50 ; refus si supérieur au disponible ; refus si origine = arrivée ; **atomicité** : déplacement vers un emplacement inexistant échoue sans rien écrire ; (g) `count_equipment(…, 58)` avec 60 théoriques renvoie −2 et le stock vaut 58 ; `count_equipment(…, 0)` accepté ; quantité −1 refusée ; (h) journal en ajout seul (update/delete/truncate refusés, insertion directe refusée) ; (i) désactiver un emplacement ne supprime pas ses mouvements ; une ligne de vue à zéro disparaît.
- [ ] **Étape 2 : vérifier l'échec** (`npm run db:reset && npm run db:test`).
- [ ] **Étape 3 : écrire la migration** (mêmes principes que la tâche 1 ; politique `for select` seule sur `equipment_movements`).
- [ ] **Étape 4 : vérifier** — `npm run db:reset && npm run db:test` : tout vert.
- [ ] **Étape 5 : commit** `feat(db): matériel du lieu par emplacement`.

---

### Tâche 3 : bibliothèques pures (dates, quantités, statistiques)

**Fichiers :** Créer `src/admin/stock/dates.js`, `quantity.js`, `stock-stats.js`, `src/admin/equipment/equipment-stats.js` et leurs `*.test.js`.

**Interfaces — produit :**
- `todayInAntananarivo(now?: Date): string` (`'YYYY-MM-DD'`, UTC+3) ; `addDays(iso: string, n: number): string` ; `isFutureDay(iso: string, now?: Date): boolean`.
- `parseQuantity(raw: string, options?: { min?: number }): { value: number } | { error: string }` — `min` par défaut 0 ; espaces autour ignorés ; chiffres seuls ; messages : vide → « Saisissez une quantité. » ; décimal ou texte → « Saisissez un nombre entier. » ; en dessous de `min` → « La quantité doit être au moins N. ».
- `daysOfStockLeft({ stock, soldLast30, enteredDays30 }): number | null` — `null` si `enteredDays30 === 0` ou `soldLast30 === 0` ; `0` si `stock <= 0` ; sinon `Math.floor(stock / (soldLast30 / enteredDays30))`.
- `needsRestock({ stock, threshold, daysLeft }): boolean` — `stock <= threshold` ou (`daysLeft !== null` et `daysLeft < 7`).
- `missingDays({ enteredDays, today, windowDays = 30 }): string[]` — jours **sans saisie** entre `max(today − windowDays, premier jour jamais saisi)` et **hier** inclus (aujourd'hui n'est pas encore « manquant »), dans l'ordre ; `[]` si aucune journée n'a jamais été saisie.
- `bestSellers(rows: { productId, quantity }[], limit = 5): { productId, quantity }[]` — somme par produit, tri décroissant, égalité départagée par `productId` croissant.
- `itemTotals(itemId, stockRows: { item_id, location_id, quantity }[]): { total: number, byLocation: Record<string, number> }`.
- `summarize({ items, stockRows, movements, today }): { itemCount, totalValue, lossValue30 }` — `itemCount` = articles actifs ; `totalValue` = Σ quantité × `replacement_value` (0 si absente) ; `lossValue30` = Σ |quantité| × valeur des mouvements `breakage`/`loss` des 30 derniers jours (`today − 30` inclus).
- `filterByLocation(items, stockRows, locationId: number | null)` — tous les articles actifs si `null`, sinon ceux ayant une quantité > 0 à cet emplacement ; `groupByCategory(items): { category: string, items: object[] }[]` trié par nom de catégorie puis nom d'article (comparaison française insensible aux accents).

- [ ] **Étape 1 : écrire les tests qui échouent.** `dates.test.js` : `2026-12-31T21:30:00Z` → `'2027-01-01'` ; `2026-12-31T20:59:00Z` → `'2026-12-31'` ; `addDays('2026-12-31', 1)` = `'2027-01-01'`, `addDays('2024-03-01', -1)` = `'2024-02-29'` ; `isFutureDay` vrai pour demain, faux pour aujourd'hui et hier. `quantity.test.js` : `'7'`, `' 007 '` → 7 ; `''`, `'   '`, `'2,5'`, `'2.5'`, `'-3'`, `'abc'`, `'1e3'` → erreur (messages exacts ci-dessus) ; `parseQuantity('0', { min: 1 })` → « La quantité doit être au moins 1. ». `stock-stats.test.js` : sans historique `null` ; ventes nulles `null` ; stock 0 → 0 ; stock 30, 60 vendus sur 20 jours saisis → 10 ; historique court (3 jours) calculé par jour **saisi** ; `needsRestock` : stock = seuil → vrai, stock = seuil + 1 avec 6 jours restants → vrai, avec 7 jours → faux, `daysLeft null` et stock au-dessus du seuil → faux ; `missingDays` : trous au milieu, jours avant la première saisie non comptés, aujourd'hui non compté, aucune saisie → `[]` ; `bestSellers` somme, tri, limite, égalité. `equipment-stats.test.js` : totaux par article sur trois emplacements, article sans ligne → total 0, `summarize` (valeur absente = 0, casse hors fenêtre exclue, perte dans la fenêtre comptée, mouvement `move` ignoré), `filterByLocation`, `groupByCategory` (accents : « Électrique » avant « Mobilier »).
- [ ] **Étape 2 : vérifier l'échec** (`npx vitest run src/admin/stock src/admin/equipment`).
- [ ] **Étape 3 : implémenter** les modules (purs, sans dépendance au navigateur ni à Supabase).
- [ ] **Étape 4 : vérifier** — `npm test`, `npm run lint` verts.
- [ ] **Étape 5 : commit** `feat(admin): dates, quantités et statistiques du stock et du matériel`.

---

### Tâche 4 : couche d'accès aux données

**Fichiers :** Créer `src/admin/db-error.js`, `src/admin/stock/api.js`, `src/admin/equipment/api.js` et leurs tests.

**Interfaces :**
- Consomme : `getSupabase()` de `src/lib/supabase.js`.
- Produit : `dbErrorMessage(error): string` — `error.code === 'P0001'` → `error.message` tel quel (messages français des fonctions SQL) ; erreur réseau (`TypeError` « Failed to fetch », `name === 'AuthRetryableFetchError'`, message « Load failed » / « NetworkError ») → « Connexion impossible. Vérifiez votre connexion internet puis réessayez. » ; `42501` ou `PGRST301` ou statut 401/403 → « Votre session a expiré ou n'est plus autorisée. Reconnectez-vous. » ; `23505` → « Ce nom existe déjà. » ; tout le reste → « Une erreur est survenue. Réessayez dans un instant. ».
- Produit : `createStockApi(supabase)` renvoie, toutes **asynchrones** et qui **lèvent `Error(dbErrorMessage(e))`** : `listProducts()`, `saveProduct({ id?, name, category, unit, sellPrice, lowStockThreshold })`, `setProductActive(id, active)`, `getSalesDay(day) → { exists, note, quantities: Record<productId, number> }`, `saveSalesDay(day, quantities: Record<productId, number>, note?)` (appelle `rpc('save_sales_day', { p_day, p_items, p_note })` avec **tous** les produits de `quantities`), `loadStockOverview(today) → { products: (product & { stock })[], salesItems: { day, productId, quantity }[], enteredDays: string[] }` (stock via la vue `product_stock`, ventes et jours saisis des 30 derniers jours), `receiveStock(productId, quantity, day, note)`, `recordLoss(…)`, `recordCount(productId, counted, note) → écart`. `getStockApi()` = `createStockApi(getSupabase())`.
- Produit : `createEquipmentApi(supabase)` : `listLocations()`, `saveLocation({ id?, name })`, `setLocationActive(id, active)`, `listItems()`, `loadEquipmentStock() → rows`, `loadRecentMovements(sinceDay) → rows` (pour la casse et les pertes), `listItemMovements(itemId, limit = 20)`, `createItem({ name, category, replacementValue, quantities })` (rpc `create_equipment_item`, `replacementValue` vide → `null`), `saveItem({ id, name, category, replacementValue })`, `setItemActive(id, active)`, `addEquipment`, `removeEquipment(itemId, locationId, quantity, kind, day, note)`, `moveEquipment`, `countEquipment`. `getEquipmentApi()`.

- [ ] **Étape 1 : écrire les tests qui échouent** avec un faux client (`{ rpc: vi.fn(), from: vi.fn() }` à chaînes simulées) : `dbErrorMessage` pour chaque cas ci-dessus (un message technique brut comme `duplicate key value violates…` n'apparaît jamais) ; `saveSalesDay` envoie `p_items` avec les ids en nombres et **toutes** les quantités, y compris 0 ; une erreur `P0001` « Quantité invalide. » est relayée telle quelle ; une erreur réseau devient le message de connexion ; `createItem` envoie `p_replacement_value: null` pour une valeur vide ; `getSalesDay` d'une date inconnue renvoie `{ exists: false, quantities: {} }`.
- [ ] **Étape 2 : vérifier l'échec**, **Étape 3 : implémenter**, **Étape 4 : vérifier** (`npm test`, `npm run lint`).
- [ ] **Étape 5 : commit** `feat(admin): accès aux données du stock et du matériel avec erreurs en français`.

---

### Tâche 5 : coque d'administration, navigation et composants communs

**Fichiers :** Modifier `src/admin/AdminLayout.jsx` (`SECTIONS`), `src/routes.jsx`, `src/admin/routes.test.js` ; créer `src/admin/components/QuantityStepper.jsx`, `ActionButton.jsx`, `Notice.jsx` (+ `*.test.jsx`) et des pages vides `Produits.jsx`, `ComptesDuJour.jsx`, `Stocks.jsx`, `Materiel.jsx`, `MaterielFiche.jsx`, `Emplacements.jsx` (chacune exporte `Component` et affiche son titre).

**Interfaces — produit :**
- Navigation `SECTIONS` : Accueil (`/admin`), Comptes du jour (`/admin/comptes-du-jour`), Stocks (`/admin/stocks`), Produits (`/admin/produits`), Matériel (`/admin/materiel`) ; routes enfants de `admin` : `comptes-du-jour`, `stocks`, `produits`, `materiel`, `materiel/emplacements`, `materiel/:itemId` (ordre important : `emplacements` avant `:itemId`).
- `<QuantityStepper value: string onChange(string) label: string disabled? />` : champ `inputMode="numeric"` avec boutons « − » et « + » (étiquettes accessibles « Moins un <label> » / « Plus un <label> ») ; « − » ne descend pas sous 0 ; une valeur invalide reste telle quelle (la validation est celle de `parseQuantity`).
- `<ActionButton onAction: () => Promise<void> pendingLabel?: string>` : bouton qui **ignore un 2ᵉ clic** tant que l'action est en cours et reste `disabled` ; `onAction` qui lève → l'erreur est transmise à `onError(message)` (prop) ; jamais d'exception non gérée.
- `<Notice kind="error" | "success">` : `role="alert"` pour l'erreur, `role="status"` pour le succès.

- [ ] **Étape 1 : écrire les tests qui échouent** : `routes.test.js` attend les enfants `[undefined, 'connexion', 'comptes-du-jour', 'stocks', 'produits', 'materiel', 'materiel/emplacements', 'materiel/:itemId']` ; `QuantityStepper` : « + » passe de `'4'` à `'5'`, « − » s'arrête à `'0'`, saisie libre conservée ; `ActionButton` : double clic = un seul appel, bouton désactivé pendant l'appel, erreur transmise à `onError` ; `Notice` : rôles.
- [ ] **Étape 2 : vérifier l'échec**, **Étape 3 : implémenter**, **Étape 4 : vérifier** — `npm test`, `npm run lint`, `npm run build && npm run check:bundle`.
- [ ] **Étape 5 : commit** `feat(admin): navigation et composants communs du stock et du matériel`.

---

### Tâche 6 : écrans Produits et Comptes du jour

**Fichiers :** Remplacer `src/admin/pages/Produits.jsx`, `ComptesDuJour.jsx` ; créer `Produits.test.jsx`, `ComptesDuJour.test.jsx`.

**Interfaces :** Consomme `getStockApi()` (tâche 4), `parseQuantity`, `todayInAntananarivo`, `isFutureDay`, `formatAr`, `formatDateFr`, composants de la tâche 5. Les tests remplacent l'accès aux données par `vi.mock('../stock/api.js')` (`getStockApi` renvoie un faux objet).

**Comportement :**
- **Produits** : liste (nom, catégorie, unité, prix `formatAr`, seuil, pastille « Désactivé ») ; formulaire Ajouter / Modifier (nom, catégorie en texte libre avec suggestions des catégories existantes, unité, prix de vente, seuil — défaut 6) ; validation avant envoi : nom obligatoire, prix et seuil entiers ≥ 0 (`parseQuantity`) ; bouton Désactiver / Réactiver ; aucune suppression. Erreur du serveur dans `Notice`.
- **Comptes du jour** : sélecteur de date (`<input type="date">`, `max` = aujourd'hui d'Antananarivo, défaut aujourd'hui) ; au changement de date, charge `getSalesDay(day)` et **préremplit** ; si la journée existe déjà, bandeau « Journée déjà saisie : vous la modifiez. » ; une ligne par produit **actif** avec `QuantityStepper` (« quantité vendue ») et sous-total ; total de la journée ; produit dont le stock deviendrait négatif marqué « Stock à vérifier » **avant** l'enregistrement (stock actuel − (quantité saisie − quantité déjà enregistrée) < 0, calculé avec `loadStockOverview`) ; bouton **Enregistrer la journée** (`ActionButton`) qui valide toutes les quantités (`parseQuantity`, une erreur par ligne, rien n'est envoyé si une ligne est invalide) puis appelle `saveSalesDay` et affiche « Journée du 12 janvier 2027 enregistrée. » (`formatDateFr`). Un produit désactivé qui avait des ventes ce jour-là reste affiché en lecture seule avec sa quantité.

- [ ] **Étape 1 : écrire les tests qui échouent.** `Produits.test.jsx` : nom vide → message sans appel ; prix « 2,5 » → « Saisissez un nombre entier. » sans appel ; ajout valide → `saveProduct` appelé une fois avec `sellPrice: 2500` ; double clic → un appel ; désactiver → `setProductActive(id, false)`. `ComptesDuJour.test.jsx` : le champ date a `max` = aujourd'hui d'Antananarivo (horloge simulée à `2026-12-31T21:30:00Z` → `max="2027-01-01"`) ; journée existante → quantités préremplies et bandeau ; une quantité « abc » bloque l'envoi et nomme le produit ; « Enregistrer la journée » envoie toutes les quantités en nombres et un seul appel malgré un double clic ; produit à stock insuffisant marqué « Stock à vérifier » ; erreur serveur affichée en `role="alert"` ; produit désactivé absent d'une journée vide.
- [ ] **Étape 2 : vérifier l'échec**, **Étape 3 : implémenter**, **Étape 4 : vérifier** (`npm test`, `npm run lint`, `npm run build`).
- [ ] **Étape 5 : commit** `feat(admin): écrans Produits et Comptes du jour`.

---

### Tâche 7 : écran Stocks (aide à la décision)

**Fichiers :** Remplacer `src/admin/pages/Stocks.jsx` ; créer `Stocks.test.jsx`.

**Comportement (spec « Écrans ») :** données de `loadStockOverview(todayInAntananarivo())` ; par produit actif : stock actuel, seuil, ventes 7 et 30 derniers jours, **jours de stock restants** (« — » sans historique), pastille **À racheter** (`needsRestock`) ; cartes sur téléphone, tableau à partir de 640 px ; **meilleures ventes** (`bestSellers` sur 30 jours, 5 premières) ; bandeau « Dernière saisie le … · N jours sans saisie » (`missingDays`) quand N > 0, « Aucune journée saisie pour l'instant. » sans historique ; stock négatif → « Stock à vérifier ». Actions par produit : **Réception** (quantité > 0, date, note), **Perte ou casse** (quantité > 0, date, note), **Inventaire** (quantité constatée ≥ 0 ; **avant validation**, affiche « Il manquait 3 bouteilles. » ou « Il y avait 2 bouteilles de plus. » d'après le stock théorique) — chaque action en formulaire dans une boîte `role="dialog"`, `ActionButton`, rafraîchit la liste après succès.

- [ ] **Étape 1 : écrire les tests qui échouent** (API simulée) : produit sans historique → « — » et pas d'erreur ; stock ≤ seuil → « À racheter » ; 5 jours restants → « À racheter » ; 20 jours → pas de pastille ; bandeau avec 2 jours sans saisie ; Réception de « 0 » refusée sans appel, de « 24 » appelle `receiveStock(id, 24, jour, note)` une fois puis recharge ; Inventaire : saisie 18 pour un théorique de 21 affiche « Il manquait 3 bouteilles. » (unité du produit) avant que `recordCount` ne soit appelé au clic de validation ; meilleures ventes triées.
- [ ] **Étape 2 : vérifier l'échec**, **Étape 3 : implémenter**, **Étape 4 : vérifier** (`npm test`, `npm run lint`, `npm run build`).
- [ ] **Étape 5 : commit** `feat(admin): écran Stocks avec alertes, jours restants et meilleures ventes`.

---

### Tâche 8 : écrans du matériel (liste par étage, fiche, emplacements)

**Fichiers :** Remplacer `src/admin/pages/Materiel.jsx`, `MaterielFiche.jsx`, `Emplacements.jsx` ; créer leurs `*.test.jsx`.

**Comportement (spec « Écrans du matériel ») :**
- **Matériel** : bandeau de synthèse (`summarize` : articles, valeur de remplacement totale `formatAr`, casse et pertes des 30 jours en `formatAr`) ; sélecteur d'étage (« Tout » + emplacements actifs, `filterByLocation`) ; recherche par nom (insensible à la casse et aux accents) ; articles groupés par catégorie avec le total et les quantités par emplacement (« Chaise blanche — 120 : Rez-de-chaussée 80 · 1er étage 30 · 2e étage 10 ») ; avec un étage choisi, afficher la quantité **à cet étage** ; bouton **Ajouter un article** → formulaire : nom, catégorie (suggestions), valeur de remplacement (facultative, entier ≥ 0), une quantité de départ par emplacement actif (`QuantityStepper`, défaut 0) → `createItem` ; lien « Gérer les emplacements ».
- **Fiche** (`/admin/materiel/:itemId`) : nom, catégorie, valeur (« valeur non renseignée » si absente), total, quantités par emplacement ; actions **Ajouter** (emplacement, quantité, date, note), **Déplacer** (de, vers, quantité ; liste « de » = emplacements où la quantité > 0 ; quantité > disponible → message « Il n'y a que N à cet endroit. » **avant** l'envoi, sans appel), **Casse ou perte** (type, emplacement, quantité, note), **Inventaire** (emplacement, quantité constatée ; affiche l'écart avant validation) ; modification du nom, de la catégorie et de la valeur ; Désactiver / Réactiver ; historique des 20 derniers mouvements (date, type en français : Ajout, Casse, Perte, Déplacement, Inventaire ; emplacement ; quantité signée ; note). Article inconnu → « Cet article n'existe pas. » avec lien de retour.
- **Emplacements** : liste, ajouter, renommer, désactiver (refus affiché si l'emplacement contient encore du matériel : la liste calcule la quantité présente via `loadEquipmentStock`) ; réactiver.

- [ ] **Étape 1 : écrire les tests qui échouent** (API simulée) : synthèse (valeur 110 × 15 000 = 1 650 000 Ar) ; filtre « 1er étage » n'affiche que les articles présents à cet étage avec la quantité de cet étage ; recherche « chaise » insensible aux accents (« Chaïse »…) ; ajout d'article avec « 80 » au RDC appelle `createItem` une fois avec `quantities` contenant uniquement les emplacements à quantité > 0 ; valeur « 1,5 » refusée ; fiche : déplacement de 20 appelle `moveEquipment` une fois (double clic) et recharge ; déplacement de 200 avec 80 disponibles → message sans appel ; « de » = « vers » refusé ; inventaire affiche « Il manquait 2 chaises. » avant validation ; historique en français ; emplacement avec stock : désactivation refusée avec message, sans appel.
- [ ] **Étape 2 : vérifier l'échec**, **Étape 3 : implémenter**, **Étape 4 : vérifier** (`npm test`, `npm run lint`, `npm run build && npm run check:bundle`).
- [ ] **Étape 5 : commit** `feat(admin): écrans du matériel par étage`.

---

### Tâche 9 : bout en bout, documentation, vérification finale

**Fichiers :** Créer `e2e/stocks.spec.js`, `e2e/materiel.spec.js` ; modifier `e2e/helpers.js` (ajouter `loginAsAdmin(page)`), `README.md`.

**Interfaces :** `loginAsAdmin(page: Page): Promise<void>` — ouvre `/admin/connexion`, saisit l'administrateur de `testAccounts()` (libellés « Adresse e-mail », « Mot de passe » exact, bouton « Se connecter »), attend la navigation « Sections ».

- [ ] **Étape 1 : écrire les tests de bout en bout.** `stocks.spec.js` : (1) créer une boisson « Bière test » à 5 000 Ar via l'écran Produits ; (2) **Réception** de 24 sur l'écran Stocks → stock 24 ; (3) saisir **hier** (date d'Antananarivo) 5 bouteilles dans Comptes du jour → l'écran Stocks affiche 19 ; (4) corriger à 7 → 17 ; (5) un compte client sur `/admin/comptes-du-jour` est refusé (réutiliser le scénario de `acces-refuse.spec.js`) ; (6) la saisie d'une journée **future** est impossible (le champ date bloque et l'API refuse : appel direct avec le jeton de l'administrateur → erreur). `materiel.spec.js` : créer « Chaise test » avec 80 au rez-de-chaussée et 30 au 1er étage, valeur 15 000 → total 110, valeur 1 650 000 Ar ; déplacer 20 du rez-de-chaussée au 1er étage → 60 et 50, total 110 ; déclarer 6 casses → total 104 ; tenter de déplacer 500 → message « Il n'y a que 60 à cet endroit. » ; filtre « 1er étage » ; l'inventaire corrige un écart ; accès refusé à un client.
- [ ] **Étape 2 : exécuter `npm run db:start` puis `npm run e2e`** (si `.env.local` pointe vers la base en ligne, la garde du test refuse : lancer avec `SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY= npm run e2e`, sans modifier `.env.local`) ; corriger jusqu'au vert.
- [ ] **Étape 3 : README.** Ajouter la section « Stocks et matériel (administration) » : écrans, règles (stock déduit des mouvements, journal en ajout seul, matériel jamais négatif), fuseau d'Antananarivo, et dans « Réglages Supabase en ligne » : les deux migrations `20261231…` s'appliquent avec `npx supabase db push` **après** celles de la phase 1.
- [ ] **Étape 4 : vérification finale** — `npm test`, `npm run lint`, `npm run db:test`, `npm run build && npm run check:bundle`, `npm run e2e` : tout vert ; vitrine inchangée (seul `/admin` change).
- [ ] **Étape 5 : commit** `test(e2e): stocks et matériel ; docs: README`.

---

## Mise en ligne (à faire par le propriétaire, avec l'aide de l'assistant ; **hors exécution automatique**)

1. Les migrations de la phase 1 (`20261223…`) puis de cette phase (`20261231…`) s'appliquent dans l'ordre avec `npx supabase db push` ; la phase 1 est **destructive** pour les tables de contenu : suivre sa section « Mise en ligne » d'abord. Les migrations de cette phase ne suppriment rien.
2. Aucune variable d'environnement nouvelle. Aucun réglage Supabase en ligne à modifier.
3. Fusion de `feat/stocks-materiel` dans `main` seulement sur demande du propriétaire.
4. Première utilisation : créer les boissons (écran Produits), saisir le stock de départ avec **Inventaire** (ou **Réception**), créer les articles de matériel avec leurs quantités par étage.

## Auto-relecture du plan

- **Couverture de la spec** : produits, mouvements, journées et prix figés (tâche 1) ; écart seul, idempotence, stock négatif accepté (tâche 1) ; matériel par emplacement, déplacements atomiques, jamais négatif (tâche 2) ; jours restants par jour saisi, « À racheter », jours sans saisie, meilleures ventes (tâches 3 et 7) ; Comptes du jour, Produits (tâche 6) ; écrans Matériel, fiche, emplacements, synthèse de valeur (tâche 8) ; accès administrateur seul (tâches 1, 2, 9). **Hors phase** (spec) : recettes, `other_income`, `collect_balance`, `revenue_entries`, dépenses.
- **Écarts assumés** : la seule tâche DB « recettes » est reportée à la phase 5 ; la création d'un article est une fonction SQL (`create_equipment_item`) plutôt que plusieurs appels, pour l'atomicité (la spec ne l'exige pas mais le demande implicitement : « stock initial »).
- **Cohérence des noms** : `todayInAntananarivo`, `parseQuantity`, `daysOfStockLeft`, `needsRestock`, `missingDays`, `bestSellers`, `itemTotals`, `summarize`, `filterByLocation`, `groupByCategory`, `dbErrorMessage`, `createStockApi`/`getStockApi`, `createEquipmentApi`/`getEquipmentApi`, `loginAsAdmin` sont définis une fois (tâches 3, 4, 9) et réutilisés avec les mêmes signatures ; fonctions SQL : mêmes noms et paramètres (`p_…`) dans les tâches 1, 2 et 4.
