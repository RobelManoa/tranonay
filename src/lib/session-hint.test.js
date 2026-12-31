// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { hasSessionHint } from './session-hint.js'

afterEach(() => localStorage.clear())

describe('hasSessionHint', () => {
  it('est faux sans session enregistrée', () => {
    expect(hasSessionHint()).toBe(false)
  })

  it('est vrai quand une session Supabase est enregistrée dans le navigateur', () => {
    localStorage.setItem('sb-127-auth-token', JSON.stringify({ access_token: 'x' }))
    expect(hasSessionHint()).toBe(true)
  })

  it('ignore les autres clés et les valeurs vides', () => {
    localStorage.setItem('autre', 'x')
    localStorage.setItem('sb-127-auth-token', '')
    expect(hasSessionHint()).toBe(false)
  })
})
