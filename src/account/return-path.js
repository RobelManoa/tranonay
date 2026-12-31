/**
 * Chemin de retour après connexion : uniquement un chemin interne du site, jamais une adresse externe
 * (protection contre la redirection ouverte). Tout le reste mène à l'accueil.
 */
export function safeReturnPath(raw) {
  if (typeof raw !== 'string') return '/'
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/'
  // eslint-disable-next-line no-control-regex
  if (/[\\:\u0000-\u001f\u007f]/.test(raw)) return '/'
  return raw
}
