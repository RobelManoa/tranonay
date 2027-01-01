// Cœurs des fonctions Netlify de réservation : sans dépendance à Netlify, testables avec un faux client Supabase.
// Le prix est TOUJOURS recalculé ici avec les tarifs du code ; aucun montant du navigateur n'est lu.
import { prices as sitePrices, rooms as siteRooms } from '../../src/data/site.js'
import { buildBookingQuote, daysInclusive } from '../../src/lib/booking.js'

const defaultContent = { prices: sitePrices, rooms: siteRooms }
const FORMULAS = ['privatisation', 'reception', 'chambre']
const isIsoDay = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}
const isInt = (value, min, max) => Number.isInteger(value) && value >= min && value <= max
const fail = (status, error, extra = {}) => ({ status, body: { error, ...extra } })

/** Valide le corps d'une demande de réservation. @returns {{ error: string } | { value: object }} */
export function parseBookingRequest(body, content = defaultContent) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Demande invalide.' }
  const { formula, provider, start, end } = body
  if (!FORMULAS.includes(formula)) return { error: 'Choisissez une offre.' }
  if (!isIsoDay(start) || !isIsoDay(end)) return { error: 'Dates invalides.' }
  if (end < start) return { error: 'La date de fin précède la date de début.' }
  if (daysInclusive(start, end) > 30) return { error: 'Une réservation ne peut pas dépasser 30 jours.' }
  if (typeof body.idempotencyKey !== 'string' || !isInt(body.idempotencyKey.length, 8, 100)) return { error: 'Demande invalide.' }

  const value = { formula, start, end, idempotencyKey: body.idempotencyKey, slots: [], rooms: {}, couplePacks: 0, meals: {} }

  if (formula === 'reception') {
    if (!['interne', 'externe'].includes(provider)) return { error: 'Choisissez le type de prestataire.' }
    value.provider = provider
    const { maxGuests } = content.prices.reception
    if (body.guests > maxGuests) return { error: `La réception accueille ${maxGuests} personnes maximum.` }
  }
  if (formula === 'privatisation') {
    const slots = body.slots
    if (!Array.isArray(slots) || slots.length === 0 || slots.some((slot) => !['jour', 'nuit'].includes(slot))) {
      return { error: 'Choisissez la journée, la nuitée, ou les deux.' }
    }
    value.slots = [...new Set(slots)]
  }
  if (formula === 'chambre') {
    const rooms = body.rooms
    if (!rooms || typeof rooms !== 'object' || Object.keys(rooms).length === 0) return { error: 'Choisissez une chambre.' }
    for (const [id, qty] of Object.entries(rooms)) {
      const room = content.rooms.find((r) => r.id === id)
      if (!room || !isInt(qty, 1, room.quantity ?? 1)) return { error: 'Chambre invalide.' }
    }
    value.rooms = { ...rooms }
    const packs = body.couplePacks ?? 0
    if (!isInt(packs, 0, 20)) return { error: 'Nombre de packs invalide.' }
    value.couplePacks = packs
  }
  if (body.guests !== undefined && body.guests !== null) {
    if (!isInt(body.guests, 1, 1000)) return { error: 'Nombre de personnes invalide.' }
    value.guests = body.guests
  }
  for (const key of ['platDuJour', 'platComplet']) {
    const qty = body.meals?.[key] ?? 0
    if (!isInt(qty, 0, 500)) return { error: 'Quantité de repas invalide.' }
    if (qty > 0) value.meals[key] = qty
  }
  for (const [key, max] of [['eventType', 80], ['message', 1000]]) {
    if (body[key] !== undefined && body[key] !== null) {
      if (typeof body[key] !== 'string' || body[key].length > max) return { error: 'Texte trop long.' }
      value[key] = body[key].trim()
    }
  }
  return { value }
}

const capacityOf = (content) => Object.fromEntries(content.rooms.map((room) => [room.id, room.quantity ?? 1]))

