import { describe, expect, it, vi } from 'vitest'
import { respond } from './http.js'

const post = (body, headers = {}) => new Request('http://localhost/.netlify/functions/create-booking', { method: 'POST', body, headers })
const ok = async () => ({ status: 200, body: { booking: {} } })

describe('respond', () => {
  it('refuse une autre méthode que POST', async () => {
    const res = await respond(new Request('http://localhost/x'), ok, { supabase: {} })
    expect(res.status).toBe(405)
  })

  it('refuse un corps qui n’est pas du JSON', async () => {
    const res = await respond(post('{'), ok, { supabase: {} })
    expect(res.status).toBe(400)
  })

  it('refuse un corps de plus de 16 Ko, même avec peu de caractères', async () => {
    const handler = vi.fn(ok)
    const res = await respond(post(JSON.stringify({ message: 'é'.repeat(9000) })), handler, { supabase: {} })
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'Demande trop volumineuse.' })
    expect(handler).not.toHaveBeenCalled()
  })

  it('transmet le jeton et le corps au cœur', async () => {
    const handler = vi.fn(ok)
    await respond(post('{"a":1}', { authorization: 'Bearer jeton-x' }), handler, { supabase: {} })
    expect(handler.mock.calls[0][0]).toEqual({ token: 'jeton-x', body: { a: 1 } })
  })

  it('journalise une erreur 500 sans jeton ni message', async () => {
    const logger = { error: vi.fn() }
    const crash = async () => {
      throw new Error('secret 0340000000')
    }
    const res = await respond(post('{}', { authorization: 'Bearer jeton-x' }), crash, { supabase: {}, logger })
    expect(res.status).toBe(500)
    expect(logger.error).toHaveBeenCalledTimes(1)
    const logged = JSON.stringify(logger.error.mock.calls)
    expect(logged).toContain('create-booking')
    expect(logged).not.toMatch(/secret|0340000000|jeton-x/)
  })
})
