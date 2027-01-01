# Tranonay — mémoire de projet (à lire en premier, à tenir à jour)

Site vitrine d'un lieu d'accueil à Antananarivo (salle de réception, privatisation + piscine, chambres) en cours de transformation
en **petite application de réservation en ligne**, avec un tableau de bord d'administration. Le propriétaire parle **français** :
toutes les réponses, messages d'interface, commits et documents sont en français. Aujourd'hui = date du système ; fuseau métier
**Antananarivo (UTC+3)**.

## Règles de travail (décidées par le propriétaire)

- **On travaille par branches** ; `main` n'est jamais modifié sans demande. Ne pas pousser, fusionner, ouvrir de PR ni migrer la base
  **en ligne** sans demande explicite. Commits sur la branche de travail : oui, au fil du plan.
- Le propriétaire **teste lui-même** à la main (`npm run dev`, base locale) après chaque livraison, puis on corrige ensemble.
- Messages de commit terminés par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- **Jamais** : la clé `service_role` dans le chat, dans une variable `VITE_…` ou dans un fichier suivi par git ; le fichier
  `.env.local` (pointe sur la base EN LIGNE, contient la clé service) ne se lit ni ne se modifie. Le numéro MVola / téléphone du
  propriétaire n'entre dans aucun fichier suivi par git (il ira dans `booking_settings`, saisi par lui dans l'administration).
- Paiements et achat du nom de domaine : faits par le propriétaire lui-même. `npx supabase login` aussi.
- Développement guidé par les tests (rouge → vert), puis `npm test`, `npm run lint`, `npm run build && npm run check:bundle`,
  `npm run db:test` (pgTAP) et, pour les parcours, `npm run e2e`. Ne jamais enchaîner `git commit` après un lint avec `;`.
- Le public ne doit jamais charger `supabase-js` (vérifié par `npm run check:bundle`) : tout code Supabase vit dans des routes
  chargées à la demande (`src/admin/**`, `src/account/**`, `src/booking/**`).
- Lint React : pas de `setState` synchrone dans un effet ; les chargements se font avec `.then(setX)` et un drapeau `current`.
- Interface d'abord pensée pour le téléphone ; charte graphique existante (Tailwind) ; aucune donnée inventée.

## Environnement local

- Base locale Supabase (Docker) : `npm run db:start`, `npm run db:reset`, `npm run db:test`. `.env.development.local` pointe sur
  la base **locale** et sert à `npm run dev` ; `.env.local` pointe sur la base en ligne (ne pas y toucher).
- Tests de bout en bout : `SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY= SUPABASE_ANON_KEY= VITE_SUPABASE_ANON_KEY= npm run e2e`
  (réinitialise la base locale : le compte administrateur de test disparaît alors, il se recrée sur demande).
- Compte administrateur de test **local uniquement** : `admin@gmail.com` / `Motdepasse123` (jamais sur la base en ligne).
- Connexion administrateur : `/admin/connexion`. Clients : `/connexion` (en-tête du site : « Connexion » / « Mon compte ») ; espace client `/mon-compte`. Codes e-mail en local : Mailpit http://127.0.0.1:54324.

## Architecture en bref

