import { addDays } from './dates.js'

const RESTOCK_DAYS = 7

/** Jours de stock restants, d'après les ventes moyennes par jour saisi ; null sans historique exploitable. */
export function daysOfStockLeft({ stock, soldLast30, enteredDays30 }) {
  if (enteredDays30 === 0 || soldLast30 === 0) return null
  if (stock <= 0) return 0
  return Math.floor(stock / (soldLast30 / enteredDays30))
}

export function needsRestock({ stock, threshold, daysLeft }) {
  return stock <= threshold || (daysLeft !== null && daysLeft < RESTOCK_DAYS)
}

/** Jours sans saisie, de la première journée saisie (ou d'il y a `windowDays` jours) jusqu'à hier inclus. */
export function missingDays({ enteredDays, today, windowDays = 30 }) {
  if (enteredDays.length === 0) return []
  const first = [...enteredDays].sort()[0]
  const windowStart = addDays(today, -windowDays)
  const start = first > windowStart ? first : windowStart
  const end = addDays(today, -1)
  const entered = new Set(enteredDays)
  const days = []
  for (let day = start; day <= end; day = addDays(day, 1)) {
    if (!entered.has(day)) days.push(day)
  }
  return days
}

export function bestSellers(rows, limit = 5) {
  const totals = new Map()
  for (const { productId, quantity } of rows) {
    totals.set(productId, (totals.get(productId) ?? 0) + quantity)
  }
  return [...totals]
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => b.quantity - a.quantity || a.productId - b.productId)
    .slice(0, limit)
}

/** Ventes par produit sur les 7 et 30 derniers jours, aujourd'hui compris. */
export function salesTotals({ salesItems, today }) {
  const from7 = addDays(today, -6)
  const from30 = addDays(today, -29)
  const sold7 = {}
  const sold30 = {}
  for (const { day, productId, quantity } of salesItems) {
    if (day > today || day < from30) continue
    sold30[productId] = (sold30[productId] ?? 0) + quantity
    if (day >= from7) sold7[productId] = (sold7[productId] ?? 0) + quantity
  }
  return { sold7, sold30 }
}

/** Nombre de journées saisies sur les `windowDays` derniers jours, aujourd'hui compris. */
export function countDaysSince(days, today, windowDays = 30) {
  const from = addDays(today, -(windowDays - 1))
  return days.filter((day) => day >= from && day <= today).length
}
