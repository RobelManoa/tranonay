// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = {
  listProducts: vi.fn(),
  saveProduct: vi.fn(),
  setProductActive: vi.fn(),
}
vi.mock('../stock/api.js', () => ({ getStockApi: () => api }))

const { Component: Produits } = await import('./Produits.jsx')

const beer = { id: 1, name: 'Bière test', category: 'Bières', unit: 'bouteille', sell_price: 5000, low_stock_threshold: 6, active: true }

beforeEach(() => {
  api.listProducts.mockResolvedValue([beer])
  api.saveProduct.mockResolvedValue(undefined)
  api.setProductActive.mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

async function renderPage() {
  render(<Produits />)
  await screen.findByText('Bière test')
}

describe('Produits', () => {
  it('liste les produits avec leur prix', async () => {
    await renderPage()
    expect(screen.getByText(/5\s000 Ar/)).toBeTruthy()
  })

  it('refuse un nom vide sans appeler le serveur', async () => {
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter le produit' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Saisissez le nom du produit.')
    expect(api.saveProduct).not.toHaveBeenCalled()
  })

  it('refuse un prix décimal', async () => {
    await renderPage()
    await userEvent.type(screen.getByLabelText('Nom'), 'Soda')
    await userEvent.clear(screen.getByLabelText('Prix de vente (Ar)'))
    await userEvent.type(screen.getByLabelText('Prix de vente (Ar)'), '2,5')
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter le produit' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Prix de vente : Saisissez un nombre entier.')
    expect(api.saveProduct).not.toHaveBeenCalled()
  })

  it('ajoute un produit valide, une seule fois malgré un double clic', async () => {
    api.saveProduct.mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 50)))
    await renderPage()
    await userEvent.type(screen.getByLabelText('Nom'), 'Soda')
    await userEvent.type(screen.getByLabelText('Catégorie'), 'Sodas')
    await userEvent.clear(screen.getByLabelText('Unité'))
    await userEvent.type(screen.getByLabelText('Unité'), 'canette')
    await userEvent.type(screen.getByLabelText('Prix de vente (Ar)'), '2500')
    await userEvent.dblClick(screen.getByRole('button', { name: 'Ajouter le produit' }))
    await waitFor(() => expect(api.saveProduct).toHaveBeenCalledTimes(1))
    expect(api.saveProduct).toHaveBeenCalledWith({
      id: undefined, name: 'Soda', category: 'Sodas', unit: 'canette', sellPrice: 2500, lowStockThreshold: 6,
    })
  })

  it('modifie un produit existant', async () => {
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Modifier Bière test' }))
    expect(screen.getByLabelText('Nom').value).toBe('Bière test')
    await userEvent.clear(screen.getByLabelText('Prix de vente (Ar)'))
    await userEvent.type(screen.getByLabelText('Prix de vente (Ar)'), '5500')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }))
    await waitFor(() => expect(api.saveProduct).toHaveBeenCalledTimes(1))
    expect(api.saveProduct.mock.calls[0][0]).toMatchObject({ id: 1, sellPrice: 5500 })
  })

  it('désactive un produit', async () => {
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Désactiver Bière test' }))
    await waitFor(() => expect(api.setProductActive).toHaveBeenCalledWith(1, false))
  })

  it('affiche l’erreur du serveur', async () => {
    api.saveProduct.mockRejectedValue(new Error('Ce nom existe déjà.'))
    await renderPage()
    await userEvent.type(screen.getByLabelText('Nom'), 'Soda')
    await userEvent.type(screen.getByLabelText('Prix de vente (Ar)'), '2500')
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter le produit' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Ce nom existe déjà.')
  })
})
