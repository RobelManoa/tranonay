import { describe, expect, it } from 'vitest'
import { fakeSupabase } from '../fake-supabase.js'
import { createEquipmentApi } from './api.js'

const rpcCall = (supabase, name) => supabase.calls.find((c) => c.rpc === name)

describe('createEquipmentApi', () => {
  it('createItem envoie une valeur vide comme null et les quantités en nombres', async () => {
    const supabase = fakeSupabase({ rpc: { create_equipment_item: { data: 7, error: null } } })
    const id = await createEquipmentApi(supabase).createItem({
      name: 'Chaise', category: 'Mobilier', replacementValue: '', quantities: { 10: 80, 11: 0 },
    })
    expect(id).toBe(7)
    expect(rpcCall(supabase, 'create_equipment_item').args).toEqual({
      p_name: 'Chaise',
      p_category: 'Mobilier',
      p_replacement_value: null,
      p_quantities: [{ location_id: 10, quantity: 80 }, { location_id: 11, quantity: 0 }],
    })
  })

  it('moveEquipment relaie le message du serveur', async () => {
    const supabase = fakeSupabase({
      rpc: { move_equipment: { data: null, error: { code: 'P0001', message: "Il n'y a que 50 à cet endroit." } } },
    })
    await expect(createEquipmentApi(supabase).moveEquipment(1, 10, 11, 500, '2026-12-30', '')).rejects.toThrow("Il n'y a que 50 à cet endroit.")
  })

  it('removeEquipment envoie le type de retrait', async () => {
    const supabase = fakeSupabase()
    await createEquipmentApi(supabase).removeEquipment(1, 10, 6, 'breakage', '2026-12-30', 'Mariage')
    expect(rpcCall(supabase, 'remove_equipment').args).toEqual({
      p_item_id: 1, p_location_id: 10, p_quantity: 6, p_kind: 'breakage', p_day: '2026-12-30', p_note: 'Mariage',
    })
  })

  it('countEquipment renvoie l’écart', async () => {
    const supabase = fakeSupabase({ rpc: { count_equipment: { data: -2, error: null } } })
    expect(await createEquipmentApi(supabase).countEquipment(1, 10, 48, '2026-12-30', '')).toBe(-2)
  })

  it('saveItem envoie une valeur de remplacement vide comme null', async () => {
    const supabase = fakeSupabase()
    await createEquipmentApi(supabase).saveItem({ id: 3, name: 'Table', category: 'Mobilier', replacementValue: '' })
    expect(supabase.calls[0].ops[0]).toEqual(['update', { name: 'Table', category: 'Mobilier', replacement_value: null }])
  })

  it('loadEquipmentStock renvoie les lignes de la vue', async () => {
    const rows = [{ item_id: 1, location_id: 10, quantity: 80 }]
    const supabase = fakeSupabase({ tables: { equipment_stock: { data: rows, error: null } } })
    expect(await createEquipmentApi(supabase).loadEquipmentStock()).toEqual(rows)
  })

  it('une erreur réseau devient un message de connexion', async () => {
    const supabase = fakeSupabase({ tables: { equipment_items: { data: null, error: { message: 'TypeError: Failed to fetch' } } } })
    await expect(createEquipmentApi(supabase).listItems()).rejects.toThrow(/Connexion impossible/)
  })

  it('lit les articles, le stock et les mouvements en entier, par pages', async () => {
    const supabase = fakeSupabase()
    const api = createEquipmentApi(supabase)
    await api.listItems()
    await api.loadEquipmentStock()
    await api.loadRecentMovements('2026-12-01')
    for (const call of supabase.calls) expect(call.ops).toContainEqual(['range', 0, 499])
  })
})
