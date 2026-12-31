// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = {
  loadStockOverview: vi.fn(),
  getSalesDay: vi.fn(),
  saveSalesDay: vi.fn(),
}
vi.mock('../stock/api.js', () => ({ getStockApi: () => api }))

const { Component: ComptesDuJour } = await import('./ComptesDuJour.jsx')

const beer = { id: 1, name: 'Bière test', unit: 'bouteille', sell_price: 5000, active: true, stock: 20 }
const soda = { id: 2, name: 'Soda test', unit: 'canette', sell_price: 2000, active: true, stock: 3 }
const old = { id: 3, name: 'Vieux vin', unit: 'bouteille', sell_price: 9000, active: false, stock: 0 }

const emptyDay = { exists: false, note: '', quantities: {}, prices: {} }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-31T21:30:00Z')) // déjà le 1er janvier à Antananarivo
  api.loadStockOverview.mockResolvedValue({ products: [beer, soda, old], salesItems: [], enteredDays: [] })
  api.getSalesDay.mockResolvedValue(emptyDay)
  api.saveSalesDay.mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

const qty = (name) => screen.getByLabelText(`${name}, quantité vendue`)
async function renderPage() {
  render(<ComptesDuJour />)
  await screen.findByLabelText('Bière test, quantité vendue')
}

describe('ComptesDuJour', () => {
  it('limite la date à aujourd’hui à Antananarivo', async () => {
    await renderPage()
    const date = screen.getByLabelText('Date')
    expect(date.value).toBe('2027-01-01')
    expect(date.max).toBe('2027-01-01')
  })

  it('n’affiche pas un produit désactivé sans vente ce jour-là', async () => {
    await renderPage()
    expect(screen.queryByText('Vieux vin')).toBeNull()
  })

  it('préremplit une journée déjà saisie et le signale', async () => {
    api.getSalesDay.mockResolvedValue({ exists: true, note: '', quantities: { 1: 5, 3: 2 }, prices: { 1: 5000, 3: 9000 } })
    await renderPage()
    await waitFor(() => expect(qty('Bière test').value).toBe('5'))
    expect(screen.getByText('Journée déjà saisie : vous la modifiez.')).toBeTruthy()
    expect(screen.getByText('Vieux vin')).toBeTruthy() // désactivé mais vendu ce jour-là
    expect(screen.getByLabelText('Vieux vin, quantité vendue').disabled).toBe(true)
  })

  it('calcule le total de la journée', async () => {
    await renderPage()
    await userEvent.type(qty('Bière test'), '2')
    await userEvent.type(qty('Soda test'), '3')
    expect(screen.getByText(/Total de la journée/).textContent.replace(/\s/g, ' ')).toMatch(/16 000 Ar|16\s?000 Ar/)
  })

  it('bloque l’envoi et nomme le produit quand une quantité est invalide', async () => {
    await renderPage()
    await userEvent.type(qty('Bière test'), 'abc')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer la journée' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Bière test')
    expect(api.saveSalesDay).not.toHaveBeenCalled()
  })

  it('marque « Stock à vérifier » avant l’enregistrement', async () => {
    await renderPage()
    await userEvent.type(qty('Soda test'), '5') // stock 3
    expect(screen.getByText('Stock à vérifier')).toBeTruthy()
  })

  it('enregistre toutes les quantités en nombres, une seule fois malgré un double clic', async () => {
    api.saveSalesDay.mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 50)))
    await renderPage()
    await userEvent.type(qty('Bière test'), '5')
    await userEvent.dblClick(screen.getByRole('button', { name: 'Enregistrer la journée' }))
    await waitFor(() => expect(api.saveSalesDay).toHaveBeenCalledTimes(1))
    expect(api.saveSalesDay).toHaveBeenCalledWith('2027-01-01', { 1: 5, 2: 0 }, '')
    expect((await screen.findByRole('status')).textContent).toContain('Journée du 1 janvier 2027 enregistrée.')
  })

  it('affiche l’erreur du serveur', async () => {
    api.saveSalesDay.mockRejectedValue(new Error('Cette date est dans le futur.'))
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer la journée' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Cette date est dans le futur.')
  })

  it('bloque la saisie tant que la journée choisie n’est pas chargée', async () => {
    await renderPage()
    let finish
    api.getSalesDay.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-30' } })
    expect(qty('Bière test').disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Enregistrer la journée' }).disabled).toBe(true)
    finish({ exists: true, note: '', quantities: { 1: 9 }, prices: { 1: 5000 } })
    await waitFor(() => expect(qty('Bière test').disabled).toBe(false))
    expect(qty('Bière test').value).toBe('9')
  })

  it('garde la saisie bloquée quand le chargement de la nouvelle date échoue', async () => {
    api.getSalesDay.mockResolvedValue({ exists: true, note: '', quantities: { 1: 5 }, prices: { 1: 5000 } })
    await renderPage()
    await waitFor(() => expect(qty('Bière test').value).toBe('5'))
    api.getSalesDay.mockRejectedValue(new Error('Connexion impossible. Vérifiez votre connexion internet puis réessayez.'))
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-30' } })
    expect((await screen.findByRole('alert')).textContent).toContain('Connexion impossible')
    expect(qty('Bière test').disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Enregistrer la journée' }).disabled).toBe(true)
    expect(screen.queryByText('Journée déjà saisie : vous la modifiez.')).toBeNull()
  })

  it('n’écrase pas la date affichée par le rechargement d’une date précédente', async () => {
    api.getSalesDay.mockImplementation(async (d) =>
      d === '2027-01-01' ? { exists: true, note: '', quantities: { 1: 5 }, prices: { 1: 5000 } } : { exists: true, note: '', quantities: { 1: 9 }, prices: { 1: 5000 } })
    api.saveSalesDay.mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 80)))
    await renderPage()
    await waitFor(() => expect(qty('Bière test').value).toBe('5'))
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer la journée' }))
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-30' } })
    await waitFor(() => expect(qty('Bière test').value).toBe('9'))
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(qty('Bière test').value).toBe('9')
  })

  it('recharge les quantités quand on change de date', async () => {
    await renderPage()
    api.getSalesDay.mockResolvedValue({ exists: true, note: '', quantities: { 1: 9 }, prices: { 1: 5000 } })
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-30' } })
    await waitFor(() => expect(qty('Bière test').value).toBe('9'))
    expect(api.getSalesDay).toHaveBeenLastCalledWith('2026-12-30')
  })
})
