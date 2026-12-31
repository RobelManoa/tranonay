# Phases 2 et 3 : moteur de réservation et administration des réservations — plan

> **Pour les exécutants :** sous-compétence requise : superpowers:executing-plans (exécution en ligne, TDD, une relecture finale).

**But :** un client connecté choisit une offre et des dates, obtient un ticket (`CLT-004`) avec le code USSD MVola, déclare son
transfert ; le propriétaire vérifie, valide, refuse, annule, rembourse et déplace depuis l'administration ; reçu imprimable.

**Spec (autorité) :** `docs/superpowers/specs/2026-12-21-application-reservation-design.md`. Mémoire du projet : `CLAUDE.md`.

**Pile :** Postgres (migrations, RLS, pgTAP), fonctions Netlify (`netlify/functions`), React, Vitest, Playwright.

## Contraintes globales

- Mêmes conventions que la phase 4 : fonctions `security definer` avec `set search_path = ''`, erreurs métier en français par
  `raise exception`, journal `booking_events` en ajout seul (`append_only_guard`), aucun droit d'écriture directe pour les clients.
- Le prix est **toujours** calculé côté serveur (Netlify, mêmes fonctions JS que le navigateur) puis figé dans `quote`/`total`.
  `create_booking` et `reschedule_booking` ne sont exécutables que par `service_role` ; la clé `service_role` ne vit que dans
  l'environnement du serveur (Netlify) ou, en local, est lue dans `supabase status` par le plugin de développement.
- `supabase-js` ne doit jamais entrer dans les pages publiques (`npm run check:bundle`). Code client dans `src/booking/**`, route
  `/reserver` et `/mes-reservations` chargées à la demande, `noindex`. **Aucun lien public** vers `/reserver` avant l'ouverture.
- Tout nombre venant du navigateur est revalidé par le serveur ; jamais de montant accepté tel quel.

## Décisions prises (rulings, voir aussi la spec)

1. **Disponibilité par « ressources »** : `jour`, `nuit` (capacité 1) et `room:<id>` (capacité = `quantity` de la fiche, 1 par défaut).
   Privatisation : ses créneaux chaque jour (plage inclusive). Réception (externe) : `jour` chaque jour. Chambre : `room:<id>` chaque
   **nuit** (de `start` à `end − 1`). Un blocage `all` bloque tout, `jour`/`nuit` un créneau, `room` une chambre.
2. **Pack couple** = option de la chambre choisie (même chambre, supplément par nuit) : ne consomme pas une unité de plus que la chambre.
3. **Une chambre par réservation** dans l'interface (le serveur accepte plusieurs).
4. Début de séjour : `start ≥ aujourd'hui` (Antananarivo) ; plage ≤ 30 jours. Annulation remboursable si `start − aujourd'hui ≥ 2`.
5. **« Rétablir » = valider le paiement d'un ticket expiré** (`confirm_booking` accepte `expired`, recontrôle les conflits) ; pas de
   fonction `restore_booking` séparée.
6. **Pas de fonction Netlify `confirm-booking`** : l'e-mail de reçu attend le domaine ; l'administrateur appelle directement la fonction SQL
   `confirm_booking`. Le reçu est lisible dans « Mes réservations ». Seuls `create-booking` et `reschedule-booking` passent par Netlify.
7. Les clients lisent leurs réservations par la vue `my_bookings` (sans note interne ni référence MVola) ; la table n'est lisible que
   par l'administrateur.
8. Réservations **fermées** tant que le numéro et le titulaire MVola ne sont pas saisis dans les réglages.

## Interfaces partagées

- SQL (client) : `get_availability(p_from date, p_to date) → (day, resource, used)` ; `get_booking_info() → jsonb` ;
  `declare_transfer(p_booking_id uuid)` ; `cancellation_preview(p_booking_id uuid) → jsonb{eligible, kind}` ;
  `request_cancellation(p_booking_id uuid) → jsonb{status, refund_eligible}` ; vue `my_bookings`.
- SQL (service) : `create_booking(p_user_id, p_idempotency_key, p_booking jsonb, p_capacity jsonb) → jsonb` ;
  `reschedule_booking(p_id, p_start, p_end, p_quote jsonb, p_total int, p_capacity jsonb) → jsonb`.
- SQL (admin) : `confirm_booking(p_id, p_amount_received int, p_ref text)`, `refuse_booking(p_id, p_message)`,
  `cancel_booking(p_id, p_refund_fee int, p_message)`, `mark_refunded(p_id)`, `save_booking_note(p_id, p_note)`.
