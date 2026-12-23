import { describe, expect, it } from 'vitest'
import { validateCode, validateEmail, validateSignupPassword } from './validation.js'

describe('validateEmail', () => {
  it.each(['', '   ', 'sans-arobase', 'a@', '@b.c'])('refuse %j', (value) => {
    expect(validateEmail(value)).toEqual(expect.any(String))
  })
  it('accepte une adresse correcte', () => {
    expect(validateEmail('a@b.c')).toBeNull()
    expect(validateEmail('  Jean.Dupont@Example.com ')).toBeNull()
  })
})

describe('validateSignupPassword', () => {
  it('refuse 9 caractères, accepte 10', () => {
    expect(validateSignupPassword('123456789')).toMatch(/10 caractères/)
    expect(validateSignupPassword('1234567890')).toBeNull()
  })
  it('refuse un mot de passe vide', () => {
    expect(validateSignupPassword('')).toEqual(expect.any(String))
  })
})

describe('validateCode', () => {
  it.each(['12345', '1234567', '12a456', ' 123456', ''])('refuse %j', (value) => {
    expect(validateCode(value)).toBe('Le code comporte 6 chiffres.')
  })
  it('accepte 6 chiffres', () => {
    expect(validateCode('123456')).toBeNull()
  })
})
