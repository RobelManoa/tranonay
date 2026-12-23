# Phase 1 — comptes clients et contenu dans le code — plan d'implémentation

> **Pour les agents d'exécution :** SOUS-COMPÉTENCE REQUISE : utiliser superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans pour exécuter ce plan tâche par tâche. Les étapes utilisent la syntaxe à cases (`- [ ]`).

**Objectif :** Le contenu de la vitrine vit dans le code (plus de publication), l'éditeur de contenu du tableau de bord disparaît, et les clients peuvent créer un compte (e-mail + mot de passe avec code à 6 chiffres, ou Google) sur une page `/connexion` non encore reliée à la vitrine.

**Architecture :** `src/data/site.js` lit directement `content.seed.json` ; le pipeline Supabase du contenu (brouillon, publication, instantanés, fonction Netlify, script de build) est supprimé, y compris côté base (migration écrite et testée en local, **non appliquée en ligne par ce plan**). Une nouvelle bibliothèque `src/account/` enveloppe `supabase.auth` (inscription par code, connexion, Google, mot de passe oublié) ; la page `/connexion` est une route paresseuse pour que `supabase-js` reste hors des bundles de la vitrine. Une table `profiles` (RLS) prépare la phase 2.

**Pile :** React 19, Vite 7 + `vite-react-ssg`, react-router 6, Tailwind 3, Vitest, Playwright, Supabase (Postgres, Auth, pgTAP), Netlify.

**Spec :** `docs/superpowers/specs/2026-12-21-application-reservation-design.md` (sections « Comptes clients », « Pages et navigation », « Administration (refonte) », « Phasage », phase 1). Contexte : `2026-12-23-stocks-ventes-recettes-design.md` (hors de cette phase).

## Contraintes globales

