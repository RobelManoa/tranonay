import Layout from './components/Layout.jsx'
import RouteError from './components/RouteError.jsx'

// Chaque page exporte `Component` ; elles sont pré-rendues en HTML au build.
export const routes = [
  {
    path: '/',
    Component: Layout,
    ErrorBoundary: RouteError,
    children: [
      { index: true, lazy: () => import('./pages/Home.jsx'), entry: 'src/pages/Home.jsx' },
      { path: 'salle-reception-evenements', lazy: () => import('./pages/Salle.jsx'), entry: 'src/pages/Salle.jsx' },
      { path: 'privatisation-piscine', lazy: () => import('./pages/Privatisation.jsx'), entry: 'src/pages/Privatisation.jsx' },
      { path: 'chambres', lazy: () => import('./pages/Chambres.jsx'), entry: 'src/pages/Chambres.jsx' },
      { path: 'tarifs-devis', lazy: () => import('./pages/Tarifs.jsx'), entry: 'src/pages/Tarifs.jsx' },
      { path: 'contact', lazy: () => import('./pages/Contact.jsx'), entry: 'src/pages/Contact.jsx' },
      { path: 'mentions-legales', lazy: () => import('./pages/Legal.jsx'), entry: 'src/pages/Legal.jsx' },
      { path: 'confidentialite', lazy: () => import('./pages/Privacy.jsx'), entry: 'src/pages/Privacy.jsx' },
      // Compte client : chargé à la demande (supabase-js reste hors des pages publiques), noindex, absent du sitemap.
      { path: 'connexion', lazy: () => import('./account/Connexion.jsx'), entry: 'src/account/Connexion.jsx' },
      // Réservation et espace client : chargés à la demande, noindex, absents du sitemap, non reliés aux pages publiques avant l'ouverture.
      { path: 'reserver', lazy: () => import('./booking/Reserver.jsx'), entry: 'src/booking/Reserver.jsx' },
      { path: 'mon-compte', lazy: () => import('./account/MonCompte.jsx'), entry: 'src/account/MonCompte.jsx' },
      // Ancienne adresse de la liste des réservations : même page que « Mon compte ».
      { path: 'mes-reservations', lazy: () => import('./account/MonCompte.jsx'), entry: 'src/account/MonCompte.jsx' },
      { path: 'mes-reservations/:ticket/recu', lazy: () => import('./booking/Recu.jsx'), entry: 'src/booking/Recu.jsx' },
      // /404 est pré-rendue (servie par Netlify pour les URL inconnues) ; * couvre la navigation côté client.
      { path: '404', lazy: () => import('./pages/NotFound.jsx'), entry: 'src/pages/NotFound.jsx' },
      { path: '*', lazy: () => import('./pages/NotFound.jsx') },
    ],
  },
  // Administration : chargée à la demande, jamais liée aux pages publiques (le client Supabase reste dans ces chunks).
  {
    path: 'admin',
    ErrorBoundary: RouteError,
    lazy: () => import('./admin/AdminLayout.jsx'),
    entry: 'src/admin/AdminLayout.jsx',
    children: [
      { index: true, lazy: () => import('./admin/pages/Accueil.jsx'), entry: 'src/admin/pages/Accueil.jsx' },
      { path: 'connexion', lazy: () => import('./admin/Login.jsx'), entry: 'src/admin/Login.jsx' },
      { path: 'reservations', lazy: () => import('./admin/pages/Reservations.jsx'), entry: 'src/admin/pages/Reservations.jsx' },
      { path: 'reservations/:id', lazy: () => import('./admin/pages/Reservation.jsx'), entry: 'src/admin/pages/Reservation.jsx' },
      { path: 'calendrier', lazy: () => import('./admin/pages/CalendrierAdmin.jsx'), entry: 'src/admin/pages/CalendrierAdmin.jsx' },
      { path: 'reglages', lazy: () => import('./admin/pages/Reglages.jsx'), entry: 'src/admin/pages/Reglages.jsx' },
      { path: 'comptes-du-jour', lazy: () => import('./admin/pages/ComptesDuJour.jsx'), entry: 'src/admin/pages/ComptesDuJour.jsx' },
      { path: 'stocks', lazy: () => import('./admin/pages/Stocks.jsx'), entry: 'src/admin/pages/Stocks.jsx' },
      { path: 'produits', lazy: () => import('./admin/pages/Produits.jsx'), entry: 'src/admin/pages/Produits.jsx' },
      { path: 'materiel', lazy: () => import('./admin/pages/Materiel.jsx'), entry: 'src/admin/pages/Materiel.jsx' },
      { path: 'materiel/emplacements', lazy: () => import('./admin/pages/Emplacements.jsx'), entry: 'src/admin/pages/Emplacements.jsx' },
      { path: 'materiel/:itemId', lazy: () => import('./admin/pages/MaterielFiche.jsx'), entry: 'src/admin/pages/MaterielFiche.jsx' },
    ],
  },
]
