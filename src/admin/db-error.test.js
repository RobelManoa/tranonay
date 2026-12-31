import { describe, expect, it } from 'vitest'
import { dbErrorMessage } from './db-error.js'

describe('dbErrorMessage', () => {
  it('relaie tel quel un message de règle métier (P0001)', () => {
    expect(dbErrorMessage({ code: 'P0001', message: 'Quantité invalide.' })).toBe('Quantité invalide.')
  })
  it('traduit une erreur réseau', () => {
    const expected = 'Connexion impossible. Vérifiez votre connexion internet puis réessayez.'
    expect(dbErrorMessage(new TypeError('Failed to fetch'))).toBe(expected)
    expect(dbErrorMessage({ message: 'TypeError: Failed to fetch', code: '' })).toBe(expected)
    expect(dbErrorMessage({ name: 'AuthRetryableFetchError', message: 'x' })).toBe(expected)
    expect(dbErrorMessage({ message: 'Load failed' })).toBe(expected)
  })
  it('traduit un accès refusé ou une session expirée', () => {
    const expected = "Votre session a expiré ou n'est plus autorisée. Reconnectez-vous."
    expect(dbErrorMessage({ code: '42501', message: 'permission denied for table products' })).toBe(expected)
    expect(dbErrorMessage({ code: 'PGRST301', message: 'JWT expired' })).toBe(expected)
    expect(dbErrorMessage({ status: 401, message: 'x' })).toBe(expected)
  })
  it('traduit un nom déjà utilisé', () => {
    expect(dbErrorMessage({ code: '23505', message: 'duplicate key value violates unique constraint "products_name_key"' }))
      .toBe('Ce nom existe déjà.')
  })
  it('ne montre jamais un message technique brut', () => {
    const message = dbErrorMessage({ code: '23503', message: 'update or delete on table "products" violates foreign key constraint' })
    expect(message).toBe('Une erreur est survenue. Réessayez dans un instant.')
    expect(dbErrorMessage(undefined)).toBe('Une erreur est survenue. Réessayez dans un instant.')
  })
})
