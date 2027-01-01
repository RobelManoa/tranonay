import { getSupabase } from '../../lib/supabase.js'
import { fetchAll } from '../../lib/fetch-all.js'
import { unwrap } from '../db-error.js'
import { addDays } from './dates.js'

const noteOrNull = (note) => (String(note ?? '').trim() === '' ? null : String(note).trim())

export function createStockApi(supabase) {
  const rpc = async (name, args) => unwrap(await supabase.rpc(name, args))

  return {
    async listProducts() {
      return unwrap(await fetchAll((from, to) => supabase.from('products').select('*').order('position').order('name').order('id').range(from, to)))
    },

    async saveProduct({ id, name, category, unit, sellPrice, lowStockThreshold }) {
      const row = { name, category, unit, sell_price: sellPrice, low_stock_threshold: lowStockThreshold }
      if (id) unwrap(await supabase.from('products').update(row).eq('id', id))
      else unwrap(await supabase.from('products').insert(row))
    },

    async setProductActive(id, active) {
      unwrap(await supabase.from('products').update({ active }).eq('id', id))
    },

    async getSalesDay(day) {
      const header = unwrap(await supabase.from('sales_days').select('day, note').eq('day', day).maybeSingle())
      const items = unwrap(await supabase.from('sales_day_items').select('product_id, quantity, unit_price').eq('day', day))
      const quantities = {}
      const prices = {}
      for (const item of items ?? []) {
        quantities[item.product_id] = item.quantity
        prices[item.product_id] = item.unit_price
      }
      return { exists: Boolean(header), note: header?.note ?? '', quantities, prices }
    },

    async saveSalesDay(day, quantities, note = '') {
      const items = Object.entries(quantities).map(([productId, quantity]) => ({ product_id: Number(productId), quantity: Number(quantity) }))
      await rpc('save_sales_day', { p_day: day, p_items: items, p_note: noteOrNull(note) })
    },

    async loadStockOverview(today) {
      const since = addDays(today, -30)
      const [products, stock, salesItems, salesDays] = await Promise.all([
        this.listProducts(),
        supabase.from('product_stock').select('product_id, quantity').then(unwrap),
        supabase.from('sales_day_items').select('day, product_id, quantity').gte('day', since).then(unwrap),
        supabase.from('sales_days').select('day').gte('day', since).then(unwrap),
      ])
      const stockOf = new Map(stock.map((row) => [row.product_id, row.quantity]))
      return {
        products: products.map((product) => ({ ...product, stock: stockOf.get(product.id) ?? 0 })),
        salesItems: salesItems.map((item) => ({ day: item.day, productId: item.product_id, quantity: item.quantity })),
        enteredDays: salesDays.map((row) => row.day),
      }
    },

    async receiveStock(productId, quantity, day, note = '') {
      await rpc('receive_stock', { p_product_id: productId, p_quantity: quantity, p_day: day, p_note: noteOrNull(note) })
    },

    async recordLoss(productId, quantity, day, note = '') {
      await rpc('record_loss', { p_product_id: productId, p_quantity: quantity, p_day: day, p_note: noteOrNull(note) })
    },

    /** Inventaire : renvoie l'écart (constaté − théorique). */
    async recordCount(productId, counted, note = '') {
      return rpc('record_count', { p_product_id: productId, p_counted: counted, p_note: noteOrNull(note) })
    },
  }
}

export const getStockApi = () => createStockApi(getSupabase())
