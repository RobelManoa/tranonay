import { describe, expect, it, vi } from 'vitest'
import { fakeSupabase } from '../admin/fake-supabase.js'
import { createBookingApi, normalizePhone, validateProfile } from './api.js'

const session = { data: { session: { access_token: 'jeton', user: { id: 'u1' } } } }
const withSession = (supabase) => ({ ...supabase, auth: { getSession: async () => session } })
const json = (status, body) => ({ ok: status < 400, status, json: async () => body })

describe('profil', () => {
  it('normalise le téléphone et valide le nom', () => {
    expect(normalizePhone('034 12 345 67')).toBe('0341234567')
    expect(validateProfile({ fullName: 'Rakoto Jean', phone: '034 12 345 67' })).toBeNull()
    expect(validateProfile({ fullName: 'R', phone: '0341234567' })).toMatch(/nom/i)
    expect(validateProfile({ fullName: 'Rakoto', phone: '0141234567' })).toMatch(/03x xx xxx xx/)
  })
})

describe('getEmail', () => {
  it("renvoie l'adresse e-mail de la session", async () => {
    const supabase = { auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: 'u1', email: 'client@example.test' } } } }) } }
    expect(await createBookingApi(supabase).getEmail()).toBe('client@example.test')
  })

  it('refuse sans session', async () => {
    const supabase = { auth: { getSession: async () => ({ data: { session: null } }) } }
    await expect(createBookingApi(supabase).getEmail()).rejects.toThrow('Votre session a expiré')
  })
})

describe('createBookingApi', () => {
  const request = { formula: 'privatisation', start: '2099-01-10', end: '2099-01-10', slots: ['jour'], idempotencyKey: 'cle-unique-1' }

  it('envoie la demande avec le jeton et renvoie la réservation', async () => {
    const fetchFn = vi.fn(async () => json(200, { booking: { id: 'b1', ticket_number: 4 } }))
    const api = createBookingApi(withSession(fakeSupabase()), { fetchFn })
    expect(await api.createBooking(request)).toEqual({ id: 'b1', ticket_number: 4 })
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('/.netlify/functions/create-booking')
    expect(init.headers.Authorization).toBe('Bearer jeton')
    expect(JSON.parse(init.body).idempotencyKey).toBe('cle-unique-1')
  })

  it('relaie « Date déjà prise » avec les jours', async () => {
    const fetchFn = vi.fn(async () => json(409, { error: 'Date déjà prise.', days: ['2099-01-10'] }))
    const api = createBookingApi(withSession(fakeSupabase()), { fetchFn })
    await expect(api.createBooking(request)).rejects.toMatchObject({ message: 'Date déjà prise.', days: ['2099-01-10'] })
  })

  it('traduit une coupure réseau et une panne serveur', async () => {
    const down = createBookingApi(withSession(fakeSupabase()), { fetchFn: vi.fn(async () => { throw new TypeError('Failed to fetch') }) })
    await expect(down.createBooking(request)).rejects.toThrow(/Connexion impossible/)
    const broken = createBookingApi(withSession(fakeSupabase()), { fetchFn: vi.fn(async () => ({ ok: false, status: 502, json: async () => { throw new Error('html') } })) })
    await expect(broken.createBooking(request)).rejects.toThrow(/Une erreur est survenue/)
  })

  it('exige une session', async () => {
    const supabase = { ...fakeSupabase(), auth: { getSession: async () => ({ data: { session: null } }) } }
    await expect(createBookingApi(supabase, { fetchFn: vi.fn() }).createBooking(request)).rejects.toThrow(/session/i)
  })

  it('lit les disponibilités et les infos par fonctions SQL', async () => {
    const supabase = fakeSupabase({ rpc: { get_availability: { data: [{ day: '2099-01-10', resource: 'jour', used: 1 }], error: null }, get_booking_info: { data: { open: true }, error: null } } })
    const api = createBookingApi(withSession(supabase), { fetchFn: vi.fn() })
    expect(await api.getAvailability('2099-01-01', '2099-12-31')).toEqual([{ day: '2099-01-10', resource: 'jour', used: 1 }])
    expect(await api.getInfo()).toEqual({ open: true })
    expect(supabase.calls[0]).toMatchObject({ rpc: 'get_availability', args: { p_from: '2099-01-01', p_to: '2099-12-31' } })
  })

  it('enregistre le profil pour l’utilisateur connecté', async () => {
    const supabase = fakeSupabase()
    await createBookingApi(withSession(supabase), { fetchFn: vi.fn() }).saveProfile({ fullName: ' Rakoto Jean ', phone: '034 12 345 67' })
    const call = supabase.calls.find((c) => c.table === 'profiles')
    expect(call.ops[0]).toEqual(['upsert', { user_id: 'u1', full_name: 'Rakoto Jean', phone: '0341234567' }, { onConflict: 'user_id' }])
  })

  it('déclare le transfert, aperçoit et demande l’annulation', async () => {
    const supabase = fakeSupabase({ rpc: { cancellation_preview: { data: { kind: 'request', eligible: true }, error: null }, request_cancellation: { data: { status: 'confirmed', refund_eligible: true }, error: null } } })
    const api = createBookingApi(withSession(supabase), { fetchFn: vi.fn() })
    await api.declareTransfer('b1')
    expect(await api.cancellationPreview('b1')).toEqual({ kind: 'request', eligible: true })
    expect(await api.requestCancellation('b1')).toEqual({ status: 'confirmed', refund_eligible: true })
    expect(supabase.calls.map((c) => c.rpc)).toEqual(['declare_transfer', 'cancellation_preview', 'request_cancellation'])
  })

  it('lit les disponibilités et les réservations du client en entier, par pages', async () => {
    const supabase = fakeSupabase()
    const api = createBookingApi(withSession(supabase), { fetchFn: vi.fn() })
    await api.getAvailability('2099-01-01', '2099-12-31')
    await api.listMyBookings()
    for (const call of supabase.calls) expect(call.ops).toContainEqual(['range', 0, 499])
  })
})
