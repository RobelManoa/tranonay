import { describe, expect, it } from 'vitest'
import { filterByLocation, groupByCategory, itemTotals, matchesSearch, summarize } from './equipment-stats.js'

const stockRows = [
  { item_id: 1, location_id: 10, quantity: 80 },
  { item_id: 1, location_id: 11, quantity: 30 },
  { item_id: 1, location_id: 12, quantity: 10 },
  { item_id: 2, location_id: 11, quantity: 4 },
]

describe('itemTotals', () => {
  it('additionne les emplacements d’un article', () => {
    expect(itemTotals(1, stockRows)).toEqual({ total: 120, byLocation: { 10: 80, 11: 30, 12: 10 } })
  })
  it('vaut 0 pour un article sans stock', () => {
    expect(itemTotals(99, stockRows)).toEqual({ total: 0, byLocation: {} })
  })
})

describe('summarize', () => {
  const items = [
    { id: 1, active: true, replacement_value: 15000 },
    { id: 2, active: true, replacement_value: null },
    { id: 3, active: false, replacement_value: 1000 },
  ]
  const movements = [
    { item_id: 1, kind: 'breakage', quantity: -6, day: '2026-12-20' },
    { item_id: 1, kind: 'loss', quantity: -2, day: '2026-12-01' },
    { item_id: 1, kind: 'breakage', quantity: -9, day: '2026-11-30' },
    { item_id: 1, kind: 'move', quantity: -20, day: '2026-12-25' },
    { item_id: 2, kind: 'breakage', quantity: -3, day: '2026-12-20' },
  ]
  const result = summarize({ items, stockRows, movements, today: '2026-12-31' })
  it('compte les articles actifs', () => expect(result.itemCount).toBe(2))
  it('valorise le stock, une valeur absente comptant pour 0', () => {
    expect(result.totalValue).toBe(120 * 15000)
  })
  it('valorise la casse et les pertes des 30 derniers jours seulement', () => {
    expect(result.lossValue30).toBe((6 + 2) * 15000)
  })
})

describe('filterByLocation', () => {
  const items = [{ id: 1, active: true }, { id: 2, active: true }, { id: 3, active: true }, { id: 4, active: false }]
  it('renvoie tous les articles actifs sans emplacement choisi', () => {
    expect(filterByLocation(items, stockRows, null).map((i) => i.id)).toEqual([1, 2, 3])
  })
  it('renvoie ceux présents à l’emplacement choisi', () => {
    expect(filterByLocation(items, stockRows, 12).map((i) => i.id)).toEqual([1])
    expect(filterByLocation(items, stockRows, 11).map((i) => i.id)).toEqual([1, 2])
  })
})

describe('filterByLocation avec les articles désactivés', () => {
  const items = [{ id: 1, active: true }, { id: 4, active: false }]
  it('les inclut sur demande', () => {
    expect(filterByLocation(items, stockRows, null, { includeInactive: true }).map((i) => i.id)).toEqual([1, 4])
  })
  it('garde le filtre par étage pour les désactivés', () => {
    const rows = [...stockRows, { item_id: 4, location_id: 12, quantity: 2 }]
    expect(filterByLocation(items, rows, 12, { includeInactive: true }).map((i) => i.id)).toEqual([1, 4])
    expect(filterByLocation(items, rows, 10, { includeInactive: true }).map((i) => i.id)).toEqual([1])
  })
})

describe('groupByCategory', () => {
  it('trie les catégories et les articles en français, accents ignorés', () => {
    const groups = groupByCategory([
      { id: 1, name: 'Table', category: 'Mobilier' },
      { id: 2, name: 'Rallonge', category: 'Électrique' },
      { id: 3, name: 'Chaise', category: 'Mobilier' },
    ])
    expect(groups.map((g) => g.category)).toEqual(['Électrique', 'Mobilier'])
    expect(groups[1].items.map((i) => i.name)).toEqual(['Chaise', 'Table'])
  })
})

describe('matchesSearch', () => {
  it('ignore la casse et les accents', () => {
    expect(matchesSearch('Chaise blanche', 'CHAÏSE')).toBe(true)
    expect(matchesSearch('Rallonge électrique', 'electrique')).toBe(true)
  })
  it('accepte une recherche vide', () => {
    expect(matchesSearch('Table', '  ')).toBe(true)
  })
  it('refuse un nom qui ne contient pas la recherche', () => {
    expect(matchesSearch('Table', 'chaise')).toBe(false)
  })
})
