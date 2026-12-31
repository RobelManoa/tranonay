// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const signOut = vi.fn()
const api = {
  getInfo: vi.fn(), listMyBookings: vi.fn(), declareTransfer: vi.fn(), cancellationPreview: vi.fn(), requestCancellation: vi.fn(),
  getEmail: vi.fn(), loadProfile: vi.fn(), saveProfile: vi.fn(),
}
vi.mock('../lib/supabase.js', () => ({ getSupabase: () => ({ auth: { signOut } }) }))
vi.mock('../components/Seo.jsx', () => ({ default: () => null }))
vi.mock('../booking/api.js', () => ({ getBookingApi: () => api }))
vi.mock('../booking/useCustomer.js', () => ({ useCustomer: () => ({ status: 'ready', error: '' }), useNow: () => new Date('2026-12-31T10:00:00Z').getTime() }))

const { Component: MonCompte } = await import('./MonCompte.jsx')
const { Component: Recu } = await import('../booking/Recu.jsx')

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
  api.getEmail.mockResolvedValue('client@example.test')
  api.loadProfile.mockResolvedValue({ fullName: 'Client Test', phone: '0341234567' })
  api.saveProfile.mockResolvedValue(undefined)
  signOut.mockResolvedValue({ error: null })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const renderList = () =>
  render(
    <MemoryRouter initialEntries={['/mon-compte']}>
      <Routes>
        <Route path="/mon-compte" element={<MonCompte />} />
        <Route path="/" element={<p>Page d'accueil</p>} />
      </Routes>
    </MemoryRouter>,
  )

describe('MonCompte', () => {
  it('affiche l’e-mail et les coordonnées, et enregistre une modification', async () => {
    renderList()
    expect(await screen.findByText('client@example.test')).toBeTruthy()
    const name = screen.getByLabelText('Nom complet')
    expect(name.value).toBe('Client Test')
    await userEvent.clear(name)
    await userEvent.type(name, 'Nouveau Nom')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer mes coordonnées' }))
    await waitFor(() => expect(api.saveProfile).toHaveBeenCalledWith({ fullName: 'Nouveau Nom', phone: '0341234567' }))
    expect(await screen.findByText('Coordonnées enregistrées.')).toBeTruthy()
  })

  it('invite à compléter les coordonnées quand le profil est vide', async () => {
    api.loadProfile.mockResolvedValue(null)
    renderList()
    expect(await screen.findByText(/Complétez vos coordonnées/)).toBeTruthy()
    expect(screen.getByLabelText('Nom complet').value).toBe('')
  })

  it('sépare les réservations en cours de l’historique', async () => {
    api.listMyBookings.mockResolvedValue([
      booking({ id: 'a', ticket_number: 7 }),
      booking({ id: 'b', ticket_number: 5, status: 'confirmed', start_date: '2027-02-01', end_date: '2027-02-01', amount_received: 60000 }),
      booking({ id: 'c', ticket_number: 3, status: 'confirmed', start_date: '2026-12-01', end_date: '2026-12-01', amount_received: 60000 }),
      booking({ id: 'd', ticket_number: 2, status: 'cancelled' }),
      booking({ id: 'e', ticket_number: 1, status: 'expired' }),
    ])
    renderList()
    const current = await screen.findByRole('region', { name: 'Réservations en cours' })
    expect(within(current).getByRole('article', { name: 'Ticket CLT-007' })).toBeTruthy()
    expect(within(current).getByRole('article', { name: 'Ticket CLT-005' })).toBeTruthy()
    const history = screen.getByRole('region', { name: 'Historique' })
    const rows = within(history).getAllByRole('listitem').map((row) => row.textContent)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('CLT-003')
    expect(rows[0]).toContain('Confirmée')
    expect(within(history).getByRole('link', { name: 'Voir le reçu CLT-003' }).getAttribute('href')).toBe('/mes-reservations/CLT-003/recu')
    expect(rows.join(' ')).toContain('CLT-002')
    expect(rows.join(' ')).toContain('CLT-001')
  })

  it('se déconnecte puis revient à l’accueil', async () => {
    renderList()
    await userEvent.click(await screen.findByRole('button', { name: 'Se déconnecter' }))
    await waitFor(() => expect(signOut).toHaveBeenCalled())
    expect(await screen.findByText("Page d'accueil")).toBeTruthy()
  })

  it('invite à réserver quand il n’y a aucun ticket', async () => {
    api.listMyBookings.mockResolvedValue([])
    renderList()
    expect(await screen.findByText("Vous n'avez pas encore de réservation en cours.")).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Nouvelle réservation' }).getAttribute('href')).toBe('/reserver')
  })

  it('affiche le ticket en attente avec le code MVola et le compte à rebours', async () => {
    renderList()
    const ticket = await screen.findByRole('article', { name: 'Ticket CLT-004' })
    expect(within(ticket).getByLabelText('Code MVola').textContent).toBe('#111*1*2*2*0340000000*60000#')
    expect(within(ticket).getByText(/Temps restant : 2 h 00 min 00 s/)).toBeTruthy()
  })

  it('range un ticket dont le délai est écoulé dans l’historique, sans code de paiement, avec le contact WhatsApp', async () => {
    api.listMyBookings.mockResolvedValue([booking({ hold_expires_at: '2026-12-31T09:00:00Z' })])
    renderList()
    const history = await screen.findByRole('region', { name: 'Historique' })
    expect(within(history).getByText('Expirée (délai dépassé)')).toBeTruthy()
    expect(within(history).getByRole('link', { name: /contactez-nous sur WhatsApp/ })).toBeTruthy()
    expect(screen.queryByLabelText('Code MVola')).toBeNull()
    expect(screen.queryByRole('button', { name: /J'ai envoyé l'acompte/ })).toBeNull()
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
