import { describe, expect, it } from 'vitest'
import { parseOptionalQuantity, parseQuantity, pluralize } from './quantity.js'

describe('parseQuantity', () => {
  it('accepte un entier, avec ou sans zéros ou espaces autour', () => {
    expect(parseQuantity('7')).toEqual({ value: 7 })
    expect(parseQuantity(' 007 ')).toEqual({ value: 7 })
    expect(parseQuantity('0')).toEqual({ value: 0 })
  })
  it('refuse une saisie vide', () => {
    expect(parseQuantity('')).toEqual({ error: 'Saisissez une quantité.' })
    expect(parseQuantity('   ')).toEqual({ error: 'Saisissez une quantité.' })
  })
  it.each(['2,5', '2.5', '-3', 'abc', '1e3', '12 3'])('refuse « %s »', (raw) => {
    expect(parseQuantity(raw)).toEqual({ error: 'Saisissez un nombre entier.' })
  })
  it('refuse une valeur sous le minimum demandé', () => {
    expect(parseQuantity('0', { min: 1 })).toEqual({ error: 'La quantité doit être au moins 1.' })
    expect(parseQuantity('1', { min: 1 })).toEqual({ value: 1 })
  })
  it('refuse un nombre trop grand', () => {
    expect(parseQuantity('99999999999')).toEqual({ error: 'Saisissez un nombre entier.' })
  })
})

describe('pluralize', () => {
  it('met l’unité au pluriel au-delà de un', () => {
    expect(pluralize('bouteille', 1)).toBe('bouteille')
    expect(pluralize('bouteille', 3)).toBe('bouteilles')
    expect(pluralize('verre', 0)).toBe('verre')
  })
  it('ne double pas un s ou un x final', () => {
    expect(pluralize('pots', 5)).toBe('pots')
    expect(pluralize('noix', 5)).toBe('noix')
  })
})

describe('parseOptionalQuantity', () => {
  it('compte une saisie vide pour 0', () => {
    expect(parseOptionalQuantity('')).toEqual({ value: 0 })
    expect(parseOptionalQuantity('  ')).toEqual({ value: 0 })
    expect(parseOptionalQuantity(undefined)).toEqual({ value: 0 })
  })
  it('lit un entier et refuse le reste', () => {
    expect(parseOptionalQuantity('12')).toEqual({ value: 12 })
    expect(parseOptionalQuantity('1,5')).toEqual({ error: 'Saisissez un nombre entier.' })
  })
})
