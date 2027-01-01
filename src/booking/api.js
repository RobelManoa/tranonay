import { dbErrorMessage, unwrap } from '../admin/db-error.js'
import { fetchAll } from '../lib/fetch-all.js'
import { getSupabase } from '../lib/supabase.js'

const NETWORK = 'Connexion impossible. Vérifiez votre connexion internet puis réessayez.'
const GENERIC = 'Une erreur est survenue. Réessayez dans un instant.'
const NO_SESSION = 'Votre session a expiré. Reconnectez-vous.'

export const normalizePhone = (value) => String(value ?? '').replace(/[\s.-]/g, '')

/** Message d'erreur (français) si le nom ou le téléphone est invalide, sinon null. */
export function validateProfile({ fullName, phone }) {
  const name = String(fullName ?? '').trim()
  if (name.length < 2 || name.length > 100) return 'Indiquez votre nom complet.'
  if (!/^03[2-9][0-9]{7}$/.test(normalizePhone(phone))) return 'Indiquez un numéro malgache valide (03x xx xxx xx).'
  return null
}

/** Accès aux réservations du client connecté. `fetchFn` : injecté dans les tests. */
export function createBookingApi(supabase, { fetchFn = (...args) => fetch(...args) } = {}) {
  const rpc = async (name, args) => unwrap(await supabase.rpc(name, args))

  async function userAndToken() {
    const { data } = await supabase.auth.getSession()
    if (!data?.session) throw new Error(NO_SESSION)
    return { user: data.session.user, token: data.session.access_token }
  }

  return {
    getInfo: () => rpc('get_booking_info'),

    async getEmail() {
      const { user } = await userAndToken()
      return user.email ?? ''
    },

    async getAvailability(from, to) {
      return unwrap(
        await fetchAll((first, last) => supabase.rpc('get_availability', { p_from: from, p_to: to }).order('day').order('resource').range(first, last)),
      )
    },

    /** @returns {Promise<{ fullName: string, phone: string } | null>} */
    async loadProfile() {
      const { user } = await userAndToken()
      const row = unwrap(await supabase.from('profiles').select('full_name, phone').eq('user_id', user.id).maybeSingle())
      return row ? { fullName: row.full_name, phone: row.phone } : null
    },

    async saveProfile({ fullName, phone }) {
      const problem = validateProfile({ fullName, phone })
      if (problem) throw new Error(problem)
      const { user } = await userAndToken()
      unwrap(await supabase.from('profiles').upsert({ user_id: user.id, full_name: String(fullName).trim(), phone: normalizePhone(phone) }, { onConflict: 'user_id' }))
    },

    /** Prend un ticket (le serveur recalcule le prix). Lève une erreur française ; `days` liste les jours déjà pris. */
    async createBooking(request) {
      const { token } = await userAndToken()
      let response
      try {
        response = await fetchFn('/.netlify/functions/create-booking', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(request),
        })
      } catch {
        throw new Error(NETWORK)
      }
      let body = null
      try {
        body = await response.json()
      } catch {
        // Réponse illisible : message générique ci-dessous.
      }
      if (!response.ok) throw Object.assign(new Error(typeof body?.error === 'string' ? body.error : GENERIC), body?.days ? { days: body.days } : {})
      return body.booking
    },

    async listMyBookings() {
      return unwrap(
        await fetchAll((first, last) => supabase.from('my_bookings').select('*').order('created_at', { ascending: false }).order('id').range(first, last)),
      )
    },

    async declareTransfer(bookingId) {
      await rpc('declare_transfer', { p_booking_id: bookingId })
    },
    cancellationPreview: (bookingId) => rpc('cancellation_preview', { p_booking_id: bookingId }),
    requestCancellation: (bookingId) => rpc('request_cancellation', { p_booking_id: bookingId }),
  }
}

let api = null
export function getBookingApi() {
  api ??= createBookingApi(getSupabase())
  return api
}

export { dbErrorMessage }
