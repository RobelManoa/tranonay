// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = {
  getInfo: vi.fn(),
  loadProfile: vi.fn(),
  getAvailability: vi.fn(),
  saveProfile: vi.fn(),
  createBooking: vi.fn(),
  listMyBookings: vi.fn(),
  declareTransfer: vi.fn(),
  cancellationPreview: vi.fn(),
  requestCancellation: vi.fn(),
}
vi.mock('../components/Seo.jsx', () => ({ default: () => null }))
vi.mock('./api.js', () => ({ getBookingApi: () => api }))
vi.mock('./useCustomer.js', () => ({ useCustomer: () => ({ status: 'ready', error: '' }), useNow: () => new Date('2026-12-31T10:00:00Z').getTime() }))

const { Component: Reserver } = await import('./Reserver.jsx')

const INFO = {
  open: true, deposit_percent: 30, hold_minutes: 120, ticket_prefix: 'CLT', mobile_money_number: '0340000000', mobile_money_holder: 'TITULAIRE TEST',
  cancellation_policy: 'Texte de la politique.',
}
const BOOKING = {
  id: 'b1', ticket_number: 4, formula: 'privatisation', start_date: '2026-12-31', end_date: '2026-12-31', slots: ['jour'], rooms: {}, total: 200000,
  deposit_percent: 30, deposit_amount: 60000, status: 'awaiting_transfer', hold_expires_at: '2026-12-31T12:00:00Z',
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-31T10:00:00Z'))
  api.getInfo.mockResolvedValue(INFO)
  api.loadProfile.mockResolvedValue({ fullName: 'Client Test', phone: '0341234567' })
  api.getAvailability.mockResolvedValue([])
  api.createBooking.mockResolvedValue(BOOKING)
  api.saveProfile.mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

const click = (name) => userEvent.click(screen.getByRole('button', { name }))

async function openPage() {
  render(<MemoryRouter><Reserver /></MemoryRouter>)
  await screen.findByText('Que souhaitez-vous réserver ?')
}

async function toRecap() {
  await openPage()
  await click(/Privatisation et piscine/)
  await click(/^31 décembre 2026/)
  await click('Continuer')
  await click('Voir le récapitulatif')
}

describe('Reserver', () => {
  it('annonce que les réservations ne sont pas encore ouvertes', async () => {
    api.getInfo.mockResolvedValue({ ...INFO, open: false })
    render(<MemoryRouter><Reserver /></MemoryRouter>)
    expect(await screen.findByText('Réservations bientôt ouvertes')).toBeTruthy()
  })

  it('demande d’abord le profil, puis propose les offres', async () => {
    api.loadProfile.mockResolvedValueOnce(null).mockResolvedValue({ fullName: 'Rakoto', phone: '0341234567' })
    render(<MemoryRouter><Reserver /></MemoryRouter>)
    await userEvent.type(await screen.findByLabelText('Nom complet'), 'Rakoto Jean')
    await userEvent.type(screen.getByLabelText(/Téléphone/), '034 12 345 67')
    await click('Continuer')
    expect(api.saveProfile).toHaveBeenCalledWith({ fullName: 'Rakoto Jean', phone: '034 12 345 67' })
    expect(await screen.findByText('Que souhaitez-vous réserver ?')).toBeTruthy()
  })

  it('privatisation : récapitulatif avec total, acompte et reste à payer', async () => {
    await toRecap()
    expect(screen.getByText(/Total :/).textContent.replace(/\s/g, ' ')).toContain('200 000 Ar')
    expect(screen.getByText(/Acompte à envoyer \(30 %\)/).textContent.replace(/\s/g, ' ')).toContain('60 000 Ar')
    expect(screen.getByText(/Reste à payer sur place/).textContent.replace(/\s/g, ' ')).toContain('140 000 Ar')
  })

  it('exige d’accepter la politique d’annulation avant de valider', async () => {
    await toRecap()
    const submit = screen.getByRole('button', { name: 'Valider ma réservation' })
    expect(submit.disabled).toBe(true)
    await userEvent.click(screen.getByLabelText(/j'accepte la politique/i))
    expect(submit.disabled).toBe(false)
  })

  it('prend un seul ticket malgré un double clic, puis affiche le ticket et le code MVola', async () => {
    api.createBooking.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(BOOKING), 50)))
    await toRecap()
    await userEvent.click(screen.getByLabelText(/j'accepte la politique/i))
    const submit = screen.getByRole('button', { name: 'Valider ma réservation' })
    await userEvent.dblClick(submit)
    const ticket = await screen.findByRole('article', { name: 'Ticket CLT-004' })
    expect(api.createBooking).toHaveBeenCalledTimes(1)
    const request = api.createBooking.mock.calls[0][0]
    expect(request).toMatchObject({ formula: 'privatisation', start: '2026-12-31', end: '2026-12-31', slots: ['jour'] })
    expect(request.idempotencyKey.length).toBeGreaterThanOrEqual(8)
    expect(request).not.toHaveProperty('total')
    expect(within(ticket).getByLabelText('Code MVola').textContent).toBe('#111*1*2*2*0340000000*60000#')
    expect(within(ticket).getByRole('button', { name: /J'ai envoyé l'acompte/ })).toBeTruthy()
  })

  it('garde la même clé pour la même demande et en change quand la demande change (perte de réponse)', async () => {
    api.createBooking.mockRejectedValueOnce(new Error('Connexion impossible.')).mockRejectedValueOnce(new Error('Connexion impossible.')).mockResolvedValue(BOOKING)
    await toRecap()
    await userEvent.click(screen.getByLabelText(/j'accepte la politique/i))
    await click('Valider ma réservation')
    await screen.findByRole('alert')
    await click('Valider ma réservation')
    await screen.findByRole('alert')
    const [first, second] = api.createBooking.mock.calls.map(([request]) => request.idempotencyKey)
    expect(second).toBe(first)
    await click('Retour')
    await userEvent.type(screen.getByLabelText('Message (facultatif)'), 'Autre demande')
    await click('Voir le récapitulatif')
    await click('Valider ma réservation')
    await screen.findByRole('article', { name: 'Ticket CLT-004' })
    expect(api.createBooking.mock.calls[2][0].idempotencyKey).not.toBe(first)
  })

  it('« Date déjà prise » ramène au calendrier sans perdre les options', async () => {
    api.createBooking.mockRejectedValue(Object.assign(new Error('Date déjà prise.'), { days: ['2026-12-31'] }))
    await openPage()
    await click(/Privatisation et piscine/)
    await click(/^31 décembre 2026/)
    await click('Continuer')
    await userEvent.type(screen.getByLabelText('Message (facultatif)'), 'Anniversaire surprise')
    await click('Voir le récapitulatif')
    await userEvent.click(screen.getByLabelText(/j'accepte la politique/i))
    api.getAvailability.mockResolvedValue([{ day: '2026-12-31', resource: 'jour', used: 1 }])
    await click('Valider ma réservation')
    expect((await screen.findByRole('alert')).textContent).toContain('Date déjà prise')
    expect(screen.getByRole('region', { name: 'Choix des dates' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Continuer' }).disabled).toBe(true)
  })

  it('réception interne : devis WhatsApp, pas de calendrier', async () => {
    await openPage()
    await click(/Salle de réception/)
    await click(/^Interne/)
    expect(screen.getByRole('link', { name: 'Demander un devis sur WhatsApp' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\//)
    expect(screen.getByRole('button', { name: 'Continuer' }).disabled).toBe(true)
  })

  it('chambre : les questions suivent les attributs des chambres', async () => {
    await openPage()
    await click(/Chambre sur place/)
    await click('Salle de bain commune')
    expect(screen.getByRole('button', { name: 'Un grand lit' })).toBeTruthy()
    await click('Un grand lit')
    const group = screen.getByRole('group', { name: /Chambres disponibles/ })
    expect(within(group).getAllByRole('button')).toHaveLength(2)
    await click('Lit twin (2 lits)')
    expect(within(screen.getByRole('group', { name: /Chambres disponibles/ })).getAllByRole('button')).toHaveLength(1)
    await click('Salle de bain individuelle')
    expect(screen.queryByRole('button', { name: 'Lit twin (2 lits)' })).toBeNull()
    expect(within(screen.getByRole('group', { name: /Chambres disponibles/ })).getByRole('button', { name: /Chambre double, toilette privée/ })).toBeTruthy()
  })
})
