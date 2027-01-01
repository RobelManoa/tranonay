import { SITE_URL } from './site.js'
import { describe, expect, it } from 'vitest'
import * as site from './site.js'

describe('site.js lit directement content.seed.json', () => {
  it('expose les données de la vitrine', () => {
    expect(site.rooms).toHaveLength(4)
    expect(site.prices.reception.perDay).toBe(150000)
    expect(site.pages[0].path).toBe('/')
    expect(site.business).toBeDefined()
  })

  it("n'exporte plus contentVersion", () => {
    expect('contentVersion' in site).toBe(false)
  })
})

describe('SITE_URL', () => {
  it('utilise l’adresse de production', () => {
    expect(SITE_URL).toBe('https://tranonayy.netlify.app')
  })
})
