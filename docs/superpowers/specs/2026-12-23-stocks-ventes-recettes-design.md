# Tranonay — stocks, ventes de boissons et recettes (design)

Date : 2026-12-23 (révisé le même jour : saisie journalière manuelle) · Statut : design discuté avec le propriétaire, spec à relire

Complète `2026-12-21-application-reservation-design.md` (phases 4 et 5 de son phasage). L'administration reste réservée au propriétaire
(un seul compte). Supabase et Netlify, pile existante, interface d'abord pensée pour le téléphone, français uniquement.

## Objectif

Suivre **les boissons vendues sur place** (stock, ventes, alertes) pour décider facilement quoi racheter et quand, et suivre **les
sommes qui rentrent** (recettes) : acomptes, soldes de réservation, ventes de boissons, autres recettes. Les **dépenses** et donc le
**bénéfice ou la perte** sont reportés à une phase ultérieure.

## Décisions validées

| Sujet | Décision |
|---|---|
| Produits suivis | Les **boissons vendues** (plusieurs types). Pas de matériel, linge ni produits d'entretien pour l'instant. |
| Saisie des ventes | **Les ventes ne se font pas dans l'application** (pas de caisse). L'administrateur **saisit les comptes du jour à la main**, quand il le souhaite (le soir, ou plus tard, pour n'importe quelle date) : quantités vendues par boisson. Le stock baisse et la recette s'en déduit. |
| Utilisateur | **Propriétaire seul.** Pas de compte gérant. |
| Recettes d'une réservation | **Acompte** (compté à la validation du paiement) **puis solde** (compté au clic « Solde encaissé » le jour du séjour). |
| Recettes comptées | Acomptes, soldes, boissons (quantités saisies × prix), **autres recettes** saisies à la main, moins les **remboursements**. |
| Hors périmètre | Caisse et ventes en direct, dépenses, prix d'achat, bénéfice et perte, fournisseurs, codes-barres, plusieurs comptes, export, ventes de repas détaillées, moyen de paiement des boissons. |

Les montants sont des **entiers en ariary**. Les jours suivent le **fuseau d'Antananarivo**.

## Données

- `products` : `id`, `name`, `category` (texte libre : bières, sodas, eau, etc.), `unit` (bouteille, canette, verre…), `sell_price`,
  `low_stock_threshold`, `active`, `position`. **Pas de quantité stockée** : elle se déduit des mouvements.
- `stock_movements` : journal **en ajout seul**. `product_id`, `kind` (`restock` | `sale` | `loss` | `count`), `quantity` (entier **signé** :
  + entrée, − sortie), `day` (date concernée, pas forcément celle de la saisie), `note`, `created_at`. **Stock actuel = somme des quantités.**
  - `restock` : réception de marchandise. `loss` : casse, vol, périmé. `count` : inventaire ; la quantité saisie est le stock
    **constaté** et le mouvement enregistre l'écart (constaté − théorique). `sale` : écart de ventes d'un jour (voir ci-dessous).
- `sales_days` : `day` (date, **unique**), `note`, `updated_at`. `sales_day_items` : `day`, `product_id`, `quantity`, `unit_price`
  (**prix figé**), `line_total`. Une journée = un enregistrement, **modifiable après coup**.
- `other_income` : `id`, `received_at`, `label`, `amount`, `payment_method`, `note` (par exemple entrée piscine d'un visiteur de passage).
- `bookings` (ajouts) : `balance_amount`, `balance_collected_at`, `balance_method`.
- **Vue `revenue_entries`** (lecture seule) : une ligne par recette ou remboursement : `at`, `source` (`acompte` | `solde` | `boissons` |
  `autre` | `remboursement`), `amount` (négatif pour un remboursement), `payment_method` (vide pour les boissons), `booking_id`,
  `day` ou `other_income_id`.
  - acompte : `amount_received` à `confirmed_at` ; solde : `balance_amount` à `balance_collected_at` ; boissons : somme des `line_total` de chaque
    `sales_days` à son `day` ; remboursement : `−refund_amount` à `refunded_at`.
  - Un acompte **conservé** (annulation tardive) reste une recette ; une réservation annulée **avec remboursement** garde son acompte et son
    remboursement, dont la somme est la retenue (frais MVola).
- **Accès (RLS)** : tout est réservé à l'administrateur. `stock_movements` n'est jamais écrit directement : seulement par les fonctions
  ci-dessous.

## Fonctions SQL (administrateur)

- `save_sales_day(day, items)` : **une transaction** qui verrouille les produits concernés, remplace les lignes de la journée, et écrit
  dans `stock_movements` **seulement l'écart** avec l'enregistrement précédent (un mouvement `sale` signé par produit modifié). Enregistrer deux
  fois la même journée ne change rien : l'opération est idempotente. Une ligne dont la quantité est inchangée **garde son prix figé** ; une ligne
  nouvelle ou modifiée prend le prix de vente actuel lu dans `products`. Une quantité 0 retire la ligne. Une journée enregistrée sans aucune
  ligne compte comme **journée saisie à zéro**. Si le stock devient négatif, la saisie est **acceptée** (les ventes ont eu lieu) et le produit est
  signalé « stock à vérifier ». Jour dans le futur : refusé.
- `receive_stock(product_id, quantity, day, note)`, `record_loss(product_id, quantity, day, note)`, `record_count(product_id, counted_quantity, note)`.
- `record_other_income(...)`, et pour les réservations `collect_balance(booking_id, amount, method)` (sur une réservation `confirmed`,
  une seule fois ; montant proposé = total − acompte reçu, modifiable).

## Écrans de l'administration

- **Comptes du jour** : choix de la date (par défaut aujourd'hui, les dates passées sont permises) ; liste des boissons actives, chacune avec
  un champ « quantité vendue » (pavé numérique, boutons + et −) ; ligne de total de la journée ; **Enregistrer la journée**. Si la date
  a déjà été saisie, les quantités sont préremplies et la modification est signalée. Les produits dont le stock deviendrait négatif sont
  marqués avant l'enregistrement.
- **Stocks** (aide à la décision) : tableau produit, stock actuel, seuil, ventes des 7 et 30 derniers jours, **jours de stock restants**
  (stock ÷ ventes moyennes **par jour saisi** sur 30 jours ; « — » sans historique) ; pastille **À racheter** quand le stock est sous le seuil ou
  inférieur à 7 jours de ventes ; **meilleures ventes** de la période ; bandeau **« Dernière saisie le … · N jours sans saisie »** quand des
  jours manquent. Actions : **Réception**, **Perte ou casse**, **Inventaire**.
- **Produits** : ajouter, modifier (nom, catégorie, unité, prix de vente, seuil), désactiver (un produit vendu ne se supprime pas).
- **Recettes** : période (jour, semaine, mois, année), **total net**, répartition par source (et par moyen de paiement pour acomptes, soldes et
  autres recettes), courbe par jour ou par mois, liste détaillée avec lien vers la réservation ou la journée. Bouton **Autre recette**. Mention
  « jours non saisis » pour que le total des boissons ne soit pas pris pour complet quand des jours manquent.
- **Réservation confirmée** (écran existant) : bouton **Solde encaissé**.

## Erreurs et cas limites

- Quantité négative, décimale ou vide : refusée avec un message. Hors connexion : message clair et « Réessayer », aucune journée partielle.
- Changement de prix de vente : n'affecte pas les journées déjà enregistrées (prix figé dans la ligne).
- Produit désactivé : absent de l'écran Comptes du jour pour les nouvelles journées, conservé dans les journées passées et les statistiques.
- Inventaire en désaccord avec le théorique : l'écart est affiché (« il manquait 3 bouteilles ») avant de valider, et conservé dans le journal.
- Saisie en retard : l'écran Stocks recalcule à partir des mouvements ; le stock « du moment » est donc faux tant que les jours manquent, d'où
  le bandeau de jours sans saisie.
- Remboursement partiel ou frais MVola : la vue des recettes reprend `refund_amount` de la réservation, sans saisie séparée.

## Tests

- **pgTAP** : stock = somme des mouvements ; `save_sales_day` (première saisie, modification d'une journée → seul l'écart est écrit, deux
  enregistrements identiques ne changent rien, prix figé conservé pour une ligne inchangée, prix actuel pour une ligne modifiée, quantité 0
  retire la ligne, journée future refusée, atomicité) ; journal en ajout seul ; seul l'administrateur lit et écrit ; `revenue_entries`
  (acompte, solde, boissons, remboursement négatif) ; `collect_balance` une seule fois.
- **Vitest** : jours de stock restants par jour saisi (sans historique, historique court, trous de saisie, ventes nulles), pastille « À racheter »,
  comptage des jours sans saisie, totaux par période et découpage par jour dans le fuseau d'Antananarivo.
- **Playwright** : saisir la journée d'hier avec deux boissons, voir le stock baisser, corriger les quantités, voir le stock se rectifier ;
  encaisser un solde et le retrouver dans les recettes.

## Phasage

Chaque phase a son plan. Elles viennent après l'ouverture des réservations (phases 1 à 3 de l'autre spec).

4. **Stocks et comptes du jour** : produits, mouvements, écran Comptes du jour, écran Stocks avec alertes et meilleures ventes. Indépendante des réservations.
5. **Recettes** : `collect_balance`, `other_income`, vue `revenue_entries`, écran Recettes. Dépend des phases 3 (réservations validées et
   remboursements) et 4 (comptes du jour).
6. **Plus tard** : dépenses, prix d'achat, **bénéfices et pertes**, export, compte gérant à droits limités.

## Questions ouvertes

- La liste des boissons avec leurs unités et prix de vente, et les quantités de départ (stock initial saisi comme premier `count`).
- Seuil d'alerte par produit (hypothèse : 6 unités ; modifiable produit par produit).
