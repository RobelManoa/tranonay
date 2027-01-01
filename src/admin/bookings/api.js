import { getSupabase } from '../../lib/supabase.js'
import { fetchAll } from '../../lib/fetch-all.js'
import { dbErrorMessage, unwrap } from '../db-error.js'

const NETWORK = 'Connexion impossible. Vérifiez votre connexion internet puis réessayez.'
const GENERIC = 'Une erreur est survenue. Réessayez dans un instant.'

/** 0341234567 → 261341234567 (lien WhatsApp). */
export function phoneToWhatsapp(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '')
  return /^0\d{9}$/.test(digits) ? `261${digits.slice(1)}` : ''
}

const textOrNull = (value) => (String(value ?? '').trim() === '' ? null : String(value).trim())

export const TABS = [
  { id: 'verify', label: 'À vérifier' },
  { id: 'waiting', label: 'En attente de transfert' },
  { id: 'cancellations', label: 'Annulations à traiter' },
  { id: 'confirmed', label: 'Confirmées' },
  { id: 'other', label: 'Autres' },
]

const PAGE_SIZE = 50
const LIST_COLUMNS = 'id, ticket_number, status, declared_at, contact_name, formula, start_date, end_date, total, deposit_amount'

export function createBookingsAdminApi(supabase, { fetchFn = (...args) => fetch(...args) } = {}) {
  const rpc = async (name, args) => unwrap(await supabase.rpc(name, args))

  return {
    refresh: () => rpc('refresh_bookings'),

    async pendingCount() {
      const { count, error } = await supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'transfer_declared')
      if (error) throw new Error(dbErrorMessage(error))
      return count ?? 0
    },

    /** Réservations d'un onglet, ou résultat d'une recherche par ticket (`CLT-004` ou `4`). */
    async list({ tab = 'verify', search = '', page = 0 } = {}) {
      let query = supabase.from('bookings').select(LIST_COLUMNS)
      const ticket = Number(/(\d+)\s*$/.exec(String(search))?.[1])
      if (String(search).trim() !== '' && Number.isInteger(ticket)) {
        query = query.eq('ticket_number', ticket)
      } else if (tab === 'verify') query = query.eq('status', 'transfer_declared').order('declared_at', { ascending: true })
      else if (tab === 'waiting') query = query.eq('status', 'awaiting_transfer')
      else if (tab === 'cancellations') query = query.not('cancel_requested_at', 'is', null).eq('status', 'confirmed')
      else if (tab === 'confirmed') query = query.eq('status', 'confirmed')
      else query = query.in('status', ['expired', 'refused', 'cancelled'])
      const first = page * PAGE_SIZE
      // Une ligne de plus que la page : elle dit seulement s'il y a une suite.
      const rows = unwrap(await query.order('created_at', { ascending: false }).order('id').range(first, first + PAGE_SIZE)) ?? []
      return { rows: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE }
    },

    async get(id) {
      const booking = unwrap(await supabase.from('bookings').select('*').eq('id', id).maybeSingle())
      if (!booking) throw new Error('Réservation introuvable.')
      const events = unwrap(await supabase.from('booking_events').select('*').eq('booking_id', id).order('at', { ascending: true })) ?? []
      return { booking, events }
    },

    async confirm(id, amountReceived, ref) {
      await rpc('confirm_booking', { p_id: id, p_amount_received: amountReceived, p_ref: textOrNull(ref) })
    },
    async refuse(id, message) {
      await rpc('refuse_booking', { p_id: id, p_message: textOrNull(message) })
    },
    async cancel(id, refundFee, message) {
      await rpc('cancel_booking', { p_id: id, p_refund_fee: refundFee ?? 0, p_message: textOrNull(message) })
    },
    async markRefunded(id) {
      await rpc('mark_refunded', { p_id: id })
    },
    async saveNote(id, note) {
      await rpc('save_booking_note', { p_id: id, p_note: textOrNull(note) })
    },

    /** Déplace une réservation (le serveur recalcule le devis). */
    async reschedule(id, start, end) {
      const { data } = await supabase.auth.getSession()
      if (!data?.session) throw new Error('Votre session a expiré. Reconnectez-vous.')
      let response
      try {
        response = await fetchFn('/.netlify/functions/reschedule-booking', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
          body: JSON.stringify({ bookingId: id, start, end }),
        })
      } catch {
        throw new Error(NETWORK)
      }
      let body = null
      try {
        body = await response.json()
      } catch {
        // Réponse illisible : message générique.
      }
      if (!response.ok) throw new Error(typeof body?.error === 'string' ? body.error : GENERIC)
      return body.booking
    },

    /** Réservations qui bloquent des dates et chevauchent la période. */
    async listBlocking(from, to) {
      return unwrap(
        await fetchAll((first, last) =>
          supabase
            .from('bookings')
            .select('id, ticket_number, formula, start_date, end_date, status, slots, rooms, contact_name')
            .in('status', ['awaiting_transfer', 'transfer_declared', 'confirmed'])
            .lte('start_date', to)
            .gte('end_date', from)
            .order('start_date')
            .order('id')
            .range(first, last),
        ),
      )
    },
    async listBlocked(from, to) {
      return unwrap(
        await fetchAll((first, last) => supabase.from('blocked_dates').select('*').gte('day', from).lte('day', to).order('day').order('id').range(first, last)),
      )
    },
    async addBlocked({ day, scope, roomId, reason }) {
      unwrap(await supabase.from('blocked_dates').insert({ day, scope, room_id: scope === 'room' ? roomId : null, reason: textOrNull(reason) }))
    },
    async removeBlocked(id) {
      unwrap(await supabase.from('blocked_dates').delete().eq('id', id))
    },

    async getSettings() {
      return unwrap(await supabase.from('booking_settings').select('*').eq('id', 1).single())
    },
    async saveSettings(values) {
      unwrap(
        await supabase
          .from('booking_settings')
          .update({
            deposit_percent: Number(values.depositPercent),
            hold_minutes: Number(values.holdMinutes),
            mobile_money_number: textOrNull(String(values.mobileMoneyNumber ?? '').replace(/\D/g, '')),
            mobile_money_holder: textOrNull(values.mobileMoneyHolder),
            cancellation_policy: String(values.cancellationPolicy ?? '').trim(),
            receipt_company_name: textOrNull(values.receiptCompanyName),
            updated_at: new Date().toISOString(),
          })
          .eq('id', 1),
      )
    },
  }
}

let api = null
export function getBookingsAdminApi() {
  api ??= createBookingsAdminApi(getSupabase())
  return api
}
