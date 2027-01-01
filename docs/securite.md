# Sécurité et mise en production

## Contrôles en place

**À chaque changement (GitHub Actions, `.github/workflows/ci.yml`)**

| Job | Vérifie | Quand |
|---|---|---|
| `qualite` (Lint, tests, build) | lint, tests avec couverture, build, absence de `supabase-js` et poids du JavaScript des pages publiques, `npm audit` dès « élevé » | toutes les branches |
| `base` (Base de données et parcours) | droits et règles SQL (pgTAP), parcours Playwright, politique de contenu | toutes les branches |
| `snyk` (Snyk) | dépendances et code, dès « élevé » | pull requests, `main`, chaque lundi |
| `sonar` (SonarQube) | qualité du code et quality gate | pull requests et `main` |

Dependabot propose chaque semaine les mises à jour npm et GitHub Actions. Les actions sont épinglées par empreinte de commit.

**Dans l'application**

- En-têtes générés au build (`scripts/lib/security-headers.mjs` → `dist/_headers`) : politique de contenu (CSP) sans script en ligne
  non autorisé, HSTS, anti-cadre, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- Base : sécurité au niveau des lignes (RLS) ; les écritures sensibles passent par des fonctions SQL réservées ; prix, acompte et
  disponibilité calculés côté serveur ; au plus 2 réservations non confirmées par compte.
- Fonctions Netlify : jeton de session exigé, demande limitée à 16 Ko, journal des erreurs sans donnée personnelle ni jeton.
- La clé `service_role` n'existe que dans l'environnement des fonctions Netlify.
- Redirection après connexion limitée aux adresses du site ; messages d'erreur en français, sans détail technique.

## Exceptions d'audit

Aucune : `npm audit` ne signale aucune vulnérabilité (1er janvier 2027).

Un réglage particulier : `.npmrc` garde `legacy-peer-deps=true`, car `vite-imagetools` 12 déclare Vite 8 (le projet est en Vite 7).

## À faire par le propriétaire

**GitHub et services d'analyse**

1. Secrets du dépôt (*Settings → Secrets and variables → Actions*) : `SNYK_TOKEN` et `SONAR_TOKEN`.
2. SonarQube Cloud : désactiver « Automatic Analysis » (sinon l'analyse de la CI échoue).
3. Snyk : activer « Snyk Code » dans les réglages de l'organisation (sinon l'étape « Code » échoue).
4. Après la première exécution, protéger `main` en exigeant les quatre jobs. Netlify construit `main` sans attendre la CI : cette
   protection est ce qui empêche un code rouge d'arriver en ligne.

La quality gate par défaut exige 80 % de couverture sur le **nouveau** code ; la couverture actuelle du projet est d'environ 66 %.
La première pull request peut donc être refusée par SonarQube : ajouter des tests, ou choisir une autre quality gate.

**Netlify** (*Site configuration → Environment variables*)

- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publiques) : utilisées au build, y compris pour la politique de contenu.
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (secrètes) : utilisées par les fonctions de réservation.

**Supabase en ligne**

- Appliquer les migrations (`npx supabase db push`) **avant** de mettre le nouveau code en ligne : la page Stocks a besoin de
  `20270102000001_stock_overview.sql`. Lire d'abord l'avertissement du README sur la migration qui supprime les tables de contenu.
- *Authentication* : longueur minimale du mot de passe 10, confirmation par e-mail, activer « Secure password change ».

## Au changement de nom de domaine

1. `SITE_URL` dans `src/data/site.js` (seul endroit du code).
2. Netlify : ajouter le domaine, rediriger l'ancienne adresse.
3. Supabase → *Authentication → URL Configuration* : *Site URL* et *Redirect URLs* (`/connexion`, `/admin/connexion`).
4. Google Cloud (client OAuth) : origines autorisées.
5. SMTP, puis Google Search Console. Détail dans le README.

## Recommandations non traitées (hors périmètre)

- Double authentification pour le compte administrateur.
- Limitation de débit propre aux fonctions de réservation (aujourd'hui : celle de Supabase et la limite de 2 réservations par compte ;
  une personne créant plusieurs comptes peut encore retenir des dates).
- Confirmation avant « Refuser » et « Annuler la réservation » dans l'administration.
- Surveillance des erreurs en production (les erreurs des fonctions ne se voient que dans le journal Netlify).
- Montées de version Tailwind 4 et Vite 8 (retirer alors `legacy-peer-deps`).
