// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = {
  listItems: vi.fn(),
  listLocations: vi.fn(),
  loadEquipmentStock: vi.fn(),
  loadRecentMovements: vi.fn(),
  createItem: vi.fn(),
}
vi.mock('../equipment/api.js', () => ({ getEquipmentApi: () => api }))

const { Component: Materiel } = await import('./Materiel.jsx')

const locations = [
  { id: 10, name: 'Rez-de-chaussée', position: 0, active: true },
  { id: 11, name: '1er étage', position: 1, active: true },
  { id: 12, name: '2e étage', position: 2, active: true },
]
const items = [
  { id: 1, name: 'Chaise blanche', category: 'Mobilier', replacement_value: 15000, active: true },
  { id: 2, name: 'Table', category: 'Mobilier', replacement_value: null, active: true },
  { id: 3, name: 'Rallonge', category: 'Électrique', replacement_value: 2000, active: true },
]
const stock = [
  { item_id: 1, location_id: 10, quantity: 80 },
  { item_id: 1, location_id: 11, quantity: 30 },
  { item_id: 1, location_id: 12, quantity: 10 },
  { item_id: 2, location_id: 11, quantity: 4 },
]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-31T10:00:00Z'))
  api.listItems.mockResolvedValue(items)
  api.listLocations.mockResolvedValue(locations)
  api.loadEquipmentStock.mockResolvedValue(stock)
  api.loadRecentMovements.mockResolvedValue([{ item_id: 1, kind: 'breakage', quantity: -6, day: '2026-12-20' }])
  api.createItem.mockResolvedValue(9)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

const flat = (node) => node.textContent.replace(/\s/g, ' ')
async function renderPage() {
  render(<MemoryRouter><Materiel /></MemoryRouter>)
  return screen.findByRole('list', { name: 'Articles' })
}

describe('Materiel', () => {
  it('affiche la synthèse : articles, valeur de remplacement, casse des 30 jours', async () => {
    await renderPage()
    const summary = flat(screen.getByLabelText('Synthèse'))
    expect(summary).toContain('3 articles')
    expect(summary).toContain('1 800 000 Ar')
    expect(summary).toContain('90 000 Ar')
  })

  it('groupe les articles par catégorie avec les quantités par étage', async () => {
    const list = await renderPage()
    expect(flat(list)).toContain('Chaise blanche — 120')
    expect(flat(list)).toContain('Rez-de-chaussée 80 · 1er étage 30 · 2e étage 10')
    expect(screen.getByRole('heading', { name: 'Électrique' })).toBeTruthy()
  })

  it('filtre par étage et montre la quantité à cet étage', async () => {
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: '1er étage' }))
    const list = screen.getByRole('list', { name: 'Articles' })
    expect(flat(list)).toContain('Chaise blanche — 30')
    expect(flat(list)).toContain('Table — 4')
    expect(flat(list)).not.toContain('Rallonge')
  })

  it('recherche sans tenir compte des accents ni de la casse', async () => {
    await renderPage()
    await userEvent.type(screen.getByLabelText('Rechercher un article'), 'CHAÏSE')
    const list = screen.getByRole('list', { name: 'Articles' })
    expect(flat(list)).toContain('Chaise blanche')
    expect(flat(list)).not.toContain('Table')
  })

  describe('ajout d’un article', () => {
    async function openForm() {
      await renderPage()
      await userEvent.click(screen.getByRole('button', { name: 'Ajouter un article' }))
      return screen.getByRole('form', { name: 'Nouvel article' })
    }

    it('refuse un nom vide', async () => {
      const form = await openForm()
      await userEvent.click(within(form).getByRole('button', { name: "Créer l'article" }))
      expect((await within(form).findByRole('alert')).textContent).toBe("Saisissez le nom de l'article.")
      expect(api.createItem).not.toHaveBeenCalled()
    })

    it('refuse une valeur de remplacement décimale', async () => {
      const form = await openForm()
      await userEvent.type(within(form).getByLabelText('Nom'), 'Banc')
      await userEvent.type(within(form).getByLabelText('Valeur de remplacement (Ar)'), '1,5')
      await userEvent.click(within(form).getByRole('button', { name: "Créer l'article" }))
      expect((await within(form).findByRole('alert')).textContent).toBe('Valeur de remplacement : Saisissez un nombre entier.')
      expect(api.createItem).not.toHaveBeenCalled()
    })

    it('crée l’article avec seulement les emplacements renseignés, une fois', async () => {
      api.createItem.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(9), 50)))
      const form = await openForm()
      await userEvent.type(within(form).getByLabelText('Nom'), 'Banc')
      await userEvent.type(within(form).getByLabelText('Quantité de départ : Rez-de-chaussée'), '80')
      await userEvent.dblClick(within(form).getByRole('button', { name: "Créer l'article" }))
      await waitFor(() => expect(api.createItem).toHaveBeenCalledTimes(1))
      expect(api.createItem).toHaveBeenCalledWith({ name: 'Banc', category: 'Autres', replacementValue: '', quantities: { 10: 80 } })
    })

    it('nomme l’emplacement dont la quantité est invalide', async () => {
      const form = await openForm()
      await userEvent.type(within(form).getByLabelText('Nom'), 'Banc')
      await userEvent.type(within(form).getByLabelText('Quantité de départ : 1er étage'), 'x')
      await userEvent.click(within(form).getByRole('button', { name: "Créer l'article" }))
      expect((await within(form).findByRole('alert')).textContent).toBe('1er étage : Saisissez un nombre entier.')
      expect(api.createItem).not.toHaveBeenCalled()
    })
  })

  it('montre les articles désactivés sur demande, pour pouvoir les réactiver', async () => {
    api.listItems.mockResolvedValue([...items, { id: 5, name: 'Vieux fauteuil', category: 'Mobilier', replacement_value: null, active: false }])
    const list = await renderPage()
    expect(flat(list)).not.toContain('Vieux fauteuil')
    await userEvent.click(screen.getByLabelText('Afficher les articles désactivés'))
    expect(flat(screen.getByRole('list', { name: 'Articles' }))).toContain('Vieux fauteuil')
    expect(flat(screen.getByRole('list', { name: 'Articles' }))).toContain('Désactivé')
  })

  it('propose de gérer les emplacements', async () => {
    await renderPage()
    expect(screen.getByRole('link', { name: 'Gérer les emplacements' }).getAttribute('href')).toBe('/admin/materiel/emplacements')
  })
})
