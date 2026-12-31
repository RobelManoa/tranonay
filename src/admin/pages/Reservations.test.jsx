// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = {
  refresh: vi.fn(), pendingCount: vi.fn(), list: vi.fn(), get: vi.fn(), confirm: vi.fn(), refuse: vi.fn(), cancel: vi.fn(),
  markRefunded: vi.fn(), saveNote: vi.fn(), reschedule: vi.fn(),
}
vi.mock('../bookings/api.js', async (importOriginal) => ({ ...(await importOriginal()), getBookingsAdminApi: () => api }))

const { Component: Reservations } = await import('./Reservations.jsx')
const { Component: Reservation } = await import('./Reservation.jsx')

const booking = (extra = {}) => ({
  id: 'b1', ticket_number: 4, formula: 'privatisation', start_date: '2027-01-20', end_date: '2027-01-20', slots: ['jour'], rooms: {}, guests: 20,
  total: 200000, deposit_percent: 30, deposit_amount: 60000, status: 'transfer_declared', declared_at: '2026-12-31T08:00:00Z', amount_received: null,
  contact_name: 'Client Test', contact_phone: '0341234567', quote: { lines: [{ label: 'Privatisation, journée', amount: 200000 }] }, updated_at: 'u1', ...extra,
})

beforeEach(() => {
  api.refresh.mockResolvedValue(undefined)
  api.pendingCount.mockResolvedValue(2)
  api.list.mockResolvedValue([booking()])
  api.get.mockResolvedValue({ booking: booking(), events: [{ id: 1, at: '2026-12-31T08:00:00Z', actor: 'client', note: 'Ticket créé' }] })
  for (const name of ['confirm', 'refuse', 'cancel', 'markRefunded', 'saveNote', 'reschedule']) api[name].mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Reservations (liste)', () => {
  const renderList = () => render(<MemoryRouter><Reservations /></MemoryRouter>)

  it('affiche l’onglet « À vérifier » avec son compteur et rafraîchit les retenues', async () => {
    renderList()
    const list = await screen.findByRole('list', { name: 'Réservations' })
    expect(within(list).getByText('CLT-004')).toBeTruthy()
    expect(api.refresh).toHaveBeenCalled()
    expect(api.list).toHaveBeenCalledWith({ tab: 'verify', search: '' })
    expect(await screen.findByRole('tab', { name: 'À vérifier (2)' })).toBeTruthy()
  })

  it('change d’onglet', async () => {
    renderList()
    await screen.findByRole('list', { name: 'Réservations' })
    await userEvent.click(screen.getByRole('tab', { name: 'Confirmées' }))
    await waitFor(() => expect(api.list).toHaveBeenLastCalledWith({ tab: 'confirmed', search: '' }))
  })

  it('cherche par ticket', async () => {
    api.list.mockResolvedValue([])
    renderList()
    await screen.findByText('Rien à afficher dans cet onglet.')
    await userEvent.type(screen.getByLabelText('Rechercher un ticket'), 'CLT-004')
    await userEvent.click(screen.getByRole('button', { name: 'Rechercher' }))
    await waitFor(() => expect(api.list).toHaveBeenLastCalledWith({ tab: 'verify', search: 'CLT-004' }))
    expect(await screen.findByText('Aucun ticket ne correspond.')).toBeTruthy()
  })

  it('signale un transfert déclaré depuis plus de 24 h', async () => {
    api.list.mockResolvedValue([booking({ declared_at: '2020-01-01T00:00:00Z' })])
    renderList()
    expect(await screen.findByText('Déclaré depuis plus de 24 h')).toBeTruthy()
  })
})

