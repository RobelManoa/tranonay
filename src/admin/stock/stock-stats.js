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