React 19, Vite 7 + `vite-react-ssg` (pages publiques pré-rendues), react-router 7 (voir ci-dessous), Tailwind 3, Vitest (jsdom par fichier via
`// @vitest-environment jsdom`, pas de jest-dom), Playwright, Supabase (Postgres, RLS, pgTAP), Netlify (hébergement + fonctions).
Le contenu public (textes, tarifs, chambres) vit dans `src/data/content.seed.json` (modifié par déploiement, pas d'éditeur).
Erreurs métier SQL : `raise exception '<message français>'` ; le client ne relaie que ces messages (`src/admin/db-error.js`).

- react-router 7 avec `vite-react-ssg` 0.9.3 (prévu pour la 6) : le build passe par `scripts/register-router-shim.mjs` et
  `src/main.jsx` retire les loaders ajoutés par `vite-react-ssg` (`withoutLoaders`, sinon les pages sont rendues en double ;
  parcours `e2e/hydratation.spec.js`).
- En-têtes (CSP, cache) : générés au build dans `dist/_headers` par `scripts/lib/security-headers.mjs` (pas dans `netlify.toml`) ;
  un nouveau domaine externe (image, script, appel réseau) doit y être ajouté.
- Lectures longues : `src/lib/fetch-all.js` (Supabase coupe à 1 000 lignes sans erreur).
- CI `.github/workflows/ci.yml` ; sécurité et réglages : `docs/securite.md` ; performances : `docs/performance.md`.

## Specs et plans (source de vérité)

- Réservation : `docs/superpowers/specs/2026-12-21-application-reservation-design.md` (autorité) ; ancienne spec dashboard
  `2026-10-29-…` (en partie remplacée).
- Stocks, matériel, recettes : `docs/superpowers/specs/2026-12-23-stocks-ventes-recettes-design.md`.
- Plans : `docs/superpowers/plans/` (un fichier par phase).

## Décisions clés (ne pas rediscuter)

- Comptes obligatoires pour réserver (e-mail + mot de passe + code à 6 chiffres, ou Google). Parcours **offre d'abord**, prix calculé
  **côté serveur**, acompte 30 % arrondi à 100 Ar au-dessus, ticket `CLT-004` (séquence jamais réutilisée), retenue 2 h, annulation
  remboursée jusqu'à 2 jours calendaires avant le début (moins les frais MVola).
- **Paiement : on ne change rien pour le moment** : code USSD MVola statique `#111*1*2*2*<numéro>*<montant>#` + validation manuelle
  par le propriétaire (titulaire du compte : HAINGO TIANA). Pistes futures (non retenues) : FiveOne Pay, Efaina, API MVola.
- Réception « interne » = sur devis WhatsApp (tarif non fixé). Vitrine inchangée tant que les boutons « Réserver »/« Devis » ne
  sont pas reliés à `/reserver` (phase 3 = ouverture publique).
- Nom de domaine `tranonay.com` acheté chez GoDaddy, **actif en HTTPS** le 1er janvier 2027 (DNS GoDaddy : `A @` → 75.2.60.5, `CNAME www` →
  `tranonayy.netlify.app` ; Supabase en ligne : Site URL `https://tranonay.com`) (`SITE_URL` dans `src/data/site.js`, ancienne adresse
  `tranonayy.netlify.app`, dépôt GitHub `RobelManoa/tranonay`). Supabase en ligne n'autorise pas l'édition des modèles d'e-mail
  sans SMTP personnalisé : pas d'inscription client par code tant que le SMTP (Resend/Brevo) n'est pas branché, puis coller
  `supabase/templates/*.html`. Reçu lisible dans « Mes réservations ».
- Stocks : quantités jamais stockées, déduites de journaux en ajout seul, écrits par des fonctions SQL `security definer`.

## État d'avancement (mettre à jour à chaque jalon)

| Phase | Contenu | État |
|---|---|---|
| 1 | Comptes clients + contenu dans le code (retrait de l'éditeur) | **Faite** (branche `feat/application-reservation`) |
| 4 | Stocks de boissons + matériel par étage (admin) | **Faite**, testée par l'auteur, relue ; page Stocks réduite à nom / stock restant / vendus 30 j (branche `feat/stocks-materiel`) |
| 2 | Moteur de réservation (tables, fonctions, calendrier, parcours client jusqu'au ticket, Mes réservations) | **Codée, à tester par le propriétaire** — plan `docs/superpowers/plans/2026-12-31-phase-2-moteur-reservation.md` |
| 3 | Admin des réservations (valider, refuser, annuler, rembourser, déplacer), calendrier admin, réglages, reçu | **Codée avec la phase 2** (même branche), à tester ; reste : **ouverture publique** (relier les boutons « Réserver »/« Devis » à `/reserver`) |
| 5 | Recettes (ventes, acomptes, soldes) | À faire |
| 6 | API de paiement, dépenses/bénéfices, fidélité | Plus tard |

Branche de travail courante : `feat/devsecops` (partie de `feat/stocks-materiel` ; DevSecOps et préparation à la production,
plan `docs/superpowers/plans/2027-01-01-devsecops-production.md`, **à tester par le propriétaire**, non poussée).
Rien n'est fusionné dans `main`.
Base en ligne : **nouveau projet vierge** `ypmwsmwmaxkodxkxpndb` (région eu-central-1), lié par `supabase link`. Les 15 migrations
(dont `20270103000001_hardening.sql`) y sont appliquées (1er janvier 2027). Reste à faire par le propriétaire : réglages Auth,
compte administrateur, variables Netlify (voir `docs/securite.md`). Réseau du propriétaire : port 5432 bloqué, `db push --linked`
passe quand même ; `supabase link` réécrit `supabase/.temp/*-version` avec des images non disponibles hors ligne : supprimer
ces fichiers (sauf `project-ref`, `linked-project.json`, `pooler-url`) avant `npm run db:start`.

## Reste à faire côté propriétaire (bloquants avant l'ouverture publique)

Saisir dans l'administration le numéro MVola et le titulaire (réglages) ; tester le code USSD avec un petit montant ; mentions du reçu
(nom entreprise, NIF, STAT) ; valider le texte d'annulation ; acheter le domaine + SMTP (Resend/Brevo) ; créer l'identifiant Google
OAuth ; décider du tarif de la réception avec service interne.

## Mineurs différés connus

Revue de la phase 2/3 (non corrigés) : recherche admin sans chiffre = liste inchangée ; « 2 heures » écrit en dur dans le texte client ; montant reçu saisi avec espaces refusé ; `refresh()` non appelé sur Calendrier/détail ; erreur de rechargement affichée comme échec d'action ; demande d'annulation non classable sans annuler ; rewrites Netlify à vérifier pour `/mes-reservations/…/recu` et `/admin/reservations/<id>` ; `db:test` exige une base réinitialisée (`db:reset` avant, surtout après `e2e`).

Revue DevSecOps (non corrigés) : pas de confirmation avant refus/annulation admin ; échec de relecture du profil après
« Continuer » (`/reserver`) sans message ; partage de la carte d'invitation sans garde si l'image ne peut pas être produite ;
score Lighthouse mobile de l'accueil 86 (cible 90) ; « Voir plus » peut sauter une réservation si une autre quitte l'onglet entre
deux pages (plus de 50 lignes) ; compteur « à vérifier » relu seulement au changement de page ; diapositive brièvement sombre
si l'on saute à la 3e photo sur connexion lente.

Pas de bouton « Réessayer » sur les échecs de chargement ; dialogues sans piège de focus ; règle « emplacement non vide
non désactivable » seulement dans l'interface ; `@dnd-kit` inutilisé ; Node 22 sur
Netlify (22.15 minimum pour le build) vs Node 24 en local.
