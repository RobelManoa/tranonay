# Tranonay — application de réservation en ligne (design)

Date : 2026-12-21 · Statut : design discuté avec le propriétaire, spec à relire

Cette spec **remplace** les sections « Réservations (phase 2) » et « Comptes clients (phase 3) » de
`2026-10-29-tableau-de-bord-reservation-design.md`, ainsi que sa décision « pas de paiement en ligne » (l'acompte se paie
désormais par transfert Mobile Money, hors application, et se vérifie à la main). Elle **retire aussi l'édition de contenu**
du tableau de bord (textes, photos, tarifs, bouton Publier, historique et restauration) : le tableau de bord ne sert plus qu'à
gérer les réservations. Supabase (base, Auth, RLS) reste en vigueur.

## Objectif

Transformer le site vitrine en **petite application web de réservation** : le client consulte la vitrine et ses offres,
crée un compte, choisit ses dates sur un calendrier de disponibilités, voit le prix et l'acompte, **prend un ticket**
(`CLT-004`), envoie l'acompte par MVola en indiquant ce ticket, puis reçoit un reçu quand le propriétaire a vérifié le
transfert.

## Décisions validées

| Sujet | Décision |
|---|---|
| Site public | **La vitrine actuelle est conservée** (décision du 2026-12-23, après revue du site en ligne) : accueil, salle de réception, privatisation et piscine, chambres, tarifs et devis, contact, mentions légales, confidentialité, avec leurs adresses déjà référencées par Google. On y ajoute la connexion et la réservation ; **tous les boutons « Réserver » et « Devis » mènent à `/reserver`**. (Remplace la décision du 2026-12-21 « accueil court + redirections 301 ».) |
| Compte | **Obligatoire pour réserver.** E-mail + mot de passe avec **code OTP à 6 chiffres** envoyé par e-mail, ou **connexion Google**. Les offres restent visibles sans compte ; la connexion est demandée au clic sur **Réserver**. |
| Parcours | **L'offre d'abord, la date ensuite** (schéma du propriétaire, 2026-12-23) : trois offres (salle de réception, privatisation et piscine, chambre), chacune avec ses propres choix avant le calendrier. Détail dans « Parcours de réservation ». « Commander » et « réserver » désignent le même parcours. |
| Réservation | Une **plage de dates** (début → fin), disponibilité vérifiée sur calendrier, prix et acompte calculés automatiquement. |
| Acompte | **30 %** du total (réglable), arrondi à la centaine d'ariary supérieure. |
| Paiement | **Transfert MVola depuis le téléphone du client, hors application, par un code USSD statique** : `#111*1*2*2*<numéro MVola>*<montant>#` (voir « Paiement par code USSD »). Le client y entre ensuite le **ticket** (`CLT-004`) puis valide. Aucune API de paiement pour l'instant ; elle remplacera ce code quand les opérateurs l'accorderont. |
| Vérification | **Manuelle** : le propriétaire compare son SMS/historique MVola au ticket, puis valide dans le tableau de bord. Pas de confirmation automatique. |
| Retenue des dates | **2 heures** à partir de la prise du ticket. Dès que le client déclare avoir envoyé l'acompte, les dates restent retenues **jusqu'à la décision du propriétaire**. |
| Après validation | **Reçu d'acompte** (page imprimable + e-mail) et message de remerciement. |
| Tableau de bord | **Réservations uniquement** (décision du 2026-12-23). L'édition de contenu et la publication disparaissent. Les prix, chambres et textes deviennent des **données du code** (`content.seed.json`), modifiées avec un déploiement ; ils servent de **source unique** à l'accueil, au calcul du prix dans le navigateur et à la fonction serveur, pour qu'ils ne divergent jamais. Un seul administrateur. |
| Réception avec service interne | **Sur devis** pour l'instant : pas de prix ni de ticket en ligne ; l'écran propose un bouton **Demander un devis sur WhatsApp** (message prérempli : dates et nombre de personnes souhaités). Le tarif par personne sera défini plus tard avec le gérant, et le parcours en ligne complété à ce moment-là. |
| Simulateur de devis | Le simulateur actuel (« Estimer mon événement », page Tarifs) est **remplacé par la réservation** : ses règles de prix (`buildQuote`) deviennent l'étape « prix » du parcours. La page `/tarifs-devis` garde ses tarifs et remplace le simulateur par un bouton **Réserver**. Les boutons WhatsApp d'information (contact, pack couple) restent. |