- JS `src/lib/booking.js` : `depositFor(total, percent)`, `ticketLabel(n, prefix)`, `daysInclusive(start, end)`, `nightsBetween(start, end)`,
  `buildBookingQuote(input, content) → {lines, total, warnings}`, `bookingResources(input) → [{day, resource, qty}]`,
  `findConflicts(input, usage, capacity) → string[]` (jours pris), `ussdCode(number, amount)`, `refundEligible(start, today)`.
- Netlify : `POST /.netlify/functions/create-booking` (JWT client) → `{booking}` ou `{error, days?}` ; `POST …/reschedule-booking`
  (JWT administrateur). Cœurs testables : `netlify/lib/create-booking.js`, `netlify/lib/reschedule-booking.js`.

## Tâches

### Tâche 1 : base de données (client et service) — `supabase/migrations/20270101000001_bookings.sql`, test `supabase/tests/09_bookings.test.sql`
Tables `booking_settings` (ligne unique `id = 1`, valeurs par défaut de la spec, politique d'annulation proposée), `bookings`,
`booking_events`, `blocked_dates` ; séquence de tickets ; fonctions `expire_holds`, `booking_resource_rows`, `booking_usage`,
`get_availability`, `get_booking_info`, `create_booking`, `declare_transfer`, `cancellation_preview`, `request_cancellation`, vue `my_bookings`.
- [ ] Écrire `09_bookings.test.sql` (rouge : relations absentes). Cas : client ne lit que ses réservations via `my_bookings` et n'écrit rien
  dans `bookings`/`booking_events`/`booking_settings` ; `anon` n'a rien ; `create_booking` refusé à `authenticated` ; création nominale
  (ticket croissant, acompte 30 % arrondi à 100 Ar, retenue `now() + 120 min`) ; conflits (privatisation jour/nuit, réception bloque `jour`,
  chambre nuit par nuit, blocage `all`/`room`) avec message « Date déjà prise. » et jours dans `detail` ; plage > 30 jours, début passé,
  réception interne, créneaux vides refusés ; 3e ticket ouvert refusé ; idempotence (même clé = même ticket) ; réservations fermées
  sans numéro MVola ; `expire_holds` libère les dates après 2 h mais pas un ticket `transfer_declared` ; `declare_transfer` (propriétaire seulement,
  pas si expiré) ; `request_cancellation` (awaiting → annulé ; confirmé → `refund_eligible` vrai à J−2, faux à J−1) ; journal en ajout seul ;
  `get_availability` sans donnée personnelle et refusé à `anon`.
- [ ] Écrire la migration, `npm run db:reset && npm run db:test` : tout vert.
- [ ] Commit.

### Tâche 2 : base de données (administrateur) — `supabase/migrations/20270101000002_booking_admin.sql`, test `10_booking_admin.test.sql`
`booking_assert_admin`, `confirm_booking`, `refuse_booking`, `cancel_booking`, `mark_refunded`, `reschedule_booking`, `save_booking_note`.
- [ ] Test rouge : seules les personnes administratrices exécutent ; transitions autorisées uniquement (spec « Cycle de vie ») ; `confirm_booking` sur
  `transfer_declared` et sur `expired` (conflit recontrôlé : refus « Date déjà prise. » si une autre réservation occupe les dates) ;
  montant reçu > 0 obligatoire ; `cancel_booking` calcule `refund_amount = amount_received − frais` (jamais négatif) ; `mark_refunded` seulement
  après annulation avec remboursement ; `reschedule_booking` (service seulement, conflits, journal avec ancien/nouveau total) ; chaque
  transition écrit `booking_events`.
- [ ] Migration, tests verts, commit.

### Tâche 3 : bibliothèque de réservation — `src/lib/booking.js`, test `src/lib/booking.test.js`
- [ ] Tests d'abord (valeurs de la spec) : `depositFor(500000, 30) = 150000`, `depositFor(333333, 30) = 100100` ; `ticketLabel(4, 'CLT') = 'CLT-004'`,
  `ticketLabel(1234) = 'CLT-1234'` ; jours inclusifs / nuits ; devis privatisation (journée + nuitée × jours), réception externe (150 000 × jours),
  chambre (prix × nuits, pack couple 100 000 × nuits), repas (une fois) ; `bookingResources` ; `findConflicts` ; `ussdCode('0340000000', 150000)` =
  `#111*1*2*2*0340000000*150000#` (chiffres seulement) ; `refundEligible('2027-01-20','2027-01-18') = true`, `('2027-01-20','2027-01-19') = false`.
- [ ] Implémenter ; `npm test` vert ; commit.

### Tâche 4 : fonctions Netlify et serveur de développement — `netlify/`, `scripts/dev-functions.mjs`, `vite.config.js`
- [ ] Tests (`netlify/lib/*.test.js`, faux client Supabase) : jeton absent/invalide → 401 ; corps invalide → 400 ; profil manquant → 400 ; montant du navigateur
  ignoré (le total vient de `buildBookingQuote`) ; erreur métier SQL relayée avec ses jours ; réception interne refusée ; administrateur exigé pour
  `reschedule-booking`.
- [ ] Implémenter `netlify/lib/*.js`, `netlify/functions/create-booking.mjs`, `reschedule-booking.mjs` (clé `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`
  ou `VITE_SUPABASE_URL`), plugin Vite `devFunctions` qui sert `/.netlify/functions/<nom>` en développement et en `preview` ; en local (URL 127.0.0.1) la
  clé est lue dans `supabase status`, jamais ailleurs. Mettre à jour `netlify.toml` (dossier des fonctions) et `.env.example`.
- [ ] Commit.

### Tâche 5 : parcours client `/reserver` — `src/booking/` (api, Calendrier, étapes, page), route, tests
- [ ] `src/booking/api.js` (`getBookingInfo`, `getAvailability`, `loadProfile`/`saveProfile`, `createBooking` avec clé d'idempotence, `declareTransfer`, `myBookings`,
  `cancellationPreview`, `requestCancellation`) ; tests avec `fake-supabase`.
- [ ] Page `Reserver.jsx` : garde de connexion (redirige vers `/connexion?retour=/reserver`), réservations fermées (message), profil (nom + téléphone
  `03x xx xxx xx`) à la première réservation, offre → questions → calendrier (`Calendrier.jsx`, jours indisponibles grisés) → options → récapitulatif
  (acompte, politique, case à cocher) → ticket (copier, code USSD, `tel:`, compte à rebours, « J'ai envoyé l'acompte »). Réception interne = bouton WhatsApp.
- [ ] Tests de composants : sélection de plage, jours grisés, refus « Date déjà prise » avec retour au calendrier sans perdre les options, double clic = une
  seule création, case obligatoire.
- [ ] Commit.

### Tâche 6 : « Mes réservations » et reçu — `src/booking/MesReservations.jsx`, `Recu.jsx`
- [ ] Liste des tickets (statut en français, instructions de transfert tant qu'en attente, compte à rebours), « J'ai envoyé l'acompte », annulation (aperçu du
  remboursement puis confirmation), reçu imprimable `/mes-reservations/:ticket/recu` pour une réservation confirmée. Tests de composants. Commit.

### Tâche 7 : administration — Réservations — `src/admin/bookings/` et `src/admin/pages/Reservations.jsx`, `Reservation.jsx`
- [ ] API admin (liste filtrée par onglet, recherche par ticket, détail + événements, actions) ; onglets *À vérifier*, *En attente de transfert*,
  *Annulations à traiter*, *Confirmées*, *Autres* ; détail avec **Valider le paiement** (montant reçu, référence, avertissement si < acompte), **Refuser**,
  **Annuler** (frais de remboursement), **Marquer remboursé**, **Modifier les dates** (fonction Netlify), note interne, lien WhatsApp. Navigation
  (« Réservations » en tête), badge des transferts à vérifier, accueil de l'administration. Tests de composants. Commit.

### Tâche 8 : administration — Calendrier et Réglages
- [ ] `Calendrier.jsx` (vue mensuelle des réservations bloquantes, création/suppression de blocages), `Reglages.jsx` (formulaire de `booking_settings`).
  Tests de composants. Commit.

### Tâche 9 : bout en bout, README, mémoire
- [ ] `e2e/reservation.spec.js` : réglages saisis, client réserve jusqu'au ticket (fonction Netlify servie par `preview`), déclare, l'administrateur valide,
  le client voit le reçu ; double réservation refusée. Mettre à jour `README.md` et `CLAUDE.md` (état d'avancement). Lancer toute la suite. Commit.

## Revue finale — points à vérifier

Double clic sur « Valider ma réservation » ; deux clients qui prennent les mêmes dates en même temps (verrou) ; ticket qui expire pendant la déclaration ;
minuit à Antananarivo (UTC+3) pour la date de début et le remboursement ; jours/nuits au changement de mois ; montant trafiqué dans la requête ;
client qui lit ou modifie la réservation d'un autre ; fuite de `supabase-js` ou de la clé `service_role` dans le build public.
