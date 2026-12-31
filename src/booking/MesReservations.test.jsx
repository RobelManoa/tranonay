// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = { getInfo: vi.fn(), listMyBookings: vi.fn(), declareTransfer: vi.fn(), cancellationPreview: vi.fn(), requestCancellation: vi.fn() }
vi.mock('../components/Seo.jsx', () => ({ default: () => null }))
vi.mock('./api.js', () => ({ getBookingApi: () => api }))
vi.mock('./useCustomer.js', () => ({ useCustomer: () => ({ status: 'ready', error: '' }), useNow: () => new Date('2026-12-31T10:00:00Z').getTime() }))

const { Component: MesReservations } = await import('./MesReservations.jsx')
const { Component: Recu } = await import('./Recu.jsx')

const INFO = { open: true, ticket_prefix: 'CLT', mobile_money_number: '0340000000', mobile_money_holder: 'TITULAIRE TEST', receipt_company_name: 'Tranonay SARL', receipt_nif: '123', receipt_stat: '', receipt_address: '' }
const booking = (extra = {}) => ({
  id: 'b1', ticket_number: 4, formula: 'privatisation', start_date: '2027-01-20', end_date: '2027-01-20', slots: ['jour'], rooms: {}, total: 200000,
  deposit_percent: 30, deposit_amount: 60000, status: 'awaiting_transfer', hold_expires_at: '2026-12-31T12:00:00Z', quote: { lines: [{ label: 'Privatisation, journée', amount: 200000 }] },
  contact_name: 'Client Test', contact_phone: '0341234567', ...extra,
})

beforeEach(() => {
  api.getInfo.mockResolvedValue(INFO)
  api.listMyBookings.mockResolvedValue([booking()])
  api.declareTransfer.mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const renderList = () => render(<MemoryRouter><MesReservations /></MemoryRouter>)

describe('MesReservations', () => {
  it('invite à réserver quand il n’y a aucun ticket', async () => {
    api.listMyBookings.mockResolvedValue([])
    renderList()
    expect(await screen.findByText("Vous n'avez pas encore de réservation.")).toBeTruthy()
  })

  it('affiche le ticket en attente avec le code MVola et le compte à rebours', async () => {
    renderList()
    const ticket = await screen.findByRole('article', { name: 'Ticket CLT-004' })
    expect(within(ticket).getByLabelText('Code MVola').textContent).toBe('#111*1*2*2*0340000000*60000#')
    expect(within(ticket).getByText(/Temps restant : 2 h 00 min 00 s/)).toBeTruthy()
  })

  it('ne propose plus le paiement quand le délai est écoulé, même si le statut reçu est encore « en attente »', async () => {
    api.listMyBookings.mockResolvedValue([booking({ hold_expires_at: '2026-12-31T09:00:00Z' })])
    renderList()
    const ticket = await screen.findByRole('article', { name: 'Ticket CLT-004' })
    expect(within(ticket).queryByLabelText('Code MVola')).toBeNull()
    expect(within(ticket).queryByRole('button', { name: /J'ai envoyé l'acompte/ })).toBeNull()
    expect(within(ticket).getByText(/Le délai est écoulé/)).toBeTruthy()
  })

  it('déclare le transfert une seule fois puis recharge', async () => {
    api.declareTransfer.mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 50)))
    renderList()
    const button = await screen.findByRole('button', { name: /J'ai envoyé l'acompte/ })
    api.listMyBookings.mockResolvedValue([booking({ status: 'transfer_declared' })])
    await userEvent.dblClick(button)
    await waitFor(() => expect(screen.getByText(/Nous vérifions votre transfert/)).toBeTruthy())
    expect(api.declareTransfer).toHaveBeenCalledTimes(1)
  })

  it('annule un ticket non payé après confirmation', async () => {
    api.cancellationPreview.mockResolvedValue({ kind: 'release' })
    api.requestCancellation.mockResolvedValue({ status: 'cancelled', refund_eligible: false })
    renderList()
    await userEvent.click(await screen.findByRole('button', { name: 'Annuler ce ticket' }))
    expect(await screen.findByText(/sera annulé et les dates libérées/)).toBeTruthy()
    api.listMyBookings.mockResolvedValue([booking({ status: 'cancelled' })])
    await userEvent.click(screen.getByRole('button', { name: "Confirmer l'annulation" }))
    await waitFor(() => expect(api.requestCancellation).toHaveBeenCalledWith('b1'))
  })

  it('annonce le remboursement prévu ou non avant de confirmer l’annulation d’une réservation payée', async () => {
    api.listMyBookings.mockResolvedValue([booking({ status: 'confirmed', amount_received: 60000 })])
    api.cancellationPreview.mockResolvedValue({ kind: 'request', eligible: false })
    renderList()
    await userEvent.click(await screen.findByRole('button', { name: "Demander l'annulation" }))
    expect(await screen.findByText(/l'acompte ne sera pas remboursé/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Renoncer' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('Recu', () => {
  const renderReceipt = (ticket = 'CLT-004') =>
    render(<MemoryRouter initialEntries={[`/mes-reservations/${ticket}/recu`]}><Routes><Route path="/mes-reservations/:ticket/recu" element={<Recu />} /></Routes></MemoryRouter>)

  it('affiche le reçu d’une réservation confirmée', async () => {
    api.listMyBookings.mockResolvedValue([booking({ status: 'confirmed', amount_received: 60000, confirmed_at: '2026-12-31T08:00:00Z' })])
    renderReceipt()
    const receipt = await screen.findByRole('article', { name: "Reçu d'acompte" })
    const text = receipt.textContent.replace(/\s/g, ' ')
    expect(text).toContain('Reçu d\'acompte CLT-004')
    expect(text).toContain('Tranonay SARL')
    expect(text).toContain('NIF : 123')
    expect(text).toContain('Acompte reçu : 60 000 Ar')
    expect(text).toContain('Reste à payer sur place : 140 000 Ar')
  })

  it('garde le titre du reçu hors des éléments masqués à l’impression et date la validation à Antananarivo', async () => {
    api.listMyBookings.mockResolvedValue([booking({ status: 'confirmed', amount_received: 60000, confirmed_at: '2026-12-31T22:30:00Z' })])
    renderReceipt()
    const receipt = await screen.findByRole('article', { name: "Reçu d'acompte" })
    expect(receipt.querySelector('header')).toBeNull()
    expect(receipt.textContent).toContain('Validé le 1 janvier 2027')
  })

  it('refuse un reçu tant que la réservation n’est pas confirmée', async () => {
    renderReceipt()
    expect((await screen.findByRole('alert')).textContent).toContain('Reçu indisponible')
  })
})
