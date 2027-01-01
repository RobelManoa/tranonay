/**
 * vite-react-ssg pose sur chaque route un `loader` qui relit les données pré-calculées. react-router 7 attend alors son
 * exécution avant d'afficher : le HTML pré-rendu n'est pas repris et la page apparaît en double. Le site n'a aucun
 * `loader` de données ; si l'un est ajouté un jour, il faudra revoir cette fonction (e2e/hydratation.spec.js veille).
 */
export function withoutLoaders(routes) {
  return routes.map(({ children, ...route }) => {
    delete route.loader // `route` est déjà une copie
    return children ? { ...route, children: withoutLoaders(children) } : route
  })
}
