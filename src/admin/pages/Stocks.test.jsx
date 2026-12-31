// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays } from '../stock/dates.js'

const api = {
  loadStockOverview: vi.fn(),
  receiveStock: vi.fn(),
  recordLoss: vi.fn(),
  recordCount: vi.fn(),
}
vi.mock('../stock/api.js', () => ({ getStockApi: () => api }))

const { Component: Stocks } = await import('./Stocks.jsx')

const TODAY = '2026-12-31'
const product = (id, name, stock, extra = {}) => ({
  id, name, unit: 'bouteille', category: 'Bières', sell_price: 5000, low_stock_threshold: 6, active: true, stock, ...extra,
})
const lastDays = (n) => Array.from({ length: n }, (_, i) => addDays(TODAY, -(i + 1)))

function overview({ products, perDay = {}, entered = lastDays(20) }) {
  const salesItems = entered.flatMap((day) => Object.entries(perDay).map(([productId, quantity]) => ({ day, productId: Number(productId), quantity })))
  return { products, salesItems, enteredDays: entered }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-31T10:00:00Z'))
  api.receiveStock.mockResolvedValue(undefined)
  api.recordLoss.mockResolvedValue(undefined)
  api.recordCount.mockResolvedValue(-3)
  api.loadStockOverview.mockResolvedValue(
    overview({
      products: [product(1, 'Bière test', 21), product(2, 'Soda test', 14, { unit: 'canette' }), product(3, 'Eau test', 100), product(4, 'Jus test', 6)],
      perDay: { 1: 3, 2: 4 },
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

const card = async (name) => {
  const list = await screen.findByRole('list', { name: 'Produits' })
  return within(within(list).getByText(name).closest('li'))
}

describe('Stocks', () => {
  it('affiche « — » pour un produit sans historique de ventes', async () => {
    render(<Stocks />)
    expect((await card('Eau test')).getByText(/Jours de stock restants : —/)).toBeTruthy()
  })

  it('n’alerte pas avec 7 jours de stock', async () => {
    render(<Stocks />)
    const beer = await card('Bière test')
    expect(beer.getByText(/Jours de stock restants : 7/)).toBeTruthy()
    expect(beer.queryByText('À racheter')).toBeNull()
  })

  it('alerte sous 7 jours de stock', async () => {
    render(<Stocks />)
    expect((await card('Soda test')).getByText('À racheter')).toBeTruthy()
  })

  it('alerte quand le stock atteint le seuil', async () => {
    render(<Stocks />)
    expect((await card('Jus test')).getByText('À racheter')).toBeTruthy()
  })

  it('signale un stock négatif', async () => {
    api.loadStockOverview.mockResolvedValue(overview({ products: [product(1, 'Bière test', -2)], perDay: {} }))
    render(<Stocks />)
    expect((await card('Bière test')).getByText('Stock à vérifier')).toBeTruthy()
  })

  it('indique la dernière saisie et les jours manquants', async () => {
    api.loadStockOverview.mockResolvedValue(overview({ products: [product(1, 'Bière test', 21)], perDay: { 1: 1 }, entered: ['2026-12-27', '2026-12-30'] }))
    render(<Stocks />)
    expect(await screen.findByText('Dernière saisie le 30 décembre 2026 · 2 jours sans saisie')).toBeTruthy()
  })

  it('indique qu’aucune journée n’est saisie', async () => {
    api.loadStockOverview.mockResolvedValue(overview({ products: [product(1, 'Bière test', 21)], perDay: {}, entered: [] }))
    render(<Stocks />)
    expect(await screen.findByText("Aucune journée saisie pour l'instant.")).toBeTruthy()
  })

  it('liste les meilleures ventes du plus vendu au moins vendu', async () => {
    render(<Stocks />)
    await screen.findByRole('list', { name: 'Produits' })
    const best = screen.getByRole('list', { name: 'Meilleures ventes' })
    expect(within(best).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Soda test80',
      'Bière test60',
    ])
  })

  describe('réception', () => {
    it('refuse 0 sans appeler le serveur', async () => {
    render(<Stocks />)
      await userEvent.click((await card('Bière test')).getByRole('button', { name: 'Réception' }))
      const dialog = screen.getByRole('dialog')
      await userEvent.type(within(dialog).getByLabelText('Quantité'), '0')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la réception' }))
      expect((await within(dialog).findByRole('alert')).textContent).toBe('La quantité doit être au moins 1.')
      expect(api.receiveStock).not.toHaveBeenCalled()
    })

    it('enregistre une réception puis recharge la liste', async () => {
    render(<Stocks />)
      await userEvent.click((await card('Bière test')).getByRole('button', { name: 'Réception' }))
      const dialog = screen.getByRole('dialog')
      await userEvent.type(within(dialog).getByLabelText('Quantité'), '24')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la réception' }))
      await waitFor(() => expect(api.receiveStock).toHaveBeenCalledTimes(1))
      expect(api.receiveStock).toHaveBeenCalledWith(1, 24, TODAY, '')
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(api.loadStockOverview).toHaveBeenCalledTimes(2)
    })
  })

  describe('inventaire', () => {
    it('montre l’écart avant la validation puis enregistre', async () => {
    render(<Stocks />)
      await userEvent.click((await card('Bière test')).getByRole('button', { name: 'Inventaire' }))
      const dialog = screen.getByRole('dialog')
      await userEvent.type(within(dialog).getByLabelText('Quantité constatée'), '18')
      expect(within(dialog).getByText('Il manquait 3 bouteilles.')).toBeTruthy()
      expect(api.recordCount).not.toHaveBeenCalled()
      await userEvent.click(within(dialog).getByRole('button', { name: "Valider l'inventaire" }))
      await waitFor(() => expect(api.recordCount).toHaveBeenCalledWith(1, 18, ''))
    })

    it('annonce un surplus', async () => {
    render(<Stocks />)
      await userEvent.click((await card('Bière test')).getByRole('button', { name: 'Inventaire' }))
      const dialog = screen.getByRole('dialog')
      await userEvent.type(within(dialog).getByLabelText('Quantité constatée'), '22')
      expect(within(dialog).getByText('Il y avait 1 bouteille de plus.')).toBeTruthy()
    })
  })

  it('ferme la boîte et signale l’échec du rechargement sans rejouer l’écriture', async () => {
    const first = overview({ products: [product(1, 'Bière test', 21)], perDay: {} })
    api.loadStockOverview.mockReset()
    api.loadStockOverview.mockResolvedValueOnce(first).mockRejectedValueOnce(new Error('Connexion impossible. Vérifiez votre connexion internet puis réessayez.'))
    render(<Stocks />)
    await userEvent.click((await card('Bière test')).getByRole('button', { name: 'Réception' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Quantité'), '24')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la réception' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect((await screen.findByRole('alert')).textContent).toContain('Connexion impossible')
    expect(api.receiveStock).toHaveBeenCalledTimes(1)
  })

  it('enregistre une perte', async () => {
    render(<Stocks />)
    await userEvent.click((await card('Bière test')).getByRole('button', { name: 'Perte ou casse' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Quantité'), '2')
    await userEvent.type(within(dialog).getByLabelText('Note (facultative)'), 'Casse')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la perte' }))
    await waitFor(() => expect(api.recordLoss).toHaveBeenCalledWith(1, 2, TODAY, 'Casse'))
  })
})
