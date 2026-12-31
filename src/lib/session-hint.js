import { useSyncExternalStore } from 'react'

/**
 * Indice « une session est enregistrée dans ce navigateur » : lit seulement le stockage local, sans charger `supabase-js`
 * (les pages publiques ne doivent jamais l'embarquer). Ce n'est qu'un indice pour l'affichage : la page « Mon compte »
 * vérifie la vraie session et renvoie vers la connexion si elle a expiré.
 */
export function hasSessionHint() {
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key && /^sb-.+-auth-token$/.test(key) && localStorage.getItem(key)) return true
    }
  } catch {
    // Stockage inaccessible (navigation privée stricte) : on considère le visiteur comme non connecté.
  }
  return false
}

const subscribe = (callback) => {
  window.addEventListener('storage', callback)
  return () => window.removeEventListener('storage', callback)
}

/** `false` au pré-rendu et à l'hydratation, puis l'état réel du navigateur. */
export const useSessionHint = () => useSyncExternalStore(subscribe, hasSessionHint, () => false)
