import { describe, expect, it, vi } from 'vitest'
import { createBookingHandler, rescheduleBookingHandler } from './handlers.js'

const content = {
  prices: { privatisation: { jour: 200000, nuit: 200000 }, reception: { perDay: 150000, maxGuests: 50 }, meals: { platDuJour: 10000, platComplet: 20000 }, couple: 100000 },
  rooms: [{ id: 'twin', name: 'Chambre twin', price: 55000, quantity: 1 }],
}

function fakeSupabase({ user = { id: 'u1' }, rpc = vi.fn(async () => ({ data: { id: 'b1', ticket_number: 4 }, error: null })), admin = true, booking } = {}) {
  return {
    rpc,
    auth: { getUser: vi.fn(async (token) => (token === 'bon' && user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'jwt' } })) },
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: admin ? { user_id: 'u1' } : null, error: null }),
          single: async () => ({ data: booking ?? null, error: booking ? null : { message: 'absent' } }),
        }),
      }),
    })),
  }
}

const request = (extra = {}) => ({
  formula: 'privatisation', start: '2099-01-10', end: '2099-01-11', slots: ['jour'], guests: 20, idempotencyKey: 'cle-unique-1', ...extra,
})

describe('createBookingHandler', () => {
  it('refuse sans jeton', async () => {
    const res = await createBookingHandler({ token: '', body: request() }, { supabase: fakeSupabase(), content })
    expect(res.status).toBe(401)
  })

  it('refuse un jeton invalide', async () => {
    const res = await createBookingHandler({ token: 'mauvais', body: request() }, { supabase: fakeSupabase(), content })
    expect(res.status).toBe(401)
  })

  it('refuse un corps invalide avec un message français', async () => {
    for (const body of [null, request({ formula: 'yoga' }), request({ start: '10/01/2099' }), request({ end: '2098-01-01' }), request({ idempotencyKey: '' }), request({ rooms: { fantome: 1 }, formula: 'chambre' })]) {
      const res = await createBookingHandler({ token: 'bon', body }, { supabase: fakeSupabase(), content })
      expect(res.status).toBe(400)
      expect(typeof res.body.error).toBe('string')
    }
  })

  it('calcule le prix côté serveur et ignore le montant envoyé', async () => {
    const supabase = fakeSupabase()
    const res = await createBookingHandler({ token: 'bon', body: request({ total: 1, deposit: 1, quote: { total: 1 } }) }, { supabase, content })
    expect(res.status).toBe(200)
    const args = supabase.rpc.mock.calls[0]
    expect(args[0]).toBe('create_booking')
    expect(args[1].p_user_id).toBe('u1')
    expect(args[1].p_idempotency_key).toBe('cle-unique-1')
    expect(args[1].p_booking.total).toBe(400000)
    expect(args[1].p_booking.start_date).toBe('2099-01-10')
    expect(args[1].p_capacity).toEqual({ twin: 1 })
  })

  it('refuse la réception avec prestataire interne (sur devis)', async () => {
    const res = await createBookingHandler({ token: 'bon', body: request({ formula: 'reception', provider: 'interne', slots: undefined }) }, { supabase: fakeSupabase(), content })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/devis/)
  })

  it('relaie « Date déjà prise » avec les jours', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: 'P0001', message: 'Date déjà prise.', details: '2099-01-10,2099-01-11' } }))
    const res = await createBookingHandler({ token: 'bon', body: request() }, { supabase: fakeSupabase({ rpc }), content })
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: 'Date déjà prise.', days: ['2099-01-10', '2099-01-11'] })
  })

  it('relaie une règle métier en 400 et masque une panne technique', async () => {
    const rule = vi.fn(async () => ({ data: null, error: { code: 'P0001', message: 'Vous avez déjà 2 réservations en cours.' } }))
    expect((await createBookingHandler({ token: 'bon', body: request() }, { supabase: fakeSupabase({ rpc: rule }), content })).body.error).toBe('Vous avez déjà 2 réservations en cours.')
    const crash = vi.fn(async () => ({ data: null, error: { code: '57P01', message: 'terminating connection due to administrator command' } }))
    const res = await createBookingHandler({ token: 'bon', body: request() }, { supabase: fakeSupabase({ rpc: crash }), content })
    expect(res.status).toBe(500)
    expect(res.body.error).not.toMatch(/terminating/)
  })
})

describe('rescheduleBookingHandler', () => {
  const stored = { id: 'b1', formula: 'chambre', provider: null, slots: [], rooms: { twin: 1 }, couple_packs: 0, meals: {}, guests: null }
  const body = { bookingId: 'b1', start: '2099-02-01', end: '2099-02-03' }

  it('exige un administrateur', async () => {
    const res = await rescheduleBookingHandler({ token: 'bon', body }, { supabase: fakeSupabase({ admin: false, booking: stored }), content })
    expect(res.status).toBe(403)
  })

  it('recalcule le devis avec les tarifs du code', async () => {
    const supabase = fakeSupabase({ booking: stored })
    const res = await rescheduleBookingHandler({ token: 'bon', body: { ...body, total: 1 } }, { supabase, content })
    expect(res.status).toBe(200)
    const [name, args] = supabase.rpc.mock.calls[0]
    expect(name).toBe('reschedule_booking')
    expect(args.p_total).toBe(110000)
    expect(args.p_start).toBe('2099-02-01')
  })

  it('refuse des dates invalides', async () => {
    const res = await rescheduleBookingHandler({ token: 'bon', body: { ...body, end: 'demain' } }, { supabase: fakeSupabase({ booking: stored }), content })
    expect(res.status).toBe(400)
  })
})

describe('réception : capacité', () => {
  const reception = (guests) => request({ formula: 'reception', provider: 'externe', slots: undefined, guests })

  it('refuse une réception au-delà de la capacité', async () => {
    const supabase = fakeSupabase()
    const res = await createBookingHandler({ token: 'bon', body: reception(51) }, { supabase, content })
    expect(res).toEqual({ status: 400, body: { error: 'La réception accueille 50 personnes maximum.' } })
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('accepte la capacité exacte', async () => {
    const res = await createBookingHandler({ token: 'bon', body: reception(50) }, { supabase: fakeSupabase(), content })
    expect(res.status).toBe(200)
  })
})

describe('journal des erreurs SQL', () => {
  it('journalise le code d’une erreur masquée, pas son message', async () => {
    const logger = { error: vi.fn() }
    const rpc = vi.fn(async () => ({ data: null, error: { code: '23505', message: 'Key (phone)=(0340000000)' } }))
    const res = await createBookingHandler({ token: 'bon', body: request() }, { supabase: fakeSupabase({ rpc }), content, logger })
    expect(res.status).toBe(500)
    expect(JSON.stringify(logger.error.mock.calls)).toContain('23505')
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('0340000000')
  })
})
