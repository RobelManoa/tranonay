// Règles de réservation partagées entre le navigateur et les fonctions Netlify : dates, devis, ressources occupées, acompte, code USSD.
// Fonctions pures, sans dépendance au navigateur ni à Supabase (les fonctions SQL appliquent les mêmes règles de façon autoritaire).
import { prices as sitePrices, rooms as siteRooms } from '../data/site.js'
import { formatAr } from './format.js'

const DAY_MS = 86_400_000
const toUtc = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10)

/** Nombre de jours d'une plage inclusive (privatisation, réception). */
export const daysInclusive = (start, end) => Math.round((toUtc(end) - toUtc(start)) / DAY_MS) + 1
/** Nombre de nuits entre l'arrivée et le départ (chambres). */
export const nightsBetween = (start, end) => Math.round((toUtc(end) - toUtc(start)) / DAY_MS)
/** Tous les jours de la plage, bornes comprises (AAAA-MM-JJ). */
export const eachDay = (start, end) => Array.from({ length: Math.max(0, daysInclusive(start, end)) }, (_, i) => fromUtc(toUtc(start) + i * DAY_MS))

/** Acompte : pourcentage du total, arrondi à la centaine d'ariary supérieure. */
export const depositFor = (total, percent) => Math.ceil((total * percent) / 10000) * 100

/** `CLT-004` : au moins trois chiffres. */
export const ticketLabel = (number, prefix = 'CLT') => `${prefix}-${String(number).padStart(3, '0')}`

const count = (value) => {
  const n = Math.floor(Number(value))
  return Number.isFinite(n) && n > 0 ? n : 0
}
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`

/**
 * Lignes et total (Ar) d'une réservation. `input` : { formula, provider, start, end, slots, guests, rooms, couplePacks, meals }.
 * @returns {{ lines: { label: string, amount: number }[], total: number, warnings: string[] }}
 */
export function buildBookingQuote(input, content = { prices: sitePrices, rooms: siteRooms }) {
  const { prices: p, rooms: roomList } = content
  const lines = []
  const warnings = []
  const days = input.start && input.end ? Math.max(1, daysInclusive(input.start, input.end)) : 1
  const nights = input.start && input.end ? nightsBetween(input.start, input.end) : 0

  if (input.formula === 'privatisation') {
    const slots = input.slots ?? []
    if (slots.includes('jour')) lines.push({ label: `Privatisation, journée (8h30-18h) × ${plural(days, 'jour')}`, amount: p.privatisation.jour * days })
    if (slots.includes('nuit')) lines.push({ label: `Privatisation, nuitée (18h-9h) × ${plural(days, 'nuit')}`, amount: p.privatisation.nuit * days })
    if (!slots.includes('jour') && !slots.includes('nuit')) warnings.push('Choisissez la journée, la nuitée, ou les deux.')
  }

  if (input.formula === 'reception') {
    if (input.provider === 'interne') {
      warnings.push('Réception avec service interne : le tarif se fait sur devis.')
    } else {
      lines.push({ label: `Salle de réception × ${plural(days, 'jour')}`, amount: p.reception.perDay * days })
    }
    if (count(input.guests) > p.reception.maxGuests) {
      warnings.push(`La réception accueille ${p.reception.maxGuests} personnes maximum : contactez-nous pour un groupe plus grand.`)
    }
  }

  if (input.formula === 'chambre') {
    if (nights < 1) warnings.push('Une chambre se réserve pour au moins une nuit.')
    else {
      for (const room of roomList) {
        const qty = count(input.rooms?.[room.id])
        if (qty > 0) lines.push({ label: `${qty} × ${room.name} × ${plural(nights, 'nuit')}`, amount: room.price * qty * nights })
      }
      const packs = count(input.couplePacks)
      if (packs > 0) lines.push({ label: `${plural(packs, 'pack')} couple × ${plural(nights, 'nuit')}`, amount: p.couple * packs * nights })
    }
  }

  const platDuJour = count(input.meals?.platDuJour)
  if (platDuJour > 0) lines.push({ label: `${platDuJour} × plat du jour`, amount: p.meals.platDuJour * platDuJour })
  const platComplet = count(input.meals?.platComplet)
  if (platComplet > 0) lines.push({ label: `${platComplet} × plat complet`, amount: p.meals.platComplet * platComplet })

  return { lines, total: lines.reduce((sum, line) => sum + line.amount, 0), warnings }
}

/** Ressources occupées : { day, resource: 'jour' | 'nuit' | 'room:<id>', qty } (mêmes règles que `booking_resource_rows` en SQL). */
export function bookingResources(input) {
  if (!input.start || !input.end) return []
  if (input.formula === 'privatisation') {
    return eachDay(input.start, input.end).flatMap((day) => (input.slots ?? []).map((resource) => ({ day, resource, qty: 1 })))
  }
  if (input.formula === 'reception') return eachDay(input.start, input.end).map((day) => ({ day, resource: 'jour', qty: 1 }))
  if (input.formula === 'chambre') {
    const nights = Math.max(0, nightsBetween(input.start, input.end))
    return eachDay(input.start, input.end)
      .slice(0, nights)
      .flatMap((day) => Object.entries(input.rooms ?? {}).map(([id, qty]) => ({ day, resource: `room:${id}`, qty: count(qty) })))
      .filter((row) => row.qty > 0)
  }
  return []
}

/**
 * Jours déjà pris pour cette demande. `usage` : lignes de `get_availability` ({ day, resource, used }) ;
 * `capacity` : { idChambre: unités } (1 par défaut).
 */
export function findConflicts(input, usage, capacity = {}) {
  const taken = new Set()
  for (const row of bookingResources(input)) {
    const used = usage.filter((u) => u.day === row.day && (u.resource === row.resource || u.resource === 'all')).reduce((sum, u) => sum + u.used, 0)
    const limit = row.resource.startsWith('room:') ? (capacity[row.resource.slice(5)] ?? 1) : 1
    if (used + row.qty > limit) taken.add(row.day)
  }
  return [...taken].sort()
}

/** Code USSD MVola : `#111*1*2*2*<numéro>*<montant>#` (chiffres seulement, montant entier en ariary). */
export const ussdCode = (number, amount) => `#111*1*2*2*${String(number).replace(/\D/g, '')}*${Math.round(amount)}#`

/** Remboursable si la demande est faite au plus tard 2 jours calendaires avant le début. */
export const refundEligible = (startDate, today) => daysBetween(today, startDate) >= 2
const daysBetween = (from, to) => Math.round((toUtc(to) - toUtc(from)) / DAY_MS)

export { formatAr }
