import { describe, expect, it, vi } from 'vitest'
import { fakeSupabase } from '../fake-supabase.js'
import { createBookingsAdminApi, phoneToWhatsapp } from './api.js'

const withSession = (supabase) => ({ ...supabase, auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-admin' } } }) } })
const opsOf = (supabase, table) => supabase.calls.find((c) => c.table === table).ops

describe('phoneToWhatsapp', () => {
  it('convertit un numéro malgache en numéro international', () => {
    expect(phoneToWhatsapp('0341234567')).toBe('261341234567')
    expect(phoneToWhatsapp('034 12 345 67')).toBe('261341234567')
    expect(phoneToWhatsapp('')).toBe('')
  })
})

describe('createBookingsAdminApi', () => {
  it('filtre chaque onglet', async () => {
    const cases = {
      verify: ['eq', 'status', 'transfer_declared'],
      waiting: ['eq', 'status', 'awaiting_transfer'],
      confirmed: ['eq', 'status', 'confirmed'],
      cancellations: ['not', 'cancel_requested_at', 'is', null],
      other: ['in', 'status', ['expired', 'refused', 'cancelled']],
    }
    for (const [tab, expected] of Object.entries(cases)) {
      const supabase = fakeSupabase({ tables: { bookings: { data: [], error: null } } })
      await createBookingsAdminApi(supabase).list({ tab })
      expect(opsOf(supabase, 'bookings')).toContainEqual(expected)
    }
  })

  it('cherche par numéro de ticket, quel que soit l’onglet', async () => {
    const supabase = fakeSupabase({ tables: { bookings: { data: [], error: null } } })
    await createBookingsAdminApi(supabase).list({ tab: 'verify', search: 'CLT-004' })
    const ops = opsOf(supabase, 'bookings')
    expect(ops).toContainEqual(['eq', 'ticket_number', 4])
    expect(ops.some((op) => op[0] === 'eq' && op[1] === 'status')).toBe(false)
  })

  it('compte les transferts à vérifier', async () => {
    const supabase = fakeSupabase({ tables: { bookings: { count: 3, error: null } } })
    expect(await createBookingsAdminApi(supabase).pendingCount()).toBe(3)
  })

  it('appelle les fonctions SQL avec les bons paramètres', async () => {
    const supabase = fakeSupabase()
    const api = createBookingsAdminApi(supabase)
    await api.confirm('b1', 60000, ' REF ')
    await api.refuse('b1', 'Introuvable')
    await api.cancel('b1', 5000, 'Client')
    await api.markRefunded('b1')
    await api.saveNote('b1', 'Rappeler')
    await api.refresh()
    expect(supabase.calls.map((c) => [c.rpc, c.args])).toEqual([
      ['confirm_booking', { p_id: 'b1', p_amount_received: 60000, p_ref: 'REF' }],
      ['refuse_booking', { p_id: 'b1', p_message: 'Introuvable' }],
      ['cancel_booking', { p_id: 'b1', p_refund_fee: 5000, p_message: 'Client' }],
      ['mark_refunded', { p_id: 'b1' }],
      ['save_booking_note', { p_id: 'b1', p_note: 'Rappeler' }],
      ['refresh_bookings', undefined],
    ])
  })

  it('traduit un refus métier en message français', async () => {
    const supabase = fakeSupabase({ rpc: { confirm_booking: { data: null, error: { code: 'P0001', message: 'Date déjà prise.' } } } })
    await expect(createBookingsAdminApi(supabase).confirm('b1', 1, '')).rejects.toThrow('Date déjà prise.')
  })

  it('déplace une réservation par la fonction Netlify avec le jeton administrateur', async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ booking: { id: 'b1' } }) }))
    await createBookingsAdminApi(withSession(fakeSupabase()), { fetchFn }).reschedule('b1', '2099-02-01', '2099-02-02')
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('/.netlify/functions/reschedule-booking')
    expect(init.headers.Authorization).toBe('Bearer jeton-admin')
    expect(JSON.parse(init.body)).toEqual({ bookingId: 'b1', start: '2099-02-01', end: '2099-02-02' })
  })

  it('enregistre les réglages et les blocages', async () => {
    const supabase = fakeSupabase()
    const api = createBookingsAdminApi(supabase)
    await api.saveSettings({ depositPercent: 40, holdMinutes: 90, mobileMoneyNumber: '034 00 000 00', mobileMoneyHolder: ' TITULAIRE ', cancellationPolicy: 'Texte', receiptCompanyName: '' })
    expect(opsOf(supabase, 'booking_settings')[0][1]).toMatchObject({ deposit_percent: 40, hold_minutes: 90, mobile_money_number: '0340000000', mobile_money_holder: 'TITULAIRE', receipt_company_name: null })
    // NIF, STAT, adresse et e-mail d'alerte ne se règlent plus : l'enregistrement ne les touche pas.
    for (const column of ['receipt_nif', 'receipt_stat', 'receipt_address', 'notification_email']) expect(opsOf(supabase, 'booking_settings')[0][1]).not.toHaveProperty(column)
    await api.addBlocked({ day: '2099-03-01', scope: 'room', roomId: 'twin', reason: 'Travaux' })
    expect(opsOf(supabase, 'blocked_dates')[0][1]).toEqual({ day: '2099-03-01', scope: 'room', room_id: 'twin', reason: 'Travaux' })
  })

  it('lit le calendrier et les blocages en entier, par pages', async () => {
    const supabase = fakeSupabase()
    const api = createBookingsAdminApi(supabase)
    await api.listBlocking('2099-01-01', '2099-01-31')
    await api.listBlocked('2099-01-01', '2099-01-31')
    for (const call of supabase.calls) expect(call.ops).toContainEqual(['range', 0, 499])
  })

  it('lit les listes par pages de 50, avec les seules colonnes affichées', async () => {
    const rows = Array.from({ length: 51 }, (_, i) => ({ id: `b${i}` }))
    const supabase = fakeSupabase({ tables: { bookings: { data: rows, error: null } } })
    const api = createBookingsAdminApi(supabase)
    const first = await api.list({ tab: 'confirmed' })
    expect(first.rows).toHaveLength(50)
    expect(first.hasMore).toBe(true)
    await api.list({ tab: 'confirmed', page: 1 })
    const [page0, page1] = supabase.calls
    expect(page0.ops).toContainEqual(['select', 'id, ticket_number, status, declared_at, contact_name, formula, start_date, end_date, total, deposit_amount'])
    expect(page0.ops).toContainEqual(['range', 0, 50])
    expect(page1.ops).toContainEqual(['range', 50, 100])
    expect(page0.ops).toContainEqual(['order', 'id'])
  })

  it('n’annonce pas de suite quand la page n’est pas pleine', async () => {
    const supabase = fakeSupabase({ tables: { bookings: { data: [{ id: 'b1' }], error: null } } })
    expect(await createBookingsAdminApi(supabase).list({})).toEqual({ rows: [{ id: 'b1' }], hasMore: false })
  })
})
