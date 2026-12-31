import { describe, expect, it } from 'vitest'
import {
  bookingResources,
  buildBookingQuote,
  daysInclusive,
  depositFor,
  eachDay,
  findConflicts,
  nightsBetween,
  refundEligible,
  ticketLabel,
  ussdCode,
} from './booking.js'

const content = {
  prices: { privatisation: { jour: 200000, nuit: 200000 }, reception: { perDay: 150000, maxGuests: 50 }, meals: { platDuJour: 10000, platComplet: 20000 }, couple: 100000 },
  rooms: [
    { id: 'double', name: 'Chambre double', price: 45000, quantity: 1 },
    { id: 'twin', name: 'Chambre twin', price: 55000, quantity: 1 },
  ],
}

describe('dates', () => {
  it('compte les jours inclusifs et les nuits', () => {
    expect(daysInclusive('2027-01-10', '2027-01-10')).toBe(1)
    expect(daysInclusive('2027-01-30', '2027-02-02')).toBe(4)
    expect(nightsBetween('2027-01-10', '2027-01-12')).toBe(2)
    expect(nightsBetween('2027-01-10', '2027-01-10')).toBe(0)
  })
  it('liste les jours, bornes comprises, au changement de mois et d’année', () => {
    expect(eachDay('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  })
})

describe('acompte et ticket', () => {
  it('arrondit l’acompte à la centaine supérieure', () => {
    expect(depositFor(500000, 30)).toBe(150000)
    expect(depositFor(333334, 30)).toBe(100100)
    expect(depositFor(333333, 30)).toBe(100000)
  })
  it('formate le ticket sur 3 chiffres au moins', () => {
    expect(ticketLabel(4, 'CLT')).toBe('CLT-004')
    expect(ticketLabel(1234, 'CLT')).toBe('CLT-1234')
    expect(ticketLabel(7)).toBe('CLT-007')
  })
})

describe('buildBookingQuote', () => {
  it('privatisation : créneau × nombre de jours', () => {
    const q = buildBookingQuote({ formula: 'privatisation', start: '2027-01-10', end: '2027-01-11', slots: ['jour', 'nuit'] }, content)
    expect(q.total).toBe(800000)
    expect(q.lines).toHaveLength(2)
  })
  it('privatisation sans créneau : avertissement et total nul', () => {
    const q = buildBookingQuote({ formula: 'privatisation', start: '2027-01-10', end: '2027-01-10', slots: [] }, content)
    expect(q.total).toBe(0)
    expect(q.warnings).toContain('Choisissez la journée, la nuitée, ou les deux.')
  })
  it('réception externe : prix par jour × jours', () => {
    const q = buildBookingQuote({ formula: 'reception', provider: 'externe', start: '2027-01-10', end: '2027-01-12', guests: 30 }, content)
    expect(q.total).toBe(450000)
  })
  it('réception interne : sur devis, aucun prix en ligne', () => {
    const q = buildBookingQuote({ formula: 'reception', provider: 'interne', start: '2027-01-10', end: '2027-01-10' }, content)
    expect(q.total).toBe(0)
    expect(q.warnings[0]).toMatch(/sur devis/)
  })
  it('réception : avertit au-delà de la capacité', () => {
    const q = buildBookingQuote({ formula: 'reception', provider: 'externe', start: '2027-01-10', end: '2027-01-10', guests: 80 }, content)
    expect(q.warnings[0]).toMatch(/50 personnes maximum/)
  })
  it('chambre : prix × nuits, pack couple par nuit', () => {
    const q = buildBookingQuote({ formula: 'chambre', start: '2027-01-10', end: '2027-01-12', rooms: { twin: 1 }, couplePacks: 1 }, content)
    expect(q.total).toBe(55000 * 2 + 100000 * 2)
  })
  it('chambre sans nuit : avertissement', () => {
    const q = buildBookingQuote({ formula: 'chambre', start: '2027-01-10', end: '2027-01-10', rooms: { twin: 1 } }, content)
    expect(q.warnings).toContain('Une chambre se réserve pour au moins une nuit.')
  })
  it('ignore une chambre inconnue et des quantités absurdes', () => {
    const q = buildBookingQuote({ formula: 'chambre', start: '2027-01-10', end: '2027-01-11', rooms: { fantome: 3, double: -2 } }, content)
    expect(q.total).toBe(0)
  })
  it('repas : une seule fois pour la réservation', () => {
    const q = buildBookingQuote({ formula: 'reception', provider: 'externe', start: '2027-01-10', end: '2027-01-11', meals: { platDuJour: 2, platComplet: 1 } }, content)
    expect(q.total).toBe(300000 + 20000 + 20000)
  })
})

describe('bookingResources et findConflicts', () => {
  it('privatisation : ses créneaux chaque jour', () => {
    expect(bookingResources({ formula: 'privatisation', start: '2027-01-10', end: '2027-01-11', slots: ['jour'] })).toEqual([
      { day: '2027-01-10', resource: 'jour', qty: 1 },
      { day: '2027-01-11', resource: 'jour', qty: 1 },
    ])
  })
  it('réception : le créneau jour', () => {
    expect(bookingResources({ formula: 'reception', start: '2027-01-10', end: '2027-01-10' })).toEqual([{ day: '2027-01-10', resource: 'jour', qty: 1 }])
  })
  it('chambre : nuit par nuit, sans le jour du départ', () => {
    expect(bookingResources({ formula: 'chambre', start: '2027-01-10', end: '2027-01-12', rooms: { twin: 1 } })).toEqual([
      { day: '2027-01-10', resource: 'room:twin', qty: 1 },
      { day: '2027-01-11', resource: 'room:twin', qty: 1 },
    ])
  })
  it('trouve les jours déjà pris, y compris par un blocage « toute la journée »', () => {
    const usage = [
      { day: '2027-01-11', resource: 'jour', used: 1 },
      { day: '2027-01-12', resource: 'all', used: 1000 },
    ]
    const input = { formula: 'privatisation', start: '2027-01-10', end: '2027-01-12', slots: ['jour'] }
    expect(findConflicts(input, usage, {})).toEqual(['2027-01-11', '2027-01-12'])
  })
  it('respecte la capacité d’une chambre à plusieurs unités', () => {
    const usage = [{ day: '2027-01-10', resource: 'room:twin', used: 1 }]
    const input = { formula: 'chambre', start: '2027-01-10', end: '2027-01-11', rooms: { twin: 1 } }
    expect(findConflicts(input, usage, { twin: 1 })).toEqual(['2027-01-10'])
    expect(findConflicts(input, usage, { twin: 2 })).toEqual([])
  })
})

describe('code USSD et remboursement', () => {
  it('compose le code MVola avec chiffres seulement', () => {
    expect(ussdCode('034 00 000 00', 150000)).toBe('#111*1*2*2*0340000000*150000#')
    expect(ussdCode('0340000000', 99.9)).toBe('#111*1*2*2*0340000000*100#')
  })
  it('remboursement possible jusqu’à 2 jours avant le début', () => {
    expect(refundEligible('2027-01-20', '2027-01-18')).toBe(true)
    expect(refundEligible('2027-01-20', '2027-01-19')).toBe(false)
    expect(refundEligible('2027-01-20', '2027-01-20')).toBe(false)
    expect(refundEligible('2027-02-01', '2027-01-30')).toBe(true)
  })
})
