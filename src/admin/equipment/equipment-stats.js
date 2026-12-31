import { addDays } from '../stock/dates.js'

const collator = new Intl.Collator('fr', { sensitivity: 'base' })

export function itemTotals(itemId, stockRows) {
  const byLocation = {}
  let total = 0
  for (const row of stockRows) {
    if (row.item_id !== itemId) continue
    byLocation[row.location_id] = row.quantity
    total += row.quantity
  }
  return { total, byLocation }
}

/** Synthèse : articles actifs, valeur de remplacement du stock, valeur de la casse et des pertes des 30 derniers jours. */
export function summarize({ items, stockRows, movements, today }) {
  const valueOf = new Map(items.map((item) => [item.id, item.replacement_value ?? 0]))
  const active = items.filter((item) => item.active)
  const totalValue = active.reduce((sum, item) => sum + itemTotals(item.id, stockRows).total * (item.replacement_value ?? 0), 0)
  const since = addDays(today, -30)
  const lossValue30 = movements
    .filter((m) => (m.kind === 'breakage' || m.kind === 'loss') && m.day >= since && m.day <= today)
    .reduce((sum, m) => sum + Math.abs(m.quantity) * (valueOf.get(m.item_id) ?? 0), 0)
  return { itemCount: active.length, totalValue, lossValue30 }
}

export function filterByLocation(items, stockRows, locationId, { includeInactive = false } = {}) {
  const kept = includeInactive ? items : items.filter((item) => item.active)
  if (locationId === null) return kept
  const present = new Set(stockRows.filter((r) => r.location_id === locationId && r.quantity > 0).map((r) => r.item_id))
  return kept.filter((item) => present.has(item.id))
}

export function groupByCategory(items) {
  const groups = new Map()
  for (const item of items) {
    if (!groups.has(item.category)) groups.set(item.category, [])
    groups.get(item.category).push(item)
  }
  return [...groups]
    .sort(([a], [b]) => collator.compare(a, b))
    .map(([category, list]) => ({ category, items: [...list].sort((a, b) => collator.compare(a.name, b.name)) }))
}

const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/** Recherche par nom, sans tenir compte de la casse ni des accents. */
export function matchesSearch(name, query) {
  return plain(name).includes(plain(query))
}