**Hors périmètre** (plus tard, une fois l'application en service) : API de paiement MVola/Orange et confirmation
automatique, cartes de fidélité, analyses de données, plusieurs administrateurs, remboursements automatiques, SMS,
multilingue, transmission automatique des SMS
du propriétaire.

Contraintes conservées : Supabase + Netlify, stack existante (React, Vite, `vite-react-ssg`, Tailwind), charte graphique,
aucune donnée inventée, images < 2 Mo (`rules.md`), interface d'abord pensée pour le téléphone, français uniquement.

## Pages et navigation

| Adresse | Contenu | Accès |
|---|---|---|
| `/`, `/salle-reception-evenements`, `/privatisation-piscine`, `/chambres`, `/tarifs-devis`, `/contact` | **Vitrine conservée** telle quelle (textes, photos, SEO, JSON-LD) ; ses boutons « Réserver » et « Devis » mènent à `/reserver`. `/tarifs-devis` n'a plus de simulateur. | public |
| `/connexion` | Connexion, inscription (code OTP), « Continuer avec Google », mot de passe oublié. | public |
| `/reserver` | Parcours de réservation (calendrier, options, récapitulatif, ticket). | connecté |
| `/mes-reservations` | Liste des tickets, statut, rappel des instructions de transfert, reçu. | connecté |
| `/mentions-legales`, `/confidentialite` | Conservées ; la confidentialité est mise à jour (compte, e-mail, Google, téléphone, réservations). | public |
| `/admin/*` | Tableau de bord (existant) + écrans Réservations, Calendrier, Réglages de réservation. | administrateur |

**Aucune redirection 301 de page** : toutes les adresses déjà référencées restent valides. Seule l'ancre `/tarifs-devis#simulateur`
disparaît avec le simulateur ; les liens internes qui y mènent pointent vers `/reserver`. Le sitemap garde ses pages actuelles ; la
page 404 est conservée. `/connexion`, `/reserver`, `/mes-reservations` sont `noindex` et absentes du sitemap.
**Contenu éditable** : les textes et prix de la vitrine vivent dans le code (`content.seed.json`) ; un changement passe par un
déploiement (voir « Tableau de bord »).

## Comptes clients

- **Supabase Auth.** Inscription par e-mail + mot de passe : un **code à 6 chiffres** est envoyé, le compte n'est utilisable
  qu'après saisie du code. Connexion Google : l'e-mail est déjà vérifié par Google. Un même e-mail vérifié (Google et mot de passe)
  désigne le même compte.
- **Profil** : nom complet et téléphone (numéro malgache `03x xx xxx xx`), demandés à la première réservation et préremplis ensuite.
- **E-mails** : le service intégré de Supabase n'envoie qu'aux membres de l'équipe du projet ; il faut un **SMTP personnalisé**
  (Resend ou Brevo, offre gratuite) avec **le nom de domaine vérifié** (enregistrements SPF et DKIM). Sans cela, l'inscription
  par code ne fonctionne pas pour les clients (seule la connexion Google reste possible).
- **Situation actuelle (2026-12-23)** : pas de nom de domaine propre (`.com` pas encore obtenu) ; le site reste sur `netlify.app`,
  qui n'appartient pas au propriétaire et ne peut donc pas être vérifié pour l'envoi d'e-mails. Il n'y a **rien à développer
  soi-même** : c'est un service d'e-mails qu'il faut brancher, et il exige un domaine. D'ici là : la connexion Google fonctionne
  pour tous ; le **reçu reste lisible dans « Mes réservations »** et l'envoi du reçu par e-mail s'ajoute quand le domaine existe ;
  la connexion par code e-mail attend le domaine. Décision à prendre : acheter le domaine avant la phase 1 (recommandé), ou lancer
  d'abord avec Google seul.
- **Google** : identifiant OAuth créé dans la console Google Cloud, adresse de retour = celle de Supabase, domaine autorisé = le
  nom de domaine. Procédure ajoutée au README.
- Les inscriptions publiques de Supabase, fermées en phase 1, sont **rouvertes** (étape README à mettre à jour) ; la protection
  contre les faux comptes repose sur la vérification du code et la limite d'envoi de Supabase.

## Parcours de réservation

Ordre issu du schéma du propriétaire : le visiteur découvre les offres (accueil, sans compte), clique **Réserver**, se connecte
ou crée son compte, **choisit une offre**, répond aux **questions propres à cette offre**, choisit la **date**, puis vérifie
le récapitulatif.

1. **Offre** (trois cartes) :
   - **Salle de réception** → question **Prestataire : Interne ou Externe**. *Externe* = le client amène ses propres prestataires :
     il ne paie que la **salle** (150 000 Ar par jour). *Interne* = Tranonay s'occupe aussi du reste : le prix est **différent et
     dépend du nombre de personnes**, et il n'est pas encore fixé : le parcours s'arrête sur **Demander un devis sur WhatsApp**
     (pas de calendrier ni de ticket). Quand le tarif sera défini avec le gérant, ce chemin rejoindra le parcours normal.
   - **Privatisation et piscine** → aucune question avant la date (les créneaux journée / nuitée se choisissent à l'étape 3).
   - **Chambre sur place** → question **Salle de bain : commune ou individuelle**. Avec *commune*, seconde question **lits :
     un grand lit ou lit twin**. Avec *commune* et *un grand lit*, le client choisit entre **deux chambres de tailles différentes**
     (45 000 et 50 000 Ar). Avec *individuelle*, la chambre n'a qu'un grand lit : pas de seconde question. Toutes les chambres
     ont la télévision et la climatisation : la télévision n'est plus un critère de choix.
   - **Pack couple** : reste proposé **en option** de l'offre Chambre.
2. **Date** : calendrier (lecture seule des disponibilités) pour une plage `début → fin`. Les dates indisponibles **pour l'offre
   et la chambre choisies** sont grisées. Si le client force une date prise, ou si elle vient d'être prise, il voit
   « Date déjà prise » et reste sur le calendrier.
3. **Options** (date libre) : créneaux (journée, nuitée, les deux) pour la privatisation, nombre d'invités, pack couple (option de la
   chambre), repas (réception interne), type d'événement, message facultatif.
4. **Récapitulatif** : lignes de prix, **total**, **acompte (30 %)**, reste à payer sur place, politique d'annulation (texte du
   propriétaire, case à cocher d'acceptation), bouton **Valider ma réservation**.
5. **Ticket** : le serveur vérifie une dernière fois la disponibilité, recalcule le prix, crée la réservation, attribue le ticket
   `CLT-004` et retient les dates. L'écran affiche : le ticket (bouton copier), le **montant exact de l'acompte**, le **numéro MVola**
   et le nom du titulaire du compte, le **code USSD déjà rempli avec le montant** (boutons **Composer le code** et **Copier**), la
   consigne « *Après le code, entrez CLT-004 quand le numéro de ticket est demandé, puis validez* », un **compte à rebours de 2 h**, et le
   bouton **J'ai envoyé l'acompte**.
6. **Déclaration** : le bouton passe la réservation à « transfert déclaré » ; l'écran dit « Nous vérifions votre transfert,
   vous recevrez votre reçu après validation ».
7. **Validation** par le propriétaire → réservation confirmée, reçu et e-mail.
8. Le client retrouve à tout moment ses tickets dans **Mes réservations** (y compris s'il ferme la page avant d'avoir payé).

**Chambres.** Les quatre chambres actuelles (une unité chacune, donc quatre chambres au total) restent quatre fiches, avec
chacune son prix. Les deux chambres à grand lit et salle de bain commune ont le même équipement (télévision, climatisation) mais
**des tailles différentes** : le client les voit comme deux choix distincts.

| Salle de bain | Lits | Chambre (prix par nuit) |
|---|---|---|
| Commune | Un grand lit | « Chambre double » 45 000 Ar ; seconde chambre, plus grande, 50 000 Ar |
| Commune | Lit twin | « Chambre twin » 55 000 Ar |
| Individuelle | Un grand lit | « Chambre double, toilette privée » 60 000 Ar |

Les fiches de contenu (`rooms`) gagnent deux attributs : `bathroom` (`commune` | `privee`) et `bed` (`grand` | `twin`) ; ils
pilotent les deux questions du parcours. Leurs noms, descriptions et équipements se corrigent dans l'écran Chambres de
l'administration (la fiche « double avec TV » du contenu actuel ne mentionne plus la différence TV, puisque toutes en ont une).

## Règles de prix et de dates

- Le **prix est calculé par le serveur** à partir des tarifs du code (jamais à partir d'un montant envoyé par le navigateur) puis figé
  dans la réservation (`quote`). Un changement de tarif ultérieur ne la modifie pas.
- Dates : `start_date`/`end_date` au format `AAAA-MM-JJ`. Privatisation et réception : plage **inclusive** (nombre de jours =
  `end − start + 1`). Réception : prestataire *externe* = prix de la salle × jours ; prestataire *interne* = sur devis (hors calcul en ligne). Chambres et pack couple : arrivée `start`, départ `end` (nuits = `end − start`, au moins 1). Début dans le
  futur ; plage maximale **30 jours**.
- Calcul (extension de `buildQuote`) : privatisation = prix du créneau × nombre de jours (journée, nuitée ou les deux) ; réception =
  prix par jour × jours ; chambres = prix × quantité × nuits ; pack couple = prix × nombre de packs × nuits ; repas = quantités
  saisies (une seule fois pour la réservation).
- **Créneaux** : `jour` (8h30-18h) et `nuit` (18h-9h). Privatisation journée occupe `jour`, nuitée occupe `nuit` ; **réception
  occupe `jour`** à chaque date. Privatisation et chambres sont indépendantes. Chambres : chaque type a `quantity` unités,
  comptées nuit par nuit ; un pack couple consomme une unité sur la capacité **totale**.
- **Bloquent des dates** : les réservations `awaiting_transfer` non expirées, `transfer_declared` et `confirmed`, plus les
  `blocked_dates`. Rien d'autre.
- Acompte = `total × pourcentage / 100`, arrondi à la centaine d'ariary supérieure (montant entier en Ar).

## Paiement par code USSD

- Le code se compose ainsi : `#111*1*2*2*` + numéro MVola du propriétaire (chiffres collés, sans espace) + `*` + montant de l'acompte
  en ariary (entier, sans séparateur) + `#`. Le numéro et le nom du titulaire (affiché au client pour qu'il vérifie le destinataire à
  l'écran MVola) sont des **réglages** (`booking_settings`), jamais écrits dans le code ni dans git.
- Le bouton **Composer le code** est un lien `tel:` (le `#` encodé en `%23`) ; sur les téléphones qui le refusent, le client utilise
  **Copier** puis colle le code dans le composeur.
- Après le code, le menu MVola demande le **numéro du ticket** (motif) puis la validation. L'enchaînement exact des menus n'est pas
  vérifiable depuis l'application : il se **teste à la main avant l'ouverture** avec un petit montant, et les consignes affichées
  se corrigent si le menu diffère.
- Le propriétaire retrouve le ticket dans le motif du transfert de son historique MVola ; c'est cette correspondance (ticket,
  montant) qu'il vérifie avant de valider.

## Cycle de vie d'un ticket

| Statut | Sens | Dates bloquées | Transitions |
|---|---|---|---|
| `awaiting_transfer` | ticket pris, transfert pas encore déclaré | oui, jusqu'à `hold_expires_at` (2 h) | → `transfer_declared`, `expired`, `cancelled` |
| `transfer_declared` | le client dit avoir envoyé l'acompte | oui, **sans limite** | → `confirmed`, `refused`, `cancelled` |
| `confirmed` | acompte vérifié et validé | oui | → `cancelled` |
| `expired` | 2 h écoulées sans déclaration | non | → `confirmed` (« Rétablir », seulement si les dates sont encore libres) |
| `refused`, `cancelled` | décisions du propriétaire | non | aucune |

- **Expiration sans tâche planifiée** : une réservation `awaiting_transfer` dont `hold_expires_at` est dépassé est ignorée par tous
  les calculs de disponibilité et marquée `expired` par la fonction `expire_holds()`, appelée à chaque création de ticket, lecture de
  disponibilités et ouverture d'écran d'administration.
- Un client dont le transfert arrive **après** l'expiration : le propriétaire voit le ticket expiré dans la recherche, clique
  **Rétablir** si les dates sont libres ; sinon il rembourse à la main (le tableau de bord enregistre la décision, il ne rembourse pas).
- **Limites anti-abus** : au plus **2 tickets ouverts** (`awaiting_transfer` ou `transfer_declared`) par client ; plage ≤ 30 jours ;
  les tickets déclarés depuis plus de 24 h sont signalés en tête de liste au propriétaire.

## Annulation et remboursement

**Règle (décidée le 2026-12-23)** : le client peut demander l'annulation et le remboursement de son acompte **au plus tard 2 jours
calendaires avant la date de début** (fuseau d'Antananarivo). Exemples : réservation le 20 → demande possible jusqu'au 18 inclus ;
réservation demain ou aujourd'hui → pas de remboursement. Une demande à temps est remboursée **moins les frais de transfert MVola** ;
une demande tardive n'est pas remboursée.

- **Ticket sans paiement** (`awaiting_transfer`) : le client peut l'annuler lui-même à tout moment (les dates sont libérées).
- **Réservation payée** (`confirmed`) : bouton **Demander l'annulation** dans « Mes réservations ». Le serveur fixe à cet instant
  `cancel_requested_at` et `refund_eligible` (calcul en jours ci-dessus, pas d'après l'horloge du navigateur) et le client voit tout de
  suite le résultat : « remboursement prévu, moins les frais MVola » ou « délai dépassé : pas de remboursement ». Il confirme ou renonce.
  Les dates restent bloquées **jusqu'à la décision du propriétaire**, qui annule dans l'administration.
- **Remboursement** : manuel, par MVola, sur le numéro qui a envoyé l'acompte. Le propriétaire saisit les frais retenus, le montant
  remboursé est calculé (`acompte reçu − frais`), puis il marque **Remboursé** une fois le transfert fait. Le tableau de bord
  enregistre la décision, il ne rembourse pas.
- **Annulation par Tranonay** (indisponibilité, erreur) : remboursement intégral de l'acompte, sans retenue.
- **Texte proposé pour « Politique d'annulation »** (modifiable dans les Réglages ; à faire relire par une personne qui connaît la
  réglementation locale, car je ne l'ai pas vérifiée) :
  > L'acompte (30 % du total) confirme votre réservation. Vous pouvez demander l'annulation et le remboursement de votre acompte
  > depuis « Mes réservations », au plus tard 2 jours avant la date de début (exemple : pour une réservation le 20, la demande doit
  > être faite au plus tard le 18). Si la demande est faite à temps, l'acompte est remboursé par MVola, moins les frais de transfert
  > MVola, sur le numéro qui a envoyé le paiement, dans un délai de 7 jours. Si la demande est faite moins de 2 jours avant la date de
  > début, ou si vous ne vous présentez pas, l'acompte n'est pas remboursé. Si Tranonay doit annuler votre réservation, l'acompte est
  > remboursé en totalité. Un ticket dont l'acompte n'est pas envoyé dans les 2 heures est libéré automatiquement.

## Modèle de données (ajouts)

- `bookings` : `id`, `ticket_number` (entier issu d'une séquence, **jamais réutilisé**, affiché `CLT-` + 3 chiffres minimum),
  `user_id` (obligatoire), `formula`, `provider` (`interne` | `externe`, réception seulement), `start_date`, `end_date`, `slots`, `guests`, `rooms` (jsonb id → quantité), `couple_packs`,
  `meals` (jsonb), `event_type`, `contact_name`, `contact_phone`, `message`, `quote` (jsonb), `total`, `deposit_percent`,
  `deposit_amount`, `idempotency_key` (unique par client), `status`, `hold_expires_at`, `declared_at`, `confirmed_at`, `amount_received`, `mobile_money_ref` (facultatif,
  saisi par le propriétaire), `status_message`, `internal_note`, `cancel_requested_at`, `refund_eligible`, `refund_fee`, `refund_amount`, `refunded_at`, `created_at`, `updated_at`.
- `booking_events` : journal **en ajout seul** (`booking_id`, `at`, `actor`, `from_status`, `to_status`, `note`).
- `blocked_dates` : `date`, `slots` ou `rooms` ou toute la journée, `reason`.
- `profiles` : `user_id`, `full_name`, `phone`.
- `booking_settings` (une seule ligne, **table à part**, hors du contenu du site) : `deposit_percent` (30),
  `hold_minutes` (120), `ticket_prefix` (`CLT`), `mobile_money_number`, `mobile_money_holder`, `cancellation_policy`,
  `receipt_company_name`, `receipt_nif`, `receipt_stat`, `receipt_address`, `notification_email`. Ces réglages se modifient dans
  l'administration et sont **lus en direct** (aucune publication), puisqu'ils conditionnent la réservation ; les clients connectés en lisent seulement les champs d'affichage
  (numéro et titulaire MVola, politique d'annulation, pourcentage), via une fonction dédiée.
- **Accès (RLS)** : le client lit **ses** réservations et son profil, et n'écrit directement rien dans `bookings`. Le propriétaire lit
  et modifie tout. Les disponibilités sont exposées par `get_availability(from, to)`, réservée aux connectés, **sans donnée personnelle**.

## Fonctions serveur

- **Netlify `create-booking`** (JWT du client) : valide les champs et plafonds, lit les tarifs embarqués dans la fonction (les mêmes
  données que le site), calcule le devis avec le même `buildQuote` que le navigateur, puis appelle la fonction SQL `create_booking` qui, dans **une
  transaction avec verrou** (`pg_advisory_xact_lock`), exécute `expire_holds()`, contrôle les conflits et la limite de tickets, insère
  la ligne et attribue le ticket. Elle utilise la clé `service_role`, **variable secrète Netlify réservée au serveur** : `create_booking`
  n'est exécutable que par ce rôle, pour qu'un client ne puisse pas lui passer un faux prix. (Le README disait de ne jamais mettre
  cette clé dans Netlify : il est corrigé en « jamais dans une variable publique, ni `VITE_…` »).
- **SQL `declare_transfer(booking_id)`** : appelable par le client, seulement sur sa propre réservation `awaiting_transfer`
  non expirée.
- **Netlify `confirm-booking`** (JWT administrateur) : appelle `confirm_booking(id, amount_received, mobile_money_ref)` (même verrou,
  recontrôle des conflits), puis envoie le reçu par e-mail. Si l'e-mail échoue, la réservation reste confirmée et l'écran
  d'administration affiche « e-mail non envoyé » avec un bouton de renvoi ; le reçu reste lisible dans le compte du client.
- **SQL `request_cancellation(booking_id)`** : appelable par le client sur sa propre réservation `confirmed` (annule directement un
  ticket `awaiting_transfer`) ; calcule `refund_eligible` côté serveur, jamais d'après le navigateur.
- **SQL `refuse_booking`, `cancel_booking(id, refund_fee)`, `restore_booking`, `mark_refunded(id)`** (administrateur) ; chacune écrit
  dans `booking_events`.
- **Netlify `reschedule-booking`** (JWT administrateur) : déplace une réservation `awaiting_transfer`, `transfer_declared` ou
  `confirmed` sur de nouvelles dates. Même verrou et même contrôle de conflits que `create_booking` ; le serveur **recalcule le
  devis** avec les tarifs du code et enregistre l'ancien et le nouveau total dans `booking_events`. L'acompte déjà reçu
  (`amount_received`) n'est pas modifié ; le reste à payer sur place est recalculé, et l'écran affiche l'écart pour que le
  propriétaire en informe le client.
- **Alerte au propriétaire** : e-mail à `notification_email` quand un transfert est déclaré (au mieux) ; le badge du tableau de bord est le
  canal principal.

## Administration (refonte : réservations uniquement)

L'administration garde la connexion actuelle (un seul administrateur) et sa coque d'écrans, mais son contenu devient la gestion des
réservations. **Retirés** : écrans Tarifs, Chambres, Textes, Photos, pages supprimées, bouton **Publier**, historique et
restauration, fonction Netlify `publish`, script `fetch-content`, tables `draft_content` et instantanés. Le contenu du site
vit dans `content.seed.json` (fichier du code). L'écran d'accueil de l'administration est la liste *À vérifier*.

- **Réservations** : onglets *À vérifier* (`transfer_declared`), *En attente de transfert*, *Annulations à traiter* (demandes des clients, avec « remboursement prévu » ou non), *Confirmées*, *Autres* ; recherche par
  ticket ; détail (client, dates, options, devis, acompte attendu) ; **Valider le paiement** (montant reçu, référence MVola
  facultative), **Refuser**, **Annuler**, **Rétablir**, **Modifier les dates**, note interne, lien « Répondre sur WhatsApp ». Badge du nombre de transferts
  à vérifier. Si le montant reçu est inférieur à l'acompte attendu, un avertissement demande confirmation avant de valider.
- **Calendrier** : vue mensuelle des réservations qui bloquent, création et suppression de blocages.
- **Réglages de réservation** : pourcentage d'acompte, durée de retenue, numéro et titulaire MVola, préfixe de ticket, politique
  d'annulation, mentions du reçu, e-mail d'alerte.

## Administration : stocks et finances

Le propriétaire veut aussi gérer dans l'administration **les stocks de boissons vendues** et **les sommes qui rentrent** (recettes ;
les dépenses et le bénéfice viendront plus tard). Ce sujet a **sa propre spec** : `2026-12-23-stocks-ventes-recettes-design.md`
(phases 4 et 5), pour ne pas retarder l'ouverture des réservations. Lien avec les réservations : les recettes lisent `amount_received`
(acompte), `refund_amount` (remboursement) et un nouveau **solde encaissé** (`balance_amount`, `balance_collected_at`, `balance_method`),
posé par le bouton **Solde encaissé** de l'écran Réservation confirmée.

## Reçu et messages

- **Reçu d'acompte** (et non facture) : numéro = ticket, date de validation, client, détail du devis, acompte reçu, reste à payer sur
  place, mentions du propriétaire (nom, NIF, STAT, adresse si renseignés). Page imprimable `/mes-reservations/<ticket>/recu`
  (le client enregistre en PDF depuis son navigateur), visible seulement par son propriétaire.
- **E-mail de confirmation** : remerciement + reçu dans le corps du message + rappel des dates et de l'adresse. Envoyé par l'API du
  service d'e-mails (même service que les codes OTP).

## Erreurs et cas limites

- Dates prises entre l'affichage du calendrier et la validation : la fonction refuse, l'écran dit quelles dates ont été prises et
  ramène au calendrier, sans perte des options choisies.
- Fermeture de la page après avoir pris le ticket : tout se retrouve dans « Mes réservations ».
- Supabase ou Netlify injoignable : message clair en français et bouton « Réessayer » ; aucune réservation partielle (la transaction
  annule tout).
- Appui double sur « Valider ma réservation » : sans effet supplémentaire (clé d'idempotence envoyée par le navigateur ; une seule ligne créée).
- Numéro MVola ou nom du titulaire non renseignés : la réservation est **désactivée** côté client (« Réservations bientôt ouvertes »)
  plutôt que d'afficher un ticket sans consigne de paiement.

## Tests

- **Vitest** : `buildQuote` sur plages de dates (jours, nuits, packs, repas, bornes), acompte et arrondi, format du ticket,
  transitions de statut, calcul des disponibilités.
- **pgTAP** : un client ne lit que ses réservations et ne peut rien écrire directement ; `create_booking` (conflits, 2 tickets
  maximum, plages invalides, retenue de 2 h) ; `expire_holds` ; `declare_transfer` ; `confirm_booking` (verrou, conflit, rétablissement) ;
  journal en ajout seul ; `get_availability` sans donnée personnelle ; fonctions réservées au bon rôle.
- **Playwright** (base locale, e-mails lus dans la boîte de test de Supabase) : inscription avec code, réservation jusqu'au ticket,
  déclaration, validation par l'administrateur, reçu visible. La connexion Google se teste à la main.
- Le build prouve que le contenu public (accueil) reste pré-rendu et que `supabase-js` n'entre pas dans le chunk de l'accueil.

## Phasage

Chaque phase est livrable seule et a son plan.

1. **Comptes clients et contenu dans le code** : vitrine alimentée par `content.seed.json` (sans publication, rendu identique), pages
   `/connexion` (code OTP, Google) et profil, SMTP, mise à jour de la confidentialité. **Retrait de l'édition de contenu** : écrans,
   fonction `publish`, `fetch-content`, migration qui supprime les tables de brouillon et d'instantanés (après une sauvegarde de
   l'export du contenu actuel). *Livrable : la vitrine est inchangée pour les visiteurs ; la connexion existe mais n'est pas encore
   reliée aux boutons (le simulateur et les boutons WhatsApp restent en place, pour ne rien perdre).*
2. **Moteur de réservation** : tables, fonctions SQL et Netlify, calendrier, parcours client jusqu'au ticket, déclaration, retenue
   de 2 h, Mes réservations. *Non relié publiquement tant que la phase 3 n'est pas livrée.*
3. **Validation, reçu, réglages** : écrans Réservations, Calendrier, Réglages ; validation, reçu, e-mails ; **ouverture publique** : les
   boutons « Réserver » et « Devis » de la vitrine mènent à `/reserver` et le simulateur de la page Tarifs est retiré.
4. **Stocks et ventes de boissons**, 5. **Recettes** : spec `2026-12-23-stocks-ventes-recettes-design.md`, plans à part.
6. **Plus tard** : API MVola/Orange (confirmation automatique), dépenses et bénéfices, fidélité, analyses.

## Questions ouvertes (à fournir avant la phase 3)

- Mentions du reçu (nom de l'entreprise, NIF, STAT) ; validation du texte d'annulation proposé (notamment le délai de remboursement de
  7 jours, hypothèse) ; test à la main du code USSD avec un petit montant.
- Nom de domaine exact, service d'e-mails choisi (Resend ou Brevo) et adresse d'envoi (par exemple `reservation@<domaine>`).
- Création de l'identifiant Google OAuth (guidée dans le README).
- **Réception avec prestataire interne** : les 150 000 Ar par jour sont la salle seule (prestataire externe). Le tarif du service
  interne (par personne, plats, ce qui est compris) sera défini avec le gérant ; **en attendant : sur devis par WhatsApp**.
- Le pack couple reste une option de la Chambre ; il se facture par nuit (hypothèse à confirmer).
