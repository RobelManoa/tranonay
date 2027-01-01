/**
 * Page affichée quand une route échoue (fichier introuvable après un déploiement, réseau coupé, erreur d'affichage).
 * Aucun détail technique n'est montré au visiteur. Liens et rechargement classiques : ils repartent d'une page neuve.
 */
export default function RouteError() {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-16 text-center">
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Cette page n’a pas pu s’afficher</h1>
      <p className="text-slate-700">Vérifiez votre connexion internet, puis rechargez la page. Le site vient peut-être d’être mis à jour.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" className="btn-primary touch-target" onClick={() => window.location.reload()}>
          Recharger la page
        </button>
        <a className="btn-outline touch-target" href="/">
          Retour à l’accueil
        </a>
      </div>
    </main>
  )
}
