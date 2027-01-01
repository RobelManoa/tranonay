# Tranonay — site web

Site de Tranonay (salle de réception, privatisation avec piscine, chambres — Ambohimasina, Antananarivo).
En ligne : https://tranonayy.netlify.app/

## Technique

React + Vite + Tailwind + Framer Motion, **pré-rendu en HTML statique** avec `vite-react-ssg` (une page HTML complète par route :
c'est ce qui permet un bon référencement). Hébergé sur Netlify (config dans `netlify.toml`).

**D'où vient le contenu ?** Les informations de la vitrine (coordonnées, tarifs, chambres, listes, FAQ, référencement, photos, textes)
vivent **dans le code**, dans `src/data/content.seed.json` (et `src/data/text-slots.js`, `src/data/photo-slots.js`). Pour les changer,
on modifie ces fichiers puis on déploie : le site est reconstruit et en ligne en 1 à 2 minutes. Il n'y a plus de publication depuis
un tableau de bord, plus de brouillon ni d'historique en base. Le tableau de bord `/admin` est réservé à la gestion des réservations
(en cours de construction) ; les comptes clients se créent sur `/connexion`.

```bash
npm install
npm run dev        # développement
npm run build      # build + pré-rendu des pages + sitemap.xml, robots.txt, llms.txt dans dist/
npm run preview    # servir dist/ en local
npm test           # tests unitaires (Vitest : devis, contenu, comptes clients, contrôle des bundles)
npm run lint
npm run check:bundle  # après un build : vérifie que supabase-js n'est pas dans les fichiers chargés par la page d'accueil
npm run db:start   # base Supabase locale (Docker)
npm run db:reset   # recrée la base locale depuis les migrations (efface tout, y compris les comptes de test)
npm run db:test    # tests SQL de la base (droits, profils)
npm run e2e        # test de bout en bout (Playwright) contre la base locale ; voir « Lancer en local »
npm run og         # régénère public/og-image.jpg (image de partage) depuis une photo
npm run icons      # régénère le logo (icon.svg) et les icônes PNG
```

### Où modifier quoi

| Je veux changer… | Où |
|---|---|
| Un prix, une chambre, un horaire, le téléphone, l'email, l'adresse, une liste (inclus, extras, activités…), la FAQ, le référencement d'une page | `src/data/content.seed.json`, puis déploiement |
| Un texte d'accroche ou de présentation d'une page | `src/data/text-slots.js` (valeur par défaut de l'emplacement) ou `texts` dans `content.seed.json` |
| Une photo (ajouter, remplacer, masquer, texte alternatif, ordre de la galerie) | Ajouter le fichier `imageNN.jpg` dans `src/assets/` et le déclarer dans `photos` de `content.seed.json` |
| Un **nouvel emplacement de texte** ou de photo | `src/data/text-slots.js` / `src/data/photo-slots.js` (puis l'utiliser dans la page avec `text('<clé>')`) |
| La mise en page, le design, une nouvelle page, les mentions légales et la politique de confidentialité | Le code : `src/pages/`, `src/components/`, `src/pages/Legal.jsx`, `src/pages/Privacy.jsx` |
| Les photos fixes (bandeaux de page, trio de la page Salle…) | Le code (liste dans `fixedPhotoUsages`, `src/data/photo-slots.js`) |
| Le calcul du devis | `src/lib/quote.js` (testé dans `quote.test.js`) |
| L'adresse du site (`SITE_URL`) | `src/data/site.js` (voir plus bas) |

`src/data/content-schema.js` décrit la forme du contenu ; son test vérifie que `content.seed.json` la respecte. Les photos sont dans
`src/assets/` (`imageNN.jpg`) ; les sources non utilisées vivent dans `assets-source/` (hors build).

### Quand le nom de domaine sera acheté

1. Changer `SITE_URL` en haut de `src/data/site.js` (une seule ligne).
2. `npm run build` puis déployer : canonical, Open Graph, JSON-LD, sitemap et robots.txt sont régénérés.
3. Dans Netlify : *Domain management → Add a domain*, puis ajouter l'ancien lien netlify.app en redirection 301 vers le nouveau.
4. Déclarer le nouveau domaine dans Google Search Console et renvoyer le sitemap.
5. Dans Supabase → *Authentication → URL configuration*, mettre le nouveau domaine en *Site URL* et ajouter `<nouveau domaine>/connexion`
   et `<nouveau domaine>/admin/connexion` aux adresses de redirection autorisées (retour de Google, « Mot de passe oublié ? »
   de l'administrateur).
6. Configurer un SMTP personnalisé sur ce domaine (voir « Comptes clients »).

## Qualité et sécurité

La CI GitHub (`.github/workflows/ci.yml`) lance le lint, les tests, le build, les tests de base, les parcours, `npm audit`, Snyk et
SonarQube Cloud. Contrôles en place, secrets à créer et réglages à faire : [docs/securite.md](docs/securite.md). Mesures de
performance : [docs/performance.md](docs/performance.md).

```bash
npm run test:coverage  # tests avec couverture (coverage/lcov.info)
npm audit              # vulnérabilités connues des dépendances
```

### Formulaire de contact

Netlify Forms (formulaire `reservation`). Pour recevoir un email à chaque demande :
Netlify → *Forms → Form notifications → Add notification → Email*, avec tranonay4@gmail.com.

Voir aussi `docs/guide-referencement.md` (Google, Facebook, avis) et les specs et plans dans `docs/superpowers/`.

## Comptes clients

Page `/connexion` (non indexée, absente du sitemap, non reliée à la vitrine pour l'instant) : connexion par e-mail et mot de passe,
création de compte avec un **code à 6 chiffres** reçu par e-mail, connexion avec Google, « Mot de passe oublié » par code. Mot de passe :
10 caractères minimum. Le code `src/account/` n'est chargé qu'avec cette page : `supabase-js` n'est pas dans le JavaScript de la page
d'accueil (contrôlé par `npm run check:bundle`).

Chaque client a un profil (`public.profiles` : nom et téléphone, saisis à la première réservation) que seul lui peut lire et modifier ;
l'administrateur peut le lire. Un compte client n'a **aucun** droit d'administration (`admins` + `is_admin()`).

### Réglages Supabase en ligne (à faire une fois, à la main)

Ces réglages ne sont pas dans le dépôt (la base en ligne ne se configure pas par `supabase db push`) :

1. **Migrations** : `npx supabase db push` (après `npx supabase login` et `npx supabase link --project-ref <référence>`). Attention : la
   migration `20261223000001_remove_content_editor.sql` **supprime** les tables de contenu (réglages, tarifs, photos…). Avant : sauvegarder
   `select payload from published_content;` (éditeur SQL), et mettre en pause l'ancien site Netlify qui construit encore depuis ce schéma.
2. *Authentication → Providers → Email* : inscriptions ouvertes, « Confirm email » activé, longueur minimale du mot de passe 10.
3. *Authentication → Email Templates* : coller `supabase/templates/confirmation.html` (Confirm signup) et `recovery.html` (Reset password).
4. *Authentication → URL Configuration* : *Site URL* et *Redirect URLs* de l'adresse publique (voir « Quand le nom de domaine sera acheté »).
5. *Authentication → Providers → Google* : identifiant et secret du client OAuth créé dans Google Cloud.
6. **SMTP personnalisé** (*Authentication → Emails → SMTP Settings*) dès que le domaine est acheté. Sans lui, Supabase n'envoie qu'aux
   membres de l'équipe du projet et très peu d'e-mails par heure : les clients ne recevraient pas leur code.
7. **Netlify** : variables `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (publiques), `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY`
   (secrètes, pour les fonctions de réservation) ; supprimer `SUPABASE_ANON_KEY` et `BUILD_HOOK_URL`, devenues inutiles.

**La clé `service_role` n'est jamais** dans une variable publique (`VITE_…`), dans Netlify côté navigateur, ni dans un fichier versionné
par git : elle sera utilisée par les fonctions Netlify de la phase 2 (réservations), en variable d'environnement serveur uniquement.

## Tableau de bord (/admin)

Réservé aux administrateurs. Contenu : connexion, refus des comptes non administrateurs (« Ce compte n'est pas autorisé. »), un
accueil « À vérifier », la gestion des **réservations**, du **calendrier**, des **réglages de réservation**, et celle des **boissons et du matériel** (voir plus bas). Il n'y a plus d'édition de contenu ni de bouton « Publier ». La page `/admin` n'est pas indexée (`noindex`, absente du sitemap, `Disallow: /admin` dans `robots.txt`) et son code n'est
chargé que sur ces pages.

### Stocks et matériel

- **Produits** : les boissons vendues (nom, catégorie, unité, prix de vente, seuil d'alerte). Un produit se désactive, il ne se supprime pas.
- **Comptes du jour** : l'administrateur saisit à la main, pour n'importe quelle date passée, les quantités vendues de chaque boisson.
  Enregistrer deux fois la même journée ne change rien ; modifier une journée n'écrit que l'écart ; le prix de vente est figé dans la
  journée. Si les ventes dépassent le stock, la saisie est acceptée et le stock restant peut devenir négatif, ce qui indique une erreur de saisie à corriger.
- **Stocks** : pour chaque boisson, son nom, le stock restant et le nombre vendu sur 30 jours (rien d'autre). Actions : **Réception**, **Perte ou casse**, **Inventaire** (l'écart avec le stock calculé s'affiche avant de valider).
- **Matériel** : inventaire des objets du lieu par type, **réparti par étage** (rez-de-chaussée, 1er et 2e étage ; d'autres emplacements
  s'ajoutent dans « Gérer les emplacements »). Actions : ajouter, déplacer, casse ou perte, inventaire. Le matériel ne peut pas devenir
  négatif : retirer ou déplacer plus que ce qu'il y a à l'endroit indiqué est refusé.

Les quantités ne sont **jamais stockées** : elles se déduisent d'un journal de mouvements **en ajout seul** (impossible à modifier ou
supprimer, même par SQL ordinaire), écrit uniquement par des fonctions réservées à l'administrateur. Les jours suivent le fuseau
d'Antananarivo (UTC+3). Les migrations `20261231000001_stock_products.sql` et `20261231000002_equipment.sql` ne suppriment rien : elles
s'appliquent avec `npx supabase db push`, après celles de la phase 1. Aucune variable d'environnement nouvelle.

### Réservations (phase 2, en cours de test)

- **Côté client** : « Connexion » / « Mon compte » dans l'en-tête du site, page **`/mon-compte`** (coordonnées modifiables, déconnexion, réservations en cours avec paiement et annulation, historique avec reçus), `/reserver`, reçu `/mes-reservations/CLT-004/recu` (`/mes-reservations` mène à la même page que `/mon-compte`) : non reliés aux pages publiques tant que
  la phase 3 n'est pas faite. Parcours : offre → questions → dates → précisions → récapitulatif → ticket `CLT-004`, dates retenues 2 h.
  Le prix, l'acompte (30 %, arrondi à 100 Ar au-dessus) et la disponibilité sont **calculés côté serveur** (fonction Netlify
  `create-booking` + fonction SQL `create_booking`, verrou contre les doubles réservations). Paiement : code USSD MVola statique et
  validation manuelle.
- **Les réservations restent « bientôt ouvertes »** tant que le numéro MVola et le titulaire ne sont pas saisis dans **Réglages**.
- **Côté administrateur** : *Réservations* (onglets À vérifier / En attente de transfert / Annulations à traiter / Confirmées / Autres,
  recherche par ticket ; valider le paiement, refuser, annuler avec frais, marquer remboursé, modifier les dates, note interne, WhatsApp),
  *Calendrier* (jours occupés et blocages de dates), *Réglages* (acompte, durée de retenue, MVola, nom de l'entreprise du reçu, politique d'annulation).
- **En local**, les fonctions Netlify sont servies par `npm run dev` et `npm run preview` (plugin Vite `scripts/dev-functions.mjs`) ; elles
  utilisent la clé service de la **pile locale** (lue dans `supabase status`), jamais celle d'un fichier `.env`.
- Migrations `20270101000001_bookings.sql`, `…02_booking_admin.sql`, `…03_booking_refresh.sql` : à appliquer avec `npx supabase db push`
  (non fait sur la base en ligne). Les comptes qui ont des réservations ne peuvent pas être supprimés (les réservations sont conservées).

**Créer un administrateur** : dans Supabase → *Authentication → Users → Add user → Create new user* (e-mail et mot de passe, cocher
« Auto Confirm User »), copier l'identifiant (UUID), puis dans *SQL Editor* :

```sql
insert into public.admins (user_id) values ('<uuid-de-l-utilisateur>');
```

**Retirer un administrateur** : supprimer sa ligne de `public.admins`.

> **Mot de passe oublié (administrateur).** L'e-mail de réinitialisation contient le code et un lien ; l'administrateur utilise le lien.
> Sans SMTP personnalisé, Supabase n'envoie qu'aux membres de l'équipe du projet. Solution de secours sans e-mail : créer un nouvel
> utilisateur (comme ci-dessus), ajouter son UUID dans `public.admins`, puis supprimer l'ancienne ligne.

**Offre gratuite Supabase** : un projet gratuit est mis en pause après une semaine d'inactivité. Le site public n'est pas affecté (HTML
statique), mais les comptes et le tableau de bord ont besoin d'un projet réveillé (*Restore project* dans le tableau de bord Supabase).

### Lancer en local

Prérequis : Docker (pour la base locale), Node 22.

```bash
npm install
npm run db:start          # base Supabase locale (http://127.0.0.1:54321)
npx supabase status -o env   # affiche API_URL, ANON_KEY, SERVICE_ROLE_KEY de la base locale
```

1. Créer `.env.local` (ignoré par git) avec `VITE_SUPABASE_URL=<API_URL>` et `VITE_SUPABASE_ANON_KEY=<ANON_KEY>`.
2. **Créer un administrateur de test** (la base locale est jetable) avec l'API d'administration de GoTrue, en utilisant la clé
   `SERVICE_ROLE_KEY` locale, sans jamais l'écrire dans un fichier versionné :
   - `POST <API_URL>/auth/v1/admin/users`, en-têtes `apikey` et `Authorization: Bearer <SERVICE_ROLE_KEY>`, corps JSON
     `{ "email": "...", "password": "<mot de passe de test>", "email_confirm": true }` : la réponse contient l'`id` de l'utilisateur ;
   - `POST <API_URL>/rest/v1/admins` (mêmes en-têtes, `Prefer: return=minimal`), corps `{ "user_id": "<id>" }`.
3. `npm run dev`, puis ouvrir `/admin` (administrateur) ou `/connexion` (client). Les e-mails de la base locale (codes, mot de passe
   oublié) arrivent dans Mailpit (http://127.0.0.1:54324).
4. Google ne fonctionne pas en local sans identifiants : renseigner `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` et
   `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` (voir `.env.example`) avant `npm run db:start`.

> **`.env.local` et la base en ligne.** Si `.env.local` pointe vers le projet Supabase **en ligne**, le test de bout en bout refuse de
> tourner (il réinitialise la base). Pour le lancer quand même sur la pile locale sans modifier ce fichier :
> `SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY= npm run e2e`.
> Ne mettez la clé `service_role` du projet en ligne dans `.env.local` que si vous en avez vraiment besoin.

**Tests**

- `npm test` : tests unitaires (aucune base requise).
- `npm run db:test` : tests SQL (base locale démarrée) : droits, RLS, profils, ancien schéma de contenu supprimé.
- `npm run e2e` : parcours complet avec Playwright (première fois : `npx playwright install chromium`). Il **réinitialise la base
  locale** (`db:reset`), crée deux comptes jetables (un administrateur, un client, mots de passe aléatoires, supprimés à la fin),
  construit le site avec la base locale et vérifie : connexion de l'administrateur, refus d'un compte non administrateur, création de
  compte avec le code reçu par e-mail (lu dans Mailpit), reconnexion et refus des redirections vers un autre site, puis le parcours de
  réservation complet (réglages, ticket client, validation par l'administrateur, reçu, dates déjà prises). Il refuse de tourner
  contre une base qui n'est pas locale.

---

## Lien du site hebergement : https://tranonayy.netlify.app/


# Mise à jour des informations

## Tafir Privatisation : 
200000Ar journée de 8h30 à 18h
200000Ar Nuité de 18h à 9h
inclus : piscine, grande salle, karaoké & dancing, babyfoot, jeux Vidéo sur PC, simulateur de jeux de course au volan, water gun, jeux de société.

# Divers : 
Cinéma, barbecue, cuisine équipé + frigo, sonorisation (JBL), écran TV 80"

# Prix pour les chambres : 
- Chambre double (lit 2 places), toilette exterieur, climatisée, eau chaude, wifi, terrasse privée : '45000Ar/Nuit'
- Chambre Twin (lit 2 places + lit monoplace), Chambre double (lit 2 places), toilette exterieur, climatisée, eau chaude, wifi, terrasse privée, TV : '55000Ar/Nuit'
- Chambre double (lit 2 places), toilette exterieur, climatisée, eau chaude, wifi, terrasse privée, TV: '50000Ar/Nuit'
- Chambre double (lit 2 places), toilette Privé, climatisée, eau chaude, wifi, terrasse privée, TV: '60000Ar/Nuit'

N.B : Horair chambre : 
    check in : 10h
    check out : 10h jour + jour 1

# Restauration
    La restauration est sur commande
    Plat du jour : 10000Ar
    Plat complet (entré + résistance + déssert) : 20000Ar
    Nourriture : autorisation d'apporter de l'exterieur mais les boissons sont sur place

# Réception évènementielle : 
    Pack inclus : Salle Dinatoire, cuisine équipée, couvert complet, nape de table, housse chaise, déco fleurs, sonorisation
    horaire : 8h30 à 18h
    tarif : 150000Ar/Jours
    capacité : 50 personnes
