import { describe, expect, it } from 'vitest'
import { addDays, isFutureDay, todayInAntananarivo } from './dates.js'

describe('todayInAntananarivo', () => {
  it('passe au lendemain à 21 h UTC (minuit à Antananarivo)', () => {
    expect(todayInAntananarivo(new Date('2026-12-31T21:30:00Z'))).toBe('2027-01-01')
  })
  it('reste sur le même jour juste avant minuit local', () => {
    expect(todayInAntananarivo(new Date('2026-12-31T20:59:00Z'))).toBe('2026-12-31')
  })
})

describe('addDays', () => {
  it('passe d’une année à l’autre', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
  it('gère le 29 février d’une année bissextile', () => {
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29')
  })
})

describe('isFutureDay', () => {
  const now = new Date('2026-12-31T10:00:00Z')
  it('est vrai pour demain', () => expect(isFutureDay('2027-01-01', now)).toBe(true))
  it('est faux pour aujourd’hui et hier', () => {
    expect(isFutureDay('2026-12-31', now)).toBe(false)
    expect(isFutureDay('2026-12-30', now)).toBe(false)
  })
})
