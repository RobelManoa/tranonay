import { getSupabase } from '../../lib/supabase.js'
import { fetchAll } from '../../lib/fetch-all.js'
import { unwrap } from '../db-error.js'

const noteOrNull = (note) => (String(note ?? '').trim() === '' ? null : String(note).trim())
const valueOrNull = (value) => (value === '' || value === null || value === undefined ? null : Number(value))

export function createEquipmentApi(supabase) {
  const rpc = async (name, args) => unwrap(await supabase.rpc(name, args))

  return {
    async listLocations() {
      return unwrap(await supabase.from('equipment_locations').select('*').order('position').order('name'))
    },

    async saveLocation({ id, name }) {
      if (id) unwrap(await supabase.from('equipment_locations').update({ name }).eq('id', id))
      else {
        const existing = unwrap(await supabase.from('equipment_locations').select('position').order('position', { ascending: false }).limit(1))
        const position = (existing?.[0]?.position ?? -1) + 1
        unwrap(await supabase.from('equipment_locations').insert({ name, position }))
      }
    },

    async setLocationActive(id, active) {
      unwrap(await supabase.from('equipment_locations').update({ active }).eq('id', id))
    },

    async listItems() {
      return unwrap(await fetchAll((from, to) => supabase.from('equipment_items').select('*').order('name').order('id').range(from, to)))
    },

    async loadEquipmentStock() {
      return unwrap(
        await fetchAll((from, to) => supabase.from('equipment_stock').select('item_id, location_id, quantity').order('item_id').order('location_id').range(from, to)),
      )
    },

    /** Mouvements depuis un jour donné (pour la valeur de la casse et des pertes). */
    async loadRecentMovements(sinceDay) {
      return unwrap(
        await fetchAll((from, to) =>
          supabase.from('equipment_movements').select('item_id, kind, quantity, day').in('kind', ['breakage', 'loss']).gte('day', sinceDay).order('id').range(from, to),
        ),
      )
    },

    async listItemMovements(itemId, limit = 20) {
      return unwrap(
        await supabase
          .from('equipment_movements')
          .select('id, location_id, kind, quantity, day, note, created_at')
          .eq('item_id', itemId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(limit),
      )
    },

    async createItem({ name, category, replacementValue, quantities }) {
      const list = Object.entries(quantities).map(([locationId, quantity]) => ({ location_id: Number(locationId), quantity: Number(quantity) }))
      return rpc('create_equipment_item', {
        p_name: name,
        p_category: category,
        p_replacement_value: valueOrNull(replacementValue),
        p_quantities: list,
      })
    },

    async saveItem({ id, name, category, replacementValue }) {
      unwrap(await supabase.from('equipment_items').update({ name, category, replacement_value: valueOrNull(replacementValue) }).eq('id', id))
    },

    async setItemActive(id, active) {
      unwrap(await supabase.from('equipment_items').update({ active }).eq('id', id))
    },

    async addEquipment(itemId, locationId, quantity, day, note = '') {
      await rpc('add_equipment', { p_item_id: itemId, p_location_id: locationId, p_quantity: quantity, p_day: day, p_note: noteOrNull(note) })
    },

    async removeEquipment(itemId, locationId, quantity, kind, day, note = '') {
      await rpc('remove_equipment', {
        p_item_id: itemId, p_location_id: locationId, p_quantity: quantity, p_kind: kind, p_day: day, p_note: noteOrNull(note),
      })
    },

    async moveEquipment(itemId, fromId, toId, quantity, day, note = '') {
      await rpc('move_equipment', { p_item_id: itemId, p_from: fromId, p_to: toId, p_quantity: quantity, p_day: day, p_note: noteOrNull(note) })
    },

    /** Inventaire : renvoie l'écart (constaté − théorique). */
    async countEquipment(itemId, locationId, counted, day, note = '') {
      return rpc('count_equipment', { p_item_id: itemId, p_location_id: locationId, p_counted: counted, p_day: day, p_note: noteOrNull(note) })
    },
  }
}

export const getEquipmentApi = () => createEquipmentApi(getSupabase())
