// Chargé avec `node --import` pendant le build : le pré-rendu s'exécute dans Node, hors des alias Vite.
// À retirer, avec scripts/lib/react-router-server.js, quand vite-react-ssg prendra en charge react-router 7.
import { registerHooks } from 'node:module'

const shim = new URL('./lib/react-router-server.js', import.meta.url).href

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'react-router-dom/server.js') return { url: shim, shortCircuit: true }
    return nextResolve(specifier, context)
  },
})
