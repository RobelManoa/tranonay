import { describe, expect, it } from 'vitest'
import { bestSellers, countDaysSince, daysOfStockLeft, missingDays, needsRestock, salesTotals } from './stock-stats.js'

describe('daysOfStockLeft', () => {
  it('est null sans jour saisi', () => {
    expect(daysOfStockLeft({ stock: 10, soldLast30: 0, enteredDays30: 0 })).toBeNull()
  })
  it('est null sans vente', () => {
    expect(daysOfStockLeft({ stock: 10, soldLast30: 0, enteredDays30: 5 })).toBeNull()
  })
  it('vaut 0 quand le stock est épuisé ou négatif', () => {
    expect(daysOfStockLeft({ stock: 0, soldLast30: 10, enteredDays30: 5 })).toBe(0)
    expect(daysOfStockLeft({ stock: -4, soldLast30: 10, enteredDays30: 5 })).toBe(0)
  })
  it('divise le stock par les ventes moyennes par jour saisi', () => {
    expect(daysOfStockLeft({ stock: 30, soldLast30: 60, enteredDays30: 20 })).toBe(10)
  })
  it('calcule sur un historique court', () => {
    expect(daysOfStockLeft({ stock: 9, soldLast30: 6, enteredDays30: 3 })).toBe(4)
  })
})

describe('needsRestock', () => {
  it('alerte quand le stock atteint le seuil', () => {
    expect(needsRestock({ stock: 6, threshold: 6, daysLeft: null })).toBe(true)
  })
  it('alerte sous 7 jours de stock', () => {
    expect(needsRestock({ stock: 7, threshold: 6, daysLeft: 6 })).toBe(true)
  })
  it('n’alerte pas à 7 jours de stock', () => {
    expect(needsRestock({ stock: 7, threshold: 6, daysLeft: 7 })).toBe(false)
  })
  it('n’alerte pas sans historique au-dessus du seuil', () => {
    expect(needsRestock({ stock: 7, threshold: 6, daysLeft: null })).toBe(false)
  })
})

describe('missingDays', () => {
  it('liste les trous entre la première saisie et hier', () => {
    expect(missingDays({ enteredDays: ['2026-12-10', '2026-12-12', '2026-12-14'], today: '2026-12-15' }))
      .toEqual(['2026-12-11', '2026-12-13'])
  })
  it('compte les jours après la dernière saisie, hier compris', () => {
    expect(missingDays({ enteredDays: ['2026-12-12'], today: '2026-12-15' })).toEqual(['2026-12-13', '2026-12-14'])
  })
  it('ne compte pas aujourd’hui', () => {
    expect(missingDays({ enteredDays: ['2026-12-14'], today: '2026-12-15' })).toEqual([])
  })
  it('ignore les jours avant la première saisie', () => {
    expect(missingDays({ enteredDays: ['2026-12-14'], today: '2026-12-16' })).toEqual(['2026-12-15'])
  })
  it('limite à la fenêtre de 30 jours', () => {
    const days = missingDays({ enteredDays: ['2026-01-01'], today: '2026-12-31' })
    expect(days).toHaveLength(30)
    expect(days[0]).toBe('2026-12-01')
    expect(days.at(-1)).toBe('2026-12-30')
  })
  it('est vide sans aucune journée saisie', () => {
    expect(missingDays({ enteredDays: [], today: '2026-12-15' })).toEqual([])
  })
})

describe('bestSellers', () => {
  const rows = [
    { productId: 2, quantity: 5 },
    { productId: 1, quantity: 5 },
    { productId: 3, quantity: 9 },
    { productId: 2, quantity: 4 },
  ]
  it('additionne par produit et trie du plus vendu au moins vendu', () => {
    expect(bestSellers(rows)).toEqual([
      { productId: 2, quantity: 9 },
      { productId: 3, quantity: 9 },
      { productId: 1, quantity: 5 },
    ])
  })
  it('départage les égalités par identifiant croissant', () => {
    expect(bestSellers(rows)[0].productId).toBe(2)
  })
  it('respecte la limite', () => {
    expect(bestSellers(rows, 1)).toHaveLength(1)
  })
})

describe('salesTotals', () => {
  const salesItems = [
    { day: '2026-12-31', productId: 1, quantity: 2 },
    { day: '2026-12-25', productId: 1, quantity: 3 },
    { day: '2026-12-24', productId: 1, quantity: 5 },
    { day: '2026-12-02', productId: 1, quantity: 7 },
    { day: '2026-12-01', productId: 1, quantity: 100 },
    { day: '2026-12-30', productId: 2, quantity: 4 },
  ]
  const totals = salesTotals({ salesItems, today: '2026-12-31' })
  it('somme les 7 derniers jours, aujourd’hui compris', () => {
    expect(totals.sold7).toEqual({ 1: 5, 2: 4 })
  })
  it('somme les 30 derniers jours, aujourd’hui compris', () => {
    expect(totals.sold30).toEqual({ 1: 17, 2: 4 })
  })
})

describe('countDaysSince', () => {
  it('compte les jours saisis des 30 derniers jours', () => {
    const days = ['2026-12-31', '2026-12-02', '2026-12-01', '2026-11-01']
    expect(countDaysSince(days, '2026-12-31')).toBe(2)
  })
})