describe('Reservation (détail)', () => {
  const renderDetail = () =>
    render(<MemoryRouter initialEntries={['/admin/reservations/b1']}><Routes><Route path="/admin/reservations/:id" element={<Reservation />} /></Routes></MemoryRouter>)

  it('affiche le détail, le lien WhatsApp et l’historique', async () => {
    renderDetail()
    expect(await screen.findByRole('heading', { name: 'CLT-004' })).toBeTruthy()
    expect(screen.getByText(/Client Test · 0341234567/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Répondre sur WhatsApp' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/261341234567\?text=/)
    expect(within(screen.getByRole('list', { name: 'Historique' })).getByText(/Ticket créé/)).toBeTruthy()
  })

  it('valide le paiement avec le montant attendu', async () => {
    renderDetail()
    await screen.findByRole('heading', { name: 'CLT-004' })
    await userEvent.type(screen.getByLabelText(/Référence MVola/), 'REF-1')
    // Après la validation, la réservation rechargée a changé d'état (et de date de mise à jour) : le message doit rester affiché.
    api.get.mockResolvedValue({ booking: booking({ status: 'confirmed', amount_received: 60000, updated_at: 'u2' }), events: [] })
    await userEvent.click(screen.getByRole('button', { name: 'Valider le paiement' }))
    await waitFor(() => expect(api.confirm).toHaveBeenCalledWith('b1', 60000, 'REF-1'))
    expect(await screen.findByText('Paiement validé.')).toBeTruthy()
  })

  it('demande confirmation quand le montant reçu est inférieur à l’acompte', async () => {
    renderDetail()
    await screen.findByRole('heading', { name: 'CLT-004' })
    const amount = screen.getByLabelText('Montant reçu (Ar)')
    await userEvent.clear(amount)
    await userEvent.type(amount, '50000')
    await userEvent.click(screen.getByRole('button', { name: 'Valider le paiement' }))
    expect((await screen.findByRole('alert')).textContent).toContain('inférieur à l\'acompte attendu')
    expect(api.confirm).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Valider le paiement' }))
    await waitFor(() => expect(api.confirm).toHaveBeenCalledWith('b1', 50000, ''))
  })

  it('refuse un montant vide ou nul sans appeler le serveur', async () => {
    renderDetail()
    await screen.findByRole('heading', { name: 'CLT-004' })
    await userEvent.clear(screen.getByLabelText('Montant reçu (Ar)'))
    await userEvent.click(screen.getByRole('button', { name: 'Valider le paiement' }))
    expect((await screen.findByRole('alert')).textContent).toContain('montant reçu')
    expect(api.confirm).not.toHaveBeenCalled()
  })

  it('refuse un transfert avec un message', async () => {
    renderDetail()
    await screen.findByRole('heading', { name: 'CLT-004' })
    await userEvent.type(screen.getByLabelText(/Message au client/), 'Introuvable')
    await userEvent.click(screen.getByRole('button', { name: 'Refuser' }))
    await waitFor(() => expect(api.refuse).toHaveBeenCalledWith('b1', 'Introuvable'))
  })

  it('annule avec des frais retenus sur l’acompte reçu quand le remboursement est prévu', async () => {
    api.get.mockResolvedValue({ booking: booking({ status: 'confirmed', amount_received: 60000, cancel_requested_at: '2026-12-31T09:00:00Z', refund_eligible: true }), events: [] })
    renderDetail()
    await screen.findByRole('heading', { name: 'CLT-004' })
    expect(screen.getByLabelText('Moins les frais de transfert').checked).toBe(true)
    const fee = screen.getByLabelText('Frais de transfert retenus (Ar)')
    await userEvent.clear(fee)
    await userEvent.type(fee, '5000')
    await userEvent.click(screen.getByRole('button', { name: 'Annuler la réservation' }))
    await waitFor(() => expect(api.cancel).toHaveBeenCalledWith('b1', 5000, ''))
  })

  it('préselectionne « sans remboursement » quand la demande du client est hors délai, et retient tout l’acompte', async () => {
    api.get.mockResolvedValue({ booking: booking({ status: 'confirmed', amount_received: 60000, cancel_requested_at: '2026-12-31T09:00:00Z', refund_eligible: false }), events: [] })
    renderDetail()
    await screen.findByRole('heading', { name: 'CLT-004' })
    expect(screen.getByLabelText('Sans remboursement').checked).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Annuler la réservation' }))
    await waitFor(() => expect(api.cancel).toHaveBeenCalledWith('b1', 60000, ''))
  })

  it('rembourse intégralement quand l’annulation vient de Tranonay', async () => {
    api.get.mockResolvedValue({ booking: booking({ status: 'confirmed', amount_received: 60000 }), events: [] })
    renderDetail()
    await screen.findByRole('heading', { name: 'CLT-004' })
    expect(screen.getByLabelText('Remboursement intégral').checked).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Annuler la réservation' }))
    await waitFor(() => expect(api.cancel).toHaveBeenCalledWith('b1', 0, ''))
  })

  it('propose de marquer le remboursement effectué après une annulation', async () => {
    api.get.mockResolvedValue({ booking: booking({ status: 'cancelled', amount_received: 60000, refund_amount: 55000, refund_fee: 5000 }), events: [] })
    renderDetail()
    await screen.findByRole('heading', { name: 'CLT-004' })
    expect(screen.getByText(/Envoyez 55\s000 Ar par MVola/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Marquer remboursé' }))
    await waitFor(() => expect(api.markRefunded).toHaveBeenCalledWith('b1'))
  })

  it('rétablit un ticket expiré en validant le paiement', async () => {
    api.get.mockResolvedValue({ booking: booking({ status: 'expired' }), events: [] })
    renderDetail()
    await screen.findByRole('heading', { name: 'CLT-004' })
    await userEvent.click(screen.getByRole('button', { name: 'Rétablir et valider' }))
    await waitFor(() => expect(api.confirm).toHaveBeenCalledWith('b1', 60000, ''))
  })

  it('affiche l’erreur du serveur quand la validation échoue', async () => {
    api.confirm.mockRejectedValue(new Error('Date déjà prise.'))
    renderDetail()
    await screen.findByRole('heading', { name: 'CLT-004' })
    await userEvent.click(screen.getByRole('button', { name: 'Valider le paiement' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Date déjà prise.')
  })

  it('déplace les dates et signale la demande d’annulation du client', async () => {
    api.get.mockResolvedValue({ booking: booking({ status: 'confirmed', amount_received: 60000, cancel_requested_at: '2026-12-31T09:00:00Z', refund_eligible: true }), events: [] })
    renderDetail()
    await screen.findByRole('heading', { name: 'CLT-004' })
    expect(screen.getByText(/Le client demande l'annulation : remboursement prévu/)).toBeTruthy()
    const start = screen.getByLabelText('Nouveau début')
    await userEvent.clear(start)
    await userEvent.type(start, '2027-02-01')
    await userEvent.click(screen.getByRole('button', { name: 'Déplacer la réservation' }))
    await waitFor(() => expect(api.reschedule).toHaveBeenCalledWith('b1', '2027-02-01', '2027-01-20'))
  })
})
