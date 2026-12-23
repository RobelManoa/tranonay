// Supprime les deux comptes jetables. La base reste réinitialisée.
// Ne fait jamais échouer la série : en cas de problème, les comptes disparaîtront au prochain `db:reset` (début du prochain run).
import { adminApi, localStack } from './helpers.js'

export default async function globalTeardown() {
  const ids = [process.env.E2E_ADMIN_ID, process.env.E2E_CLIENT_ID].filter(Boolean)
  if (ids.length === 0) return
  try {
    const stack = localStack()
    for (const id of ids) {
      await adminApi(stack, `/auth/v1/admin/users/${id}`, { method: 'DELETE' })
    }
  } catch (error) {
    console.warn(`Nettoyage des comptes de test incomplet (${error.message.split('\n')[0]}) : ils seront supprimés au prochain « npm run db:reset ».`)
  }
}
