import { describe, expect, it } from 'vitest'
import { fakeSupabase } from '../fake-supabase.js'
import { createStockApi } from './api.js'

const rpcCall = (supabase, name) => supabase.calls.find((c) => c.rpc === name)

describe('createStockApi', () => {
  it('saveSalesDay envoie toutes les quantités en nombres, zéros compris', async () => {
    const supabase = fakeSupabase()
    await createStockApi(supabase).saveSalesDay('2026-12-30', { 1: 3, 2: 0 }, 'Soirée')
    expect(rpcCall(supabase, 'save_sales_day').args).toEqual({
      p_day: '2026-12-30',
      p_items: [{ product_id: 1, quantity: 3 }, { product_id: 2, quantity: 0 }],
      p_note: 'Soirée',
    })
  })

  it('relaie un message de règle métier tel quel', async () => {
    const supabase = fakeSupabase({ rpc: { save_sales_day: { data: null, error: { code: 'P0001', message: 'Quantité invalide.' } } } })
    await expect(createStockApi(supabase).saveSalesDay('2026-12-30', { 1: 3 })).rejects.toThrow('Quantité invalide.')
  })

  it('traduit une coupure réseau', async () => {
    const supabase = fakeSupabase({ rpc: { receive_stock: { data: null, error: { message: 'TypeError: Failed to fetch' } } } })
    await expect(createStockApi(supabase).receiveStock(1, 24, '2026-12-30', '')).rejects.toThrow(/Connexion impossible/)
  })

  it('receiveStock et recordLoss envoient une note vide comme null', async () => {
    const supabase = fakeSupabase()
    const api = createStockApi(supabase)
    await api.receiveStock(1, 24, '2026-12-30', '  ')
    await api.recordLoss(1, 2, '2026-12-30', 'Casse')
    expect(rpcCall(supabase, 'receive_stock').args).toEqual({ p_product_id: 1, p_quantity: 24, p_day: '2026-12-30', p_note: null })
    expect(rpcCall(supabase, 'record_loss').args.p_note).toBe('Casse')
  })

  it('recordCount renvoie l’écart', async () => {
    const supabase = fakeSupabase({ rpc: { record_count: { data: -3, error: null } } })
    expect(await createStockApi(supabase).recordCount(1, 18, '')).toBe(-3)
  })

  it('getSalesDay d’une date inconnue renvoie une journée vide', async () => {
    const supabase = fakeSupabase({ tables: { sales_days: { data: null, error: null }, sales_day_items: { data: [], error: null } } })
    expect(await createStockApi(supabase).getSalesDay('2026-12-30')).toEqual({ exists: false, note: '', quantities: {}, prices: {} })
  })

  it('getSalesDay renvoie les quantités par produit', async () => {
    const supabase = fakeSupabase({
      tables: {
        sales_days: { data: { day: '2026-12-30', note: 'Soirée' }, error: null },
        sales_day_items: { data: [{ product_id: 1, quantity: 5, unit_price: 5000 }, { product_id: 2, quantity: 2, unit_price: 2000 }], error: null },
      },
    })
    expect(await createStockApi(supabase).getSalesDay('2026-12-30')).toEqual({
      exists: true, note: 'Soirée', quantities: { 1: 5, 2: 2 }, prices: { 1: 5000, 2: 2000 },
    })
  })

  it('saveProduct crée ou modifie selon la présence d’un identifiant', async () => {
    const supabase = fakeSupabase()
    const api = createStockApi(supabase)
    const product = { name: 'Bière', category: 'Bières', unit: 'bouteille', sellPrice: 5000, lowStockThreshold: 6 }
    await api.saveProduct(product)
    await api.saveProduct({ ...product, id: 4 })
    const [creation, edition] = supabase.calls
    expect(creation.ops[0]).toEqual(['insert', { name: 'Bière', category: 'Bières', unit: 'bouteille', sell_price: 5000, low_stock_threshold: 6 }])
    expect(edition.ops[0][0]).toBe('update')
    expect(edition.ops[1]).toEqual(['eq', 'id', 4])
  })

  it('loadStockOverview assemble les produits avec le stock et les ventes calculés par la base', async () => {
    const supabase = fakeSupabase({
      tables: { products: { data: [{ id: 1, name: 'Bière', active: true }, { id: 2, name: 'Eau', active: true }], error: null } },
      rpc: { stock_overview: { data: [{ product_id: 1, stock: 12, sold30: 4 }], error: null } },
    })
    const overview = await createStockApi(supabase).loadStockOverview('2026-12-31')
    expect(overview).toEqual({
      products: [{ id: 1, name: 'Bière', active: true, stock: 12, sold30: 4 }, { id: 2, name: 'Eau', active: true, stock: 0, sold30: 0 }],
    })
    expect(rpcCall(supabase, 'stock_overview').args).toEqual({ p_today: '2026-12-31' })
    expect(supabase.calls.map((c) => c.table ?? c.rpc).sort()).toEqual(['products', 'stock_overview'])
  })

  it('lit tous les produits, par pages', async () => {
    const supabase = fakeSupabase()
    await createStockApi(supabase).listProducts()
    expect(supabase.calls[0].ops).toContainEqual(['range', 0, 499])
  })
})
