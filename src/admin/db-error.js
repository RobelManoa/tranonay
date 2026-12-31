const GENERIC = 'Une erreur est survenue. Réessayez dans un instant.'
const NETWORK = 'Connexion impossible. Vérifiez votre connexion internet puis réessayez.'
const SESSION = "Votre session a expiré ou n'est plus autorisée. Reconnectez-vous."

const isNetworkError = (error) =>
  error instanceof TypeError ||
  error?.name === 'AuthRetryableFetchError' ||
  /failed to fetch|load failed|networkerror|network request failed/i.test(String(error?.message ?? ''))

/**
 * Message en français pour une erreur de la base. Seuls les messages des règles métier (P0001, écrits en français
 * dans les fonctions SQL) sont relayés tels quels ; tout le reste est traduit ou remplacé par un message générique.
 */
export function dbErrorMessage(error) {
  if (!error) return GENERIC
  if (error.code === 'P0001') return String(error.message)
  if (isNetworkError(error)) return NETWORK
  if (error.code === '42501' || error.code === 'PGRST301' || error.status === 401 || error.status === 403) return SESSION
  if (error.code === '23505') return 'Ce nom existe déjà.'
  return GENERIC
}

/** Renvoie les données d'une réponse Supabase ou lève une erreur au message français. */
export function unwrap({ data, error }) {
  if (error) throw new Error(dbErrorMessage(error))
  return data
}