- Interface, messages d'erreur et textes **en français** ; jamais de message technique brut, d'adresse e-mail ni de clé dans un message.
- Branche de travail : **`feat/application-reservation`**, créée depuis `feat/dashboard-contenu`. Chaque commit se termine par la ligne `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Aucun push, aucune fusion, aucune application de migration sur la base en ligne.
- La clé `service_role` n'est jamais dans une variable `VITE_…`, un fichier suivi par git ni un message. Seules `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (publiques) arrivent dans le navigateur.
- `supabase-js` ne doit **pas** entrer dans les fichiers JavaScript chargés par la page d'accueil (vérifié par `npm run check:bundle`, tâche 7).
- `/connexion` est `noindex` et absente du sitemap (les entrées du sitemap viennent de `pages` dans `content.seed.json` : ne pas l'y ajouter).
- Mot de passe : **10 caractères minimum** (`MIN_PASSWORD_LENGTH` de `src/admin/password.js`), aussi dans `supabase/config.toml` (`minimum_password_length = 10`).
- Code à usage unique : **6 chiffres** (`otp_length = 6` déjà en place).
- Le rendu de la vitrine doit rester **identique octet pour octet** (HTML pré-rendu) après les tâches 1 et 2 ; seule la page Confidentialité change (tâche 7).
- Fuseau et formats : sans objet dans cette phase (aucune date métier).

## Revue ciblée (cas que la spec sous-entend sans les tester)

1. **Redirection ouverte** : `/connexion?retour=https://autre-site.example` ou `?retour=//autre-site.example` doit mener à `/`, jamais hors du site (test dans la tâche 4).
2. **Adresse déjà inscrite** : Supabase ne renvoie pas d'erreur à `signUp` pour une adresse déjà confirmée ; l'écran passe à l'étape du code sans révéler si le compte existe, et un mauvais code donne « Code incorrect ou expiré. » (tâches 4 et 5).
3. **Code erroné, expiré ou mal formé** : message français, aucun appel réseau si le code n'a pas 6 chiffres (tâche 4).
4. **Compte client sur `/admin`** : refusé, aucune donnée visible ni écriture possible (tâches 3 et 6).
5. **Double clic / coupure réseau** : un seul envoi à la fois (bouton désactivé pendant l'appel), message « Connexion impossible… » en cas de coupure, jamais de texte brut (tâche 5).

---

## Carte des fichiers

| Fichier | Rôle |
|---|---|
| `src/data/site.js` (modifié) | lit `content.seed.json` au lieu de l'instantané |
| `src/lib/supabase.js` (déplacé de `src/admin/supabase.js`) | client Supabase unique, réservé aux routes paresseuses |
| `src/lib/auth-errors.js` (déplacé de `src/admin/auth-errors.js`) | traduction des erreurs d'authentification, étendue aux clients |
| `src/account/return-path.js` | `safeReturnPath` |
| `src/account/validation.js` | `validateEmail`, `validateSignupPassword`, `validateCode` |
| `src/account/customer-auth.js` | `createCustomerAuth(supabase)` : toutes les actions d'authentification client |
| `src/account/Connexion.jsx` | page `/connexion` |
| `src/components/Seo.jsx` (modifié) | props facultatives `title`, `description` |
| `src/routes.jsx` (modifié) | route `connexion` ; retrait des routes d'édition |
| `src/admin/AdminLayout.jsx`, `src/admin/pages/Accueil.jsx` (modifiés) | coque réduite à l'accueil |
| `supabase/migrations/20261223000001_remove_content_editor.sql` | supprime les tables et fonctions de contenu |
| `supabase/migrations/20261223000002_profiles.sql` | table `profiles` + RLS |
| `supabase/tests/01_admins.test.sql`, `06_profiles.test.sql` | pgTAP |
| `supabase/templates/confirmation.html`, `recovery.html` | e-mails avec code |
| `scripts/check-public-bundle.mjs` | vérifie que `supabase-js` n'est pas dans les bundles publics |
| `e2e/inscription.spec.js`, `e2e/admin.spec.js` (nouveaux), `e2e/acces-refuse.spec.js` (réécrit) | bout en bout |

Supprimés : voir les tâches 1 et 2.

---

### Tâche 1 : branche et contenu dans le code

**Fichiers :**
- Modifier : `src/data/site.js`, `src/lib/images.js` (commentaire), `vite.config.js` (retrait de `contentVersion` et de `version.json`), `package.json` (scripts), `.gitignore`, `netlify.toml` (retrait du bloc d'en-têtes `/version.json`)
- Supprimer : `scripts/fetch-content.mjs`, `scripts/fetch-content.test.js`, `scripts/lib/content-loader.mjs`, `scripts/lib/content-loader.test.js`, `scripts/lib/sync-photos.mjs`, `scripts/lib/sync-photos.test.js`, `scripts/seed-db.mjs`, `scripts/lib/seed-db.mjs`, `scripts/lib/seed-db.test.js`, `scripts/lib/seed-rows.mjs`, `scripts/lib/seed-rows.test.js`
- Conserver : `scripts/lib/env-local.mjs` (utilisé par `e2e/helpers.js`), `src/data/content-schema.js` et son test (valide le seed)

**Interfaces :**
- Produit : `src/data/site.js` garde **exactement** les mêmes exports qu'avant (`business`, `prices`, `rooms`, `pages`, `photos`, `text`, `SITE_URL`, etc.), sauf `contentVersion` qui disparaît.

- [ ] **Étape 1 : créer la branche et enregistrer la documentation.** `git switch -c feat/application-reservation`, puis `git add docs/superpowers` et commit `docs: specs de l'application de réservation, des stocks et des recettes, plan de la phase 1`.
- [ ] **Étape 2 : empreinte de référence.** Avec le code actuel : `node scripts/fetch-content.mjs --seed && npm run build`, puis écrire dans `/tmp/phase1-avant.txt` la sortie de `cd dist && find . -type f \( -name '*.html' -o -name '*.xml' -o -name '*.txt' \) | sort | xargs sha256sum`. Ne pas inclure `version.json` ni les fichiers `assets/*`.
- [ ] **Étape 3 : écrire le test qui échoue** `src/data/site.test.js` : `import { business, prices, rooms, pages } from './site.js'` puis vérifier que `rooms.length` est 4, que `prices.reception.perDay` vaut 150000, que `pages.map((p) => p.path)` commence par `'/'`, et que `import('./site.js')` n'exporte plus `contentVersion` (`expect('contentVersion' in await import('./site.js')).toBe(false)`). Le lancer sans `pretest` : il doit échouer (export présent / fichier snapshot absent).
- [ ] **Étape 4 : implémenter.** `site.js` importe `./content.seed.json` à la place de `./content.snapshot.json` (mettre à jour les commentaires d'en-tête : « source unique : content.seed.json ») ; supprimer `contentVersion` ; dans `vite.config.js`, retirer son import et la ligne qui écrit `version.json`. Dans `package.json`, supprimer les scripts `predev`, `prebuild`, `pretest`, `seed:db`. Dans `.gitignore`, supprimer `src/data/content.snapshot.json` et `src/assets/cms/`. Supprimer les fichiers listés. Corriger le commentaire de `src/lib/images.js` (plus de dossier `cms`).
- [ ] **Étape 5 : vérifier.** `npm test` (tout vert, sans script préalable), `npm run lint`, `npm run build`, puis refaire l'empreinte de l'étape 2 dans `/tmp/phase1-apres.txt` : `diff /tmp/phase1-avant.txt /tmp/phase1-apres.txt` ne doit rien afficher.
- [ ] **Étape 6 : commit** `refactor: le contenu de la vitrine vient directement de content.seed.json`.

---

### Tâche 2 : retirer l'éditeur de contenu (interface, fonction Netlify, tests de bout en bout)

**Fichiers :**
- Supprimer dans `src/admin/` : `api.js`, `api.test.js`, `api-failures.test.js`, `api-pages.test.js`, `api-photos.test.js`, `api-publish.test.js`, `api-texts.test.js`, `build-status.js(+test)`, `diff.js(+test)`, `draft-vars.js(+test)`, `faqs-map.js(+test)`, `image.js(+test)`, `insert-at-cursor.js(+test)`, `list-keys.js`, `pages-map.js(+test)`, `photos-map.js(+test)`, `publish-problems.js(+test)`, `reorder.js(+test)`, `rooms-map.js(+test)`, `settings-map.js(+test)`, `unsaved.js(+test)`, `useDraftVars.js`, `useFieldInsert.js`, `useUnsavedWarning.js(+test)`, `validation.js(+test)`, tout `components/`, et dans `pages/` tout sauf `Accueil.jsx` (Chambres, Faq, Informations, Listes, Photos, Publier, Referencement, Tarifs, Textes)
- Supprimer : `netlify/functions/publish.mjs`, `netlify/tests/publish.test.js`, `e2e/publier.spec.js`
- Modifier : `src/routes.jsx`, `src/admin/AdminLayout.jsx`, `src/admin/pages/Accueil.jsx`, `netlify.toml` (retrait du bloc `[functions]` et de ses commentaires : la phase 2 le remettra), `e2e/global-setup.js` (retrait de `seed:db`), `e2e/helpers.js` (retrait de `detachSnapshots`)
- Conserver : `auth.jsx`, `auth-context.js`, `useAuth.js`, `Login.jsx`, `NewPassword.jsx`, `password.js(+test)`, `auth-errors.js(+test)`, `supabase.js` (déplacés à la tâche 4)

**Interfaces :**
- Consomme : `useAuth()` de `src/admin/useAuth.js` (`signOut`, `flash`, `clearFlash`, `session`, `isAdmin`).
- Produit : `/admin` n'a plus que `index` (accueil), `connexion`.

- [ ] **Étape 1 : écrire le test qui échoue** `src/admin/routes.test.js` : importer `routes` de `src/routes.jsx`, trouver la route `admin` et vérifier que ses enfants ont pour chemins exactement `[undefined (index), 'connexion']` (`children.map((c) => c.path)` égale `[undefined, 'connexion']`). Si l'import de `routes.jsx` échoue sous Vitest à cause des images, remplacer ce test par une vérification du source (`readFileSync('src/routes.jsx')` ne contient aucun des anciens chemins `tarifs`, `publier`, `photos`…).
- [ ] **Étape 2 : implémenter.** Supprimer les fichiers listés ; dans `routes.jsx`, ne garder que l'index et `connexion` sous `admin` ; dans `AdminLayout.jsx`, réduire `SECTIONS` à l'élément « Accueil » (garder le reste de la coque : navigation, déconnexion, refus des comptes non administrateurs, mot de passe oublié) ; remplacer `Accueil.jsx` par un composant `Component` qui affiche le titre « Tableau de bord » et le texte « Les réservations arriveront ici bientôt. Le contenu du site (textes, tarifs, photos) se modifie désormais dans le code. », sans appel réseau.
- [ ] **Étape 3 : vérifier.** Le test de l'étape 1 passe ; `npm test`, `npm run lint` et `npm run build` sont verts ; `grep -rn "admin/api\|publish_content\|draft_content" src e2e` ne renvoie rien ; l'empreinte de la vitrine est inchangée (même commande qu'à la tâche 1, comparée à `/tmp/phase1-avant.txt`).
- [ ] **Étape 4 : commit** `refactor(admin): retrait de l'édition de contenu et de la publication`.

---

### Tâche 3 : base de données — suppression du contenu et table des profils

**Fichiers :**
- Créer : `supabase/migrations/20261223000001_remove_content_editor.sql`, `supabase/migrations/20261223000002_profiles.sql`, `supabase/tests/01_admins.test.sql`, `supabase/tests/06_profiles.test.sql`
- Supprimer : `supabase/tests/01_rls.test.sql`, `02_publish.test.sql`, `03_reorder.test.sql`, `04_reorder_faqs.test.sql`, `05_pages_position.test.sql`
- Réécrire : `e2e/acces-refuse.spec.js`

**Interfaces :**
- Produit : table `public.profiles(user_id uuid primary key references auth.users on delete cascade, full_name text not null, phone text not null, created_at timestamptz, updated_at timestamptz)` ; `phone` = **10 chiffres sans espace** commençant par `03` suivi de `2` à `9` (contrainte `phone ~ '^03[2-9][0-9]{7}$'`) ; `full_name` de 2 à 100 caractères après `btrim`. `is_admin()` et la table `admins` restent.

- [ ] **Étape 1 : écrire les tests pgTAP qui échouent.**
  - `01_admins.test.sql` : `is_admin()` vrai pour l'administrateur et faux pour un client (rôles simulés avec `set local role authenticated` et `request.jwt.claims`, comme l'ancien `01_rls.test.sql`) ; un client ne lit aucune ligne de `admins` et ne peut pas y insérer ; `hasnt_table` pour `prices`, `rooms`, `settings`, `content_snapshots`, `texts` ; `hasnt_view('published_content')` ; `hasnt_function` pour `publish_content`, `draft_content`, `restore_snapshot`.
  - `06_profiles.test.sql` : un utilisateur insère et lit **son** profil ; il ne peut pas insérer un profil au nom d'un autre (`throws_ok` 42501) ; il ne lit pas le profil d'un autre (0 ligne) ; l'administrateur lit tous les profils mais n'en modifie aucun ; `anon` n'a aucun accès ; `phone = '0321234567'` accepté, `'034 21 410 31'`, `'0142141031'`, `'abc'` refusés (23514) ; `full_name = ' a '` refusé ; `updated_at` change à la mise à jour ; supprimer l'utilisateur supprime son profil.
- [ ] **Étape 2 : vérifier l'échec.** `npm run db:start` puis `npm run db:reset && npm run db:test` : les nouveaux tests échouent (migrations absentes). Si Docker n'est pas disponible, le dire explicitement dans le rapport et passer à l'étape 3 sans exécuter.
- [ ] **Étape 3 : implémenter.** `…0001` : `drop view if exists published_content` ; `drop function if exists` (sans liste d'arguments, les noms étant uniques) pour `publish_content`, `draft_content`, `restore_snapshot`, `reorder_list_items`, `reorder_faqs`, `photos_block_delete_if_in_room`, `content_snapshots_append_only` ; `drop table if exists … cascade` dans l'ordre `content_snapshots, texts, photo_slots, photos, pages_seo, faqs, list_items, rooms, prices, settings`. **Ne pas** toucher à `admins`, `is_admin()`, ni au bucket Storage `photos` ni à sa politique (un commentaire en tête de fichier dit que le bucket est à vider à la main depuis le tableau de bord Supabase). `…0002` : table `profiles` avec les contraintes ci-dessus, déclencheur de mise à jour de `updated_at`, RLS activée, politiques `profiles_own_select`, `profiles_own_insert` (`with check (user_id = auth.uid())`), `profiles_own_update` (using et with check `user_id = auth.uid()`), `profiles_admin_select` (`public.is_admin()`), `revoke all … from anon`. Supprimer les anciens tests 01 à 05.
- [ ] **Étape 4 : vérifier.** `npm run db:reset && npm run db:test` : tout vert.
- [ ] **Étape 5 : réécrire `e2e/acces-refuse.spec.js`.** Même scénario d'accès (compte client refusé sur `/admin/connexion` : message « Ce compte n'est pas autorisé. », pas de navigation « Sections »), mais les contrôles directs sur l'API deviennent : insertion dans `admins` refusée (401/403), lecture de `admins` renvoie `[]`, lecture de `profiles` d'un autre utilisateur renvoie `[]`. Lancer `npm run e2e -- acces-refuse` si Docker est disponible.
- [ ] **Étape 6 : commit** `feat(db): suppression du schéma de contenu, table des profils clients`.

---

### Tâche 4 : bibliothèque d'authentification client

**Fichiers :**
- Déplacer : `src/admin/supabase.js` → `src/lib/supabase.js` ; `src/admin/auth-errors.js` et `auth-errors.test.js` → `src/lib/` (mettre à jour les imports de `src/admin/auth.jsx` et du test)
- Créer : `src/account/return-path.js`, `src/account/validation.js`, `src/account/customer-auth.js` et leurs `*.test.js`
- Modifier : `src/lib/auth-errors.js` (nouveaux cas)

**Interfaces :**
- `safeReturnPath(raw: unknown): string` — renvoie `raw` seulement s'il commence par `/`, ne commence pas par `//`, ne contient ni `\`, ni `:`, ni caractère de contrôle ; sinon `'/'`.
- `validateEmail(value: string): string | null`, `validateSignupPassword(value: string): string | null` (utilise `MIN_PASSWORD_LENGTH`), `validateCode(value: string): string | null` (6 chiffres exactement) ; chacune renvoie un message français ou `null`.
- `createCustomerAuth(supabase)` renvoie des fonctions asynchrones qui **lèvent `Error` avec un message français** (via `authErrorMessage`) :
  - `signUp(email, password): Promise<{ needsCode: true }>` — valide, appelle `supabase.auth.signUp({ email, password })`, renvoie toujours `{ needsCode: true }` sans erreur si Supabase n'en renvoie pas (ne révèle pas l'existence du compte).
  - `verifySignupCode(email, code): Promise<void>` — `validateCode` d'abord (aucun appel réseau si invalide), puis `verifyOtp({ email, token: code, type: 'signup' })`.
  - `resendSignupCode(email): Promise<void>` — `supabase.auth.resend({ type: 'signup', email })`.
  - `signIn(email, password): Promise<void>` — `signInWithPassword`.
  - `signInWithGoogle(returnPath: string): Promise<void>` — `signInWithOAuth({ provider: 'google', options: { redirectTo: `${origin}/connexion?retour=${encodeURIComponent(safeReturnPath(returnPath))}` } })` ; `origin` est un paramètre facultatif de `createCustomerAuth(supabase, { origin })`, par défaut `window.location.origin`.
  - `requestPasswordReset(email): Promise<void>` — `resetPasswordForEmail(email)` ; réponse identique que le compte existe ou non.
  - `resetPasswordWithCode(email, code, newPassword): Promise<void>` — `validateCode`, `validateSignupPassword`, `verifyOtp({ type: 'recovery' })` puis `updateUser({ password })`.
  - `signOut(): Promise<void>`.
- Nouveaux cas de `authErrorMessage` : `otp_expired` / `verify` invalide → « Code incorrect ou expiré. » ; `user_already_exists` → « Un compte existe déjà avec cette adresse. Connectez-vous. » ; `email_not_confirmed` → « Confirmez d'abord votre adresse avec le code reçu par e-mail. » ; `signup_disabled` → « Les inscriptions sont momentanément fermées. » ; `email_address_invalid` → « Cette adresse e-mail n'est pas valide. ». Les cas existants ne changent pas.

- [ ] **Étape 1 : écrire les tests qui échouent** (fichiers `*.test.js` voisins, avec de faux clients `{ auth: { signUp: vi.fn(), … } }`) :
  - `return-path.test.js` : `'/reserver'`, `'/mes-reservations?x=1'` acceptés ; `'https://evil.example'`, `'//evil.example'`, `'/\\evil'`, `'javascript:alert(1)'`, `'/a:b'`, `undefined`, `''`, `'reserver'` → `'/'`.
  - `validation.test.js` : e-mails vides ou sans `@` refusés ; mot de passe de 9 caractères refusé, de 10 accepté ; code `'12345'`, `'1234567'`, `'12a456'`, `' 123456'` refusés, `'123456'` accepté.
  - `customer-auth.test.js` : `signUp` appelle `supabase.auth.signUp` avec l'e-mail nettoyé (`trim`, minuscules) et renvoie `{ needsCode: true }` même quand le faux client répond `{ data: { user: { identities: [] } }, error: null }` (compte existant) ; `signUp` avec mot de passe court ne fait **aucun** appel ; `verifySignupCode('a@b.c', '12345')` lève sans appeler `verifyOtp` ; un `verifyOtp` en erreur donne « Code incorrect ou expiré. » ; `signInWithGoogle('https://evil.example')` appelle `signInWithOAuth` avec `redirectTo` se terminant par `retour=%2F` ; `resetPasswordWithCode` enchaîne `verifyOtp` puis `updateUser` et ne rappelle pas `updateUser` si `verifyOtp` échoue ; une erreur réseau (`{ name: 'AuthRetryableFetchError' }`) donne le message « Connexion impossible… ».
- [ ] **Étape 2 : vérifier l'échec** (`npx vitest run src/account src/lib/auth-errors.test.js`).
- [ ] **Étape 3 : implémenter** les fichiers ci-dessus ; `git mv` pour les déplacements ; `src/admin/auth.jsx` importe `../lib/supabase.js` et `../lib/auth-errors.js`.
- [ ] **Étape 4 : vérifier.** `npm test`, `npm run lint` verts.
- [ ] **Étape 5 : commit** `feat(compte): bibliothèque d'authentification client (code à 6 chiffres, Google, mot de passe oublié)`.

---

### Tâche 5 : page `/connexion`

**Fichiers :**
- Créer : `src/account/Connexion.jsx`, `src/account/Connexion.test.jsx`
- Modifier : `src/routes.jsx`, `src/components/Seo.jsx` (props `title`, `description`)

**Interfaces :**
- Consomme : `createCustomerAuth`, `safeReturnPath`, `validate*` (tâche 4), `getSupabase()` de `src/lib/supabase.js`.
- Produit : route `{ path: 'connexion', lazy: () => import('./account/Connexion.jsx'), entry: 'src/account/Connexion.jsx' }` sous `Layout` ; `Seo` accepte `title` et `description` qui **remplacent** ceux de `pageByPath(path)` (qui renvoie `undefined` pour `/connexion`).

**Comportement de l'écran** (une seule page, quatre étapes) :
1. **Connexion / Création de compte** (deux onglets) : e-mail et mot de passe, bouton **Continuer avec Google**, lien « Mot de passe oublié ».
2. **Code d'inscription** après « Créer mon compte » : champ à 6 chiffres (`inputMode="numeric"`, `autoComplete="one-time-code"`), **Renvoyer le code** (désactivé 60 s après chaque envoi, compte à rebours affiché), **Changer d'adresse**.
3. **Mot de passe oublié** : e-mail → message « Si un compte correspond à cette adresse, un code vient d'être envoyé. » → champs code + nouveau mot de passe.
4. **Réussite** : navigation vers `safeReturnPath(retour)` (paramètre `retour` de l'adresse). Un visiteur déjà connecté qui ouvre `/connexion` est redirigé de la même façon (c'est aussi le retour de Google : `supabase.auth.getSession()` dans un effet).
- Chaque bouton est désactivé pendant son appel ; chaque message d'erreur est dans une zone `role="alert"` ; aucune requête avant l'interaction ; aucun accès à `window` ni au client Supabase pendant le rendu serveur (pré-rendu).
- `Seo` : `path="/connexion"`, `noindex`, titre « Connexion | Tranonay ».

- [ ] **Étape 1 : écrire les tests qui échouent** (`Connexion.test.jsx`, composant rendu dans un `MemoryRouter`, `createCustomerAuth` simulé via `vi.mock('./customer-auth.js')`) : le formulaire de création appelle `signUp` puis affiche le champ de code ; un code de 5 chiffres affiche « Le code comporte 6 chiffres. » sans appeler `verifySignupCode` ; « Renvoyer le code » est désactivé juste après l'envoi ; une erreur de `signIn` s'affiche dans `role="alert"` ; `?retour=https://evil.example` mène à `/` après connexion réussie ; le bouton est désactivé pendant l'appel (double clic = un seul appel).
- [ ] **Étape 2 : vérifier l'échec**, puis **implémenter** la page, la route et les props de `Seo`.
- [ ] **Étape 3 : vérifier.** `npm test`, `npm run lint`, `npm run build` verts ; `dist/connexion/index.html` existe et contient `noindex` ; `dist/sitemap.xml` ne contient pas `connexion` ; l'empreinte de la vitrine est inchangée (hors `connexion/`).
- [ ] **Étape 4 : commit** `feat(compte): page de connexion et d'inscription`.

---

### Tâche 6 : configuration Supabase locale, e-mails avec code et bout en bout

**Fichiers :**
- Créer : `supabase/templates/confirmation.html`, `supabase/templates/recovery.html`, `e2e/inscription.spec.js`, `e2e/admin.spec.js`
- Modifier : `supabase/config.toml`, `e2e/helpers.js` (aide `latestEmailCode`), `.env.example`

**Interfaces :**
- Produit : `latestEmailCode(email: string): Promise<string>` dans `e2e/helpers.js` — interroge l'API du serveur d'e-mails local (Mailpit, port 54324 : `GET /api/v1/search?query=to:<email>` puis `GET /api/v1/message/<ID>`), renvoie le premier groupe de 6 chiffres du texte du message le plus récent, attend jusqu'à 15 s, et ne s'exécute que si l'API de la pile est locale (`assertLocalOnly`).

- [ ] **Étape 1 : écrire les tests de bout en bout qui échouent.**
  - `inscription.spec.js` : créer un compte avec une adresse `e2e-inscrit-<hasard>@example.test` → l'écran du code s'affiche ; un faux code (`000000`) affiche « Code incorrect ou expiré. » ; le vrai code (via `latestEmailCode`) mène à `/` ; se déconnecter puis se reconnecter avec le mot de passe fonctionne ; un compte confirmé qui « recrée un compte » avec la même adresse voit lui aussi l'écran du code (pas de fuite de l'existence du compte) ; `/connexion?retour=https://evil.example` mène à `/` après connexion.
  - `admin.spec.js` : l'administrateur de test se connecte sur `/admin/connexion` et voit la navigation « Sections » avec « Accueil » seulement et le texte « Les réservations arriveront ici bientôt ».
- [ ] **Étape 2 : implémenter.** `config.toml` : `[auth] minimum_password_length = 10`, `additional_redirect_urls` conservé ; `[auth.email] enable_confirmations = true` ; `[auth.email.template.confirmation]` (`subject = "Votre code Tranonay"`, `content_path = "./supabase/templates/confirmation.html"`) et `[auth.email.template.recovery]` (`subject = "Réinitialiser votre mot de passe Tranonay"`, `content_path = "./supabase/templates/recovery.html"`) ; `[auth.external.google] enabled = true`, `client_id = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID)"`, `secret = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET)"`, `skip_nonce_check = false` ; si les envois de code dépassent la limite locale, augmenter `[auth.rate_limit] email_sent` (valeur raisonnable : 30). Le gabarit `confirmation.html` affiche « Votre code de confirmation : `{{ .Token }}` » (valable 1 h, à ne communiquer à personne). Le gabarit `recovery.html` contient **le code `{{ .Token }}` et le lien `{{ .ConfirmationURL }}`** : l'administrateur réinitialise toujours par le lien, le client par le code. `.env.example` : ajouter les deux variables Google (valeurs vides, avec un commentaire « jamais commitées »).
- [ ] **Étape 3 : vérifier.** Avec Docker : `npm run db:start` puis `npm run e2e` : tous les scénarios passent. Sans Docker : le dire dans le rapport, ne pas déclarer ces tests passés.
- [ ] **Étape 4 : commit** `feat(auth): confirmation par code à 6 chiffres, Google, e-mails en français`.

---

### Tâche 7 : confidentialité, vérification des bundles, documentation

**Fichiers :**
- Créer : `scripts/check-public-bundle.mjs`
- Modifier : `src/pages/Privacy.jsx`, `package.json` (script `check:bundle`), `README.md`, `.env.example`

**Interfaces :**
- Produit : `node scripts/check-public-bundle.mjs [dossier=dist]` — lit `dist/index.html`, collecte les `<script type="module" src>` et `<link rel="modulepreload" href>`, suit leurs `import` statiques (`import … from "./x.js"`, pas les `import()` dynamiques), et échoue (code 1) si l'un de ces fichiers contient la chaîne `GoTrueClient` ou `supabase.auth`. Affiche le nombre de fichiers vérifiés.

- [ ] **Étape 1 : écrire le test qui échoue** `scripts/check-public-bundle.test.js` (Vitest, dossier temporaire créé par le test) : un `index.html` qui référence `assets/a.js` important `./b.js` ; `b.js` contenant `GoTrueClient` → la fonction exportée `checkPublicBundle(dir)` renvoie `{ ok: false, offending: ['assets/b.js'] }` ; sans la chaîne → `{ ok: true, checked: 2 }` ; un `import('./c.js')` dynamique contenant `GoTrueClient` n'est **pas** suivi. Le script exporte `checkPublicBundle` et ne s'exécute en ligne de commande que s'il est lancé directement.
- [ ] **Étape 2 : implémenter** le script et `"check:bundle": "node scripts/check-public-bundle.mjs"`.
- [ ] **Étape 3 : mettre à jour `Privacy.jsx`** sans retirer les sections existantes (le formulaire de contact reste) : ajouter **Compte client** (e-mail, mot de passe chiffré par le service d'authentification, connexion Google : nous recevons nom et e-mail confirmé ; nom et téléphone ajoutés plus tard pour les réservations) ; **Hébergement des comptes** (Supabase pour les comptes et les réservations, Netlify pour le site, service d'e-mails pour les codes) ; **Finalités** (créer et sécuriser le compte, gérer les réservations et les acomptes) ; **Conservation et suppression** (sur demande à l'adresse e-mail du site). Aucun engagement de durée précise inventé : écrire « tant que le compte existe ».
- [ ] **Étape 4 : README.** Réécrire les sections « Où modifier quoi » (le contenu est dans `src/data/content.seed.json`, `src/data/text-slots.js`, etc., et se publie par un déploiement), « Tableau de bord (/admin) » (plus d'édition ni de « Publier » ; restent la connexion, le refus des comptes non administrateurs et l'ajout d'un administrateur dans `admins`), et « Lancer en local » (plus de `seed:db`) ; supprimer « Import du contenu initial » et « Utilisation courante ». Ajouter une section **Comptes clients : réglages Supabase en ligne** (liste de la « Mise en ligne » ci-dessous) ; dans `.env.example`, retirer les variables devenues inutiles (`SUPABASE_URL`, `SUPABASE_ANON_KEY` du build de contenu, `BUILD_HOOK_URL`) en gardant les `VITE_…` ; corriger toute phrase interdisant la clé `service_role` en « jamais dans une variable publique (`VITE_…`) ni dans git ; elle servira aux fonctions Netlify de la phase 2 ».
- [ ] **Étape 5 : vérifier.** `npm test`, `npm run lint`, `npm run build && npm run check:bundle` (doit afficher un nombre de fichiers vérifiés et réussir ; vérifier à la main qu'il échouerait si `supabase.js` était importé par `src/pages/Home.jsx`), puis l'empreinte de la vitrine : seule la page `confidentialite` diffère.
- [ ] **Étape 6 : commit** `feat: confidentialité des comptes, contrôle des bundles publics, documentation`.

---

## Mise en ligne (à faire par le propriétaire, avec l'aide de l'assistant ; **hors exécution automatique**)

1. **Sauvegarde** avant toute suppression : dans le tableau de bord Supabase, éditeur SQL, exécuter `select payload from published_content;`, enregistrer le résultat en fichier `.json` sur l'ordinateur. Vérifier qu'il n'y a **aucune** photo téléversée (`select count(*) from photos where storage_path is not null;`).
2. **Ancien site** : mettre en pause `ny-tranonay.netlify.app` (il construit encore depuis le schéma qui va disparaître) ; sinon un redéploiement de l'ancien site échouerait.
3. **Appliquer les migrations** : `npx supabase db push` (après `npx supabase login` et `link` déjà faits) — destructif pour les tables de contenu, à ne faire qu'après les points 1 et 2.
4. **Supabase, Authentication** : *Providers → Email* : inscriptions ouvertes, « Confirm email » activé, longueur minimale du mot de passe 10 ; *Email Templates* : coller `confirmation.html` et `recovery.html` ; *URL Configuration* : Site URL et Redirect URLs de l'adresse publique (`https://tranonayy.netlify.app` puis le domaine) ; *Providers → Google* : identifiant et secret créés dans Google Cloud (procédure guidée) ; *SMTP personnalisé* dès que le domaine est acheté (sans lui, les codes ne partent qu'aux membres de l'équipe Supabase).
5. **Netlify** (site personnel) : supprimer `SUPABASE_URL`, `SUPABASE_ANON_KEY` et `BUILD_HOOK_URL` (devenues inutiles) ; garder `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`.
6. **Fusion** de `feat/application-reservation` dans `main` (sur demande du propriétaire), contrôle de la vitrine en ligne, puis essai réel de création de compte sur `/connexion` (adresse de l'équipe Supabase tant que le SMTP n'est pas branché).

## Auto-relecture du plan

- **Couverture de la spec (phase 1)** : vitrine sans publication (tâche 1) ; retrait de l'édition de contenu, de `publish`, `fetch-content`, des tables de brouillon et d'instantanés (tâches 1 à 3) ; `/connexion` avec code et Google, mot de passe oublié (tâches 4 à 6) ; profil (table, tâche 3 ; saisie du nom et du téléphone à la première réservation, phase 2) ; SMTP et Google (config locale tâche 6, en ligne dans « Mise en ligne ») ; confidentialité (tâche 7) ; sitemap inchangé, `/connexion` `noindex` (tâche 5) ; README corrigé (tâche 7).
- **Écart assumé** : la sauvegarde du contenu publié et la suppression en ligne sont des étapes manuelles gardées, jamais exécutées par ce plan.
- **Cohérence des noms** : `createCustomerAuth`, `safeReturnPath`, `validateCode`, `latestEmailCode`, `checkPublicBundle` sont définis une seule fois (tâches 4, 6, 7) et utilisés avec les mêmes signatures.
