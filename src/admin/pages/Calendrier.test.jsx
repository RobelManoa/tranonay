// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = { listBlocking: vi.fn(), listBlocked: vi.fn(), addBlocked: vi.fn(), removeBlocked: vi.fn(), getSettings: vi.fn(), saveSettings: vi.fn() }
vi.mock('../bookings/api.js', async (importOriginal) => ({ ...(await importOriginal()), getBookingsAdminApi: () => api }))

const { Component: CalendrierAdmin } = await import('./CalendrierAdmin.jsx')
const { Component: Reglages } = await import('./Reglages.jsx')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-31T10:00:00Z'))
  api.listBlocking.mockResolvedValue([
    { id: 'b1', ticket_number: 4, formula: 'chambre', start_date: '2026-12-30', end_date: '2027-01-02', status: 'confirmed', contact_name: 'Client Test', rooms: { twin: 1 }, slots: [] },
  ])
  api.listBlocked.mockResolvedValue([{ id: 7, day: '2026-12-25', scope: 'room', room_id: 'twin', reason: 'Réparation' }])
  api.addBlocked.mockResolvedValue(undefined)
  api.removeBlocked.mockResolvedValue(undefined)
  api.saveSettings.mockResolvedValue(undefined)
  api.getSettings.mockResolvedValue({
    deposit_percent: 30, hold_minutes: 120, mobile_money_number: null, mobile_money_holder: null, cancellation_policy: 'Texte',
    receipt_company_name: null, receipt_nif: null, receipt_stat: null, receipt_address: null, notification_email: null,
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('CalendrierAdmin', () => {
  const renderPage = () => render(<MemoryRouter><CalendrierAdmin /></MemoryRouter>)

  it('liste les réservations du mois (nuits seulement pour une chambre) et les blocages', async () => {
    renderPage()
    const list = await screen.findByRole('list', { name: 'Jours occupés' })
    expect(within(list).getByText(/Blocage : Une chambre \(twin\) · Réparation/)).toBeTruthy()
    expect(within(list).getAllByRole('link', { name: 'CLT-004' })).toHaveLength(2) // 30 et 31 décembre (le 1er et 2 janvier sont le mois suivant)
    expect(api.listBlocking).toHaveBeenCalledWith('2026-12-01', '2026-12-31')
  })

  it('change de mois', async () => {
    renderPage()
    await screen.findByRole('list', { name: 'Jours occupés' })
    await userEvent.click(screen.getByRole('button', { name: 'Mois suivant' }))
    await waitFor(() => expect(api.listBlocking).toHaveBeenLastCalledWith('2027-01-01', '2027-01-31'))
  })

  it('ajoute un blocage avec la chambre choisie', async () => {
    renderPage()
    await screen.findByRole('list', { name: 'Jours occupés' })
    await userEvent.type(screen.getByLabelText('Date'), '2027-01-15')
    await userEvent.selectOptions(screen.getByLabelText('Ce qui est bloqué'), 'room')
    await userEvent.selectOptions(screen.getByLabelText('Chambre'), 'twin')
    await userEvent.type(screen.getByLabelText(/Motif/), 'Travaux')
    await userEvent.click(screen.getByRole('button', { name: 'Bloquer' }))
    await waitFor(() => expect(api.addBlocked).toHaveBeenCalledWith({ day: '2027-01-15', scope: 'room', roomId: 'twin', reason: 'Travaux' }))
  })

  it('exige une date et supprime un blocage', async () => {
    renderPage()
    await screen.findByRole('list', { name: 'Jours occupés' })
    await userEvent.click(screen.getByRole('button', { name: 'Bloquer' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Choisissez la date')
    expect(api.addBlocked).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer le blocage' }))
    await waitFor(() => expect(api.removeBlocked).toHaveBeenCalledWith(7))
  })
})

describe('Reglages', () => {
  it('prévient que les réservations sont fermées sans numéro MVola', async () => {
    render(<Reglages />)
    expect((await screen.findByRole('alert')).textContent).toContain('restent fermées')
  })

  it('ne propose plus NIF, STAT, adresse du reçu ni e-mail d’alerte', async () => {
    render(<Reglages />)
    await screen.findByLabelText('Numéro MVola')
    for (const label of [/NIF/, /STAT/, /adresse/i, /e-mail d.alerte/i]) expect(screen.queryByLabelText(label)).toBeNull()
    expect(screen.getByLabelText(/nom de l.entreprise/)).toBeTruthy()
  })

  it('enregistre les réglages saisis', async () => {
    render(<Reglages />)
    await userEvent.type(await screen.findByLabelText('Numéro MVola'), '034 00 000 00')
    await userEvent.type(screen.getByLabelText('Nom du titulaire du compte MVola'), 'TITULAIRE')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les réglages' }))
    await waitFor(() => expect(api.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ mobileMoneyNumber: '034 00 000 00', mobileMoneyHolder: 'TITULAIRE', depositPercent: '30' })))
    expect(await screen.findByText('Réglages enregistrés.')).toBeTruthy()
  })

  it('refuse un pourcentage ou un numéro invalide sans appeler le serveur', async () => {
    render(<Reglages />)
    const deposit = await screen.findByLabelText('Acompte (%)')
    await userEvent.clear(deposit)
    await userEvent.type(deposit, '150')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les réglages' }))
    await waitFor(() => expect(screen.getAllByRole('alert').map((n) => n.textContent).join(' ')).toContain('entre 1 et 100'))
    await userEvent.clear(deposit)
    await userEvent.type(deposit, '30')
    await userEvent.type(screen.getByLabelText('Numéro MVola'), '12')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les réglages' }))
    await waitFor(() => expect(screen.getAllByRole('alert').map((n) => n.textContent).join(' ')).toContain('de 9 à 15 chiffres'))
    expect(api.saveSettings).not.toHaveBeenCalled()
  })
})
