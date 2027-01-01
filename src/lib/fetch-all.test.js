import { describe, expect, it, vi } from 'vitest'
import { fetchAll } from './fetch-all.js'

const source = (total) => {
  const rows = Array.from({ length: total }, (_, i) => i)
  return vi.fn(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }))
}

describe('fetchAll', () => {
  it.each([[0, 1], [499, 1], [500, 2], [1200, 3]])('%i lignes : %i appel(s), rien de perdu', async (total, calls) => {
    const page = source(total)
    const { data, error } = await fetchAll(page)
    expect(error).toBeNull()
    expect(data).toHaveLength(total)
    expect(page).toHaveBeenCalledTimes(calls)
  })

  it('demande des tranches contiguës', async () => {
    const page = source(1200)
    await fetchAll(page)
    expect(page.mock.calls).toEqual([[0, 499], [500, 999], [1000, 1499]])
  })

  it('renvoie l’erreur d’une page sans données partielles', async () => {
    const page = vi.fn(async (from) => (from === 0 ? { data: Array(500).fill(1), error: null } : { data: null, error: { code: '57014' } }))
    expect(await fetchAll(page)).toEqual({ data: null, error: { code: '57014' } })
  })
})
