// Supprime les deux comptes jetables. La base reste réinitialisée.
// Ne fait jamais échouer la série : en cas de problème, les comptes disparaîtront au prochain `db:reset` (début du prochain run).
// Un compte qui a des réservations ne peut pas être supprimé (les réservations sont conservées volontairement, `on delete restrict`) :
// ce refus est normal et reste silencieux.
import { adminApi, localStack } from './helpers.js'

export default async function globalTeardown() {
  const ids = [process.env.E2E_ADMIN_ID, process.env.E2E_CLIENT_ID].filter(Boolean)
  if (ids.length === 0) return
  let stack
  try {
    stack = localStack()
  } catch (error) {
    console.warn(`Nettoyage des comptes de test impossible (${error.message.split('\n')[0]}).`)
    return
  }
  for (const id of ids) {
    try {
      await adminApi(stack, `/auth/v1/admin/users/${id}`, { method: 'DELETE' })
    } catch {
      // Compte conservé (réservations liées) ou pile arrêtée : supprimé au prochain `db:reset`.
    }
  }
}
