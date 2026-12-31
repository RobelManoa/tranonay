// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = {
  listLocations: vi.fn(),
  loadEquipmentStock: vi.fn(),
  saveLocation: vi.fn(),
  setLocationActive: vi.fn(),
}
vi.mock('../equipment/api.js', () => ({ getEquipmentApi: () => api }))

const { Component: Emplacements } = await import('./Emplacements.jsx')

const locations = [
  { id: 10, name: 'Rez-de-chaussée', position: 0, active: true },
  { id: 11, name: '1er étage', position: 1, active: true },
  { id: 13, name: 'Local', position: 3, active: false },
]

beforeEach(() => {
  api.listLocations.mockResolvedValue(locations)
  api.loadEquipmentStock.mockResolvedValue([{ item_id: 1, location_id: 10, quantity: 80 }])
  api.saveLocation.mockResolvedValue(undefined)
  api.setLocationActive.mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

async function renderPage() {
  render(<MemoryRouter><Emplacements /></MemoryRouter>)
  return screen.findByRole('list', { name: 'Emplacements' })
}

describe('Emplacements', () => {
  it('liste les emplacements et signale ceux qui sont désactivés', async () => {
    const list = await renderPage()
    expect(list.textContent).toContain('Rez-de-chaussée')
    expect(within(list).getByText('Désactivé')).toBeTruthy()
  })

  it('refuse de désactiver un emplacement qui contient du matériel', async () => {
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Désactiver Rez-de-chaussée' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Cet emplacement contient encore du matériel. Déplacez-le d’abord.')
    expect(api.setLocationActive).not.toHaveBeenCalled()
  })

  it('désactive un emplacement vide', async () => {
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Désactiver 1er étage' }))
    await waitFor(() => expect(api.setLocationActive).toHaveBeenCalledWith(11, false))
  })

  it('réactive un emplacement', async () => {
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Réactiver Local' }))
    await waitFor(() => expect(api.setLocationActive).toHaveBeenCalledWith(13, true))
  })

  it('ajoute un emplacement', async () => {
    await renderPage()
    await userEvent.type(screen.getByLabelText('Nom du nouvel emplacement'), 'Cuisine')
    await userEvent.click(screen.getByRole('button', { name: "Ajouter l'emplacement" }))
    await waitFor(() => expect(api.saveLocation).toHaveBeenCalledWith({ name: 'Cuisine' }))
  })

  it('refuse un nom vide', async () => {
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: "Ajouter l'emplacement" }))
    expect((await screen.findByRole('alert')).textContent).toBe("Saisissez le nom de l'emplacement.")
    expect(api.saveLocation).not.toHaveBeenCalled()
  })

  it('renomme un emplacement', async () => {
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Renommer 1er étage' }))
    const input = screen.getByLabelText('Nouveau nom')
    await userEvent.clear(input)
    await userEvent.type(input, 'Premier étage')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer le nom' }))
    await waitFor(() => expect(api.saveLocation).toHaveBeenCalledWith({ id: 11, name: 'Premier étage' }))
  })
})