/** Traduit une erreur SQL : règle métier (P0001) relayée, le reste masqué. */
function rpcFailure(error, logger, name) {
  if (error.code === 'P0001') {
    const days = error.message === 'Date déjà prise.' && error.details ? String(error.details).split(',') : undefined
    return fail(error.message === 'Date déjà prise.' ? 409 : 400, error.message, days ? { days } : {})
  }
  logger.error(`[${name}] erreur SQL`, { code: error.code })
  return fail(500, 'Une erreur est survenue. Réessayez dans un instant.')
}

async function userFromToken(supabase, token) {
  if (!token) return null
  const { data, error } = await supabase.auth.getUser(token)
  return error || !data?.user ? null : data.user
}

const bookingPayload = (value, quote) => ({
  formula: value.formula,
  provider: value.provider ?? null,
  start_date: value.start,
  end_date: value.end,
  slots: value.slots,
  guests: value.guests ?? null,
  rooms: value.rooms,
  couple_packs: value.couplePacks,
  meals: value.meals,
  event_type: value.eventType ?? null,
  message: value.message ?? null,
  quote: { lines: quote.lines },
  total: quote.total,
})

/** POST create-booking : jeton du client + demande → { booking } ou { error, days? }. */
export async function createBookingHandler({ token, body }, { supabase, content = defaultContent, logger = console }) {
  const user = await userFromToken(supabase, token)
  if (!user) return fail(401, 'Connexion requise.')
  const parsed = parseBookingRequest(body, content)
  if (parsed.error) return fail(400, parsed.error)
  const { value } = parsed
  if (value.formula === 'reception' && value.provider === 'interne') return fail(400, 'Réception avec prestataire interne : demandez un devis.')
  const quote = buildBookingQuote(value, content)
  if (quote.total < 1) return fail(400, quote.warnings[0] ?? 'Montant invalide.')
  const { data, error } = await supabase.rpc('create_booking', {
    p_user_id: user.id,
    p_idempotency_key: value.idempotencyKey,
    p_booking: bookingPayload(value, quote),
    p_capacity: capacityOf(content),
  })
  if (error) return rpcFailure(error, logger, 'create-booking')
  return { status: 200, body: { booking: data } }
}

/** POST reschedule-booking : jeton administrateur + { bookingId, start, end }. Le devis est recalculé. */
export async function rescheduleBookingHandler({ token, body }, { supabase, content = defaultContent, logger = console }) {
  const user = await userFromToken(supabase, token)
  if (!user) return fail(401, 'Connexion requise.')
  const { data: admin } = await supabase.from('admins').select('user_id').eq('user_id', user.id).maybeSingle()
  if (!admin) return fail(403, 'Accès refusé.')
  if (!body || typeof body.bookingId !== 'string' || !isIsoDay(body.start) || !isIsoDay(body.end) || body.end < body.start) return fail(400, 'Dates invalides.')
  const { data: booking, error: loadError } = await supabase
    .from('bookings')
    .select('id, formula, provider, slots, rooms, couple_packs, meals, guests')
    .eq('id', body.bookingId)
    .single()
  if (loadError || !booking) return fail(404, 'Réservation introuvable.')
  const quote = buildBookingQuote(
    { formula: booking.formula, provider: booking.provider, start: body.start, end: body.end, slots: booking.slots, rooms: booking.rooms, couplePacks: booking.couple_packs, meals: booking.meals, guests: booking.guests },
    content,
  )
  if (quote.total < 1) return fail(400, quote.warnings[0] ?? 'Montant invalide.')
  const { data, error } = await supabase.rpc('reschedule_booking', {
    p_id: booking.id,
    p_start: body.start,
    p_end: body.end,
    p_quote: { lines: quote.lines },
    p_total: quote.total,
    p_capacity: capacityOf(content),
  })
  if (error) return rpcFailure(error, logger, 'reschedule-booking')
  return { status: 200, body: { booking: data } }
}
