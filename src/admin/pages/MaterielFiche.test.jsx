// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = {
  listItems: vi.fn(),
  listLocations: vi.fn(),
  loadEquipmentStock: vi.fn(),
  listItemMovements: vi.fn(),
  addEquipment: vi.fn(),
  removeEquipment: vi.fn(),
  moveEquipment: vi.fn(),
  countEquipment: vi.fn(),
  saveItem: vi.fn(),
  setItemActive: vi.fn(),
}
vi.mock('../equipment/api.js', () => ({ getEquipmentApi: () => api }))

const { Component: MaterielFiche } = await import('./MaterielFiche.jsx')

const TODAY = '2026-12-31'
const locations = [
  { id: 10, name: 'Rez-de-chaussée', position: 0, active: true },
  { id: 11, name: '1er étage', position: 1, active: true },
  { id: 12, name: '2e étage', position: 2, active: true },
]
const chair = { id: 1, name: 'Chaise blanche', category: 'Mobilier', replacement_value: 15000, active: true }
const stock = [
  { item_id: 1, location_id: 10, quantity: 80 },
  { item_id: 1, location_id: 11, quantity: 30 },
  { item_id: 2, location_id: 10, quantity: 5 },
]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-31T10:00:00Z'))
  api.listItems.mockResolvedValue([chair, { id: 2, name: 'Table', category: 'Mobilier', replacement_value: null, active: true }])
  api.listLocations.mockResolvedValue(locations)
  api.loadEquipmentStock.mockResolvedValue(stock)
  api.listItemMovements.mockResolvedValue([
    { id: 3, location_id: 10, kind: 'breakage', quantity: -6, day: '2026-12-20', note: 'Mariage', created_at: '2026-12-20T20:00:00Z' },
    { id: 1, location_id: 10, kind: 'add', quantity: 80, day: '2026-12-01', note: 'Stock initial', created_at: '2026-12-01T08:00:00Z' },
  ])
  for (const name of ['addEquipment', 'removeEquipment', 'moveEquipment', 'saveItem', 'setItemActive']) api[name].mockResolvedValue(undefined)
  api.countEquipment.mockResolvedValue(-2)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

async function renderFiche(id = '1') {
  render(
    <MemoryRouter initialEntries={[`/admin/materiel/${id}`]}>
      <Routes>
        <Route path="/admin/materiel/:itemId" element={<MaterielFiche />} />
      </Routes>
    </MemoryRouter>,
  )
}
const open = async (name) => {
  await userEvent.click(await screen.findByRole('button', { name }))
  return screen.getByRole('dialog')
}
const flat = (node) => node.textContent.replace(/\s/g, ' ')

describe('MaterielFiche', () => {
  it('affiche le total, les quantités par emplacement et la valeur', async () => {
    await renderFiche()
    await screen.findByRole('heading', { name: 'Chaise blanche' })
    const text = flat(screen.getByLabelText('Quantités par emplacement'))
    expect(text).toContain('Rez-de-chaussée80')
    expect(text).toContain('1er étage30')
    expect(screen.getByText(/Total : 110/)).toBeTruthy()
    expect(flat(document.body)).toContain('15 000 Ar')
  })

  it('indique « valeur non renseignée » sans valeur de remplacement', async () => {
    await renderFiche('2')
    expect(await screen.findByText('valeur non renseignée')).toBeTruthy()
  })

  it('renvoie vers la liste pour un article inconnu', async () => {
    await renderFiche('99')
    expect(await screen.findByText("Cet article n'existe pas.")).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Retour au matériel' }).getAttribute('href')).toBe('/admin/materiel')
  })

  it('affiche l’historique en français', async () => {
    await renderFiche()
    const history = await screen.findByRole('list', { name: 'Historique' })
    const text = flat(history)
    expect(text).toContain('Casse')
    expect(text).toContain('−6')
    expect(text).toContain('Rez-de-chaussée')
    expect(text).toContain('Mariage')
    expect(text).toContain('Ajout')
    expect(text).toContain('+80')
  })

  describe('ajout', () => {
    it('ajoute au 2e étage', async () => {
      await renderFiche()
      const dialog = await open('Ajouter')
      await userEvent.selectOptions(within(dialog).getByLabelText('Emplacement'), '2e étage')
      await userEvent.type(within(dialog).getByLabelText('Quantité'), '10')
      await userEvent.click(within(dialog).getByRole('button', { name: "Enregistrer l'ajout" }))
      await waitFor(() => expect(api.addEquipment).toHaveBeenCalledWith(1, 12, 10, TODAY, ''))
    })
  })

  describe('déplacement', () => {
    it('déplace 20 du rez-de-chaussée au 1er étage, une seule fois', async () => {
      api.moveEquipment.mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 50)))
      await renderFiche()
      const dialog = await open('Déplacer')
      await userEvent.selectOptions(within(dialog).getByLabelText('De'), 'Rez-de-chaussée')
      await userEvent.selectOptions(within(dialog).getByLabelText('Vers'), '1er étage')
      await userEvent.type(within(dialog).getByLabelText('Quantité'), '20')
      await userEvent.dblClick(within(dialog).getByRole('button', { name: 'Déplacer' }))
      await waitFor(() => expect(api.moveEquipment).toHaveBeenCalledTimes(1))
      expect(api.moveEquipment).toHaveBeenCalledWith(1, 10, 11, 20, TODAY, '')
    })

    it('refuse plus que le disponible sans appeler le serveur', async () => {
      await renderFiche()
      const dialog = await open('Déplacer')
      await userEvent.selectOptions(within(dialog).getByLabelText('De'), 'Rez-de-chaussée')
      await userEvent.selectOptions(within(dialog).getByLabelText('Vers'), '1er étage')
      await userEvent.type(within(dialog).getByLabelText('Quantité'), '200')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Déplacer' }))
      expect((await within(dialog).findByRole('alert')).textContent).toBe("Il n'y a que 80 à cet endroit.")
      expect(api.moveEquipment).not.toHaveBeenCalled()
    })

    it('refuse un déplacement vers le même emplacement', async () => {
      await renderFiche()
      const dialog = await open('Déplacer')
      await userEvent.selectOptions(within(dialog).getByLabelText('De'), 'Rez-de-chaussée')
      await userEvent.selectOptions(within(dialog).getByLabelText('Vers'), 'Rez-de-chaussée')
      await userEvent.type(within(dialog).getByLabelText('Quantité'), '1')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Déplacer' }))
      expect((await within(dialog).findByRole('alert')).textContent).toBe('Choisissez deux emplacements différents.')
      expect(api.moveEquipment).not.toHaveBeenCalled()
    })

    it('ne propose en origine que les emplacements où l’article est présent', async () => {
      await renderFiche()
      const dialog = await open('Déplacer')
      const origins = within(within(dialog).getByLabelText('De')).getAllByRole('option').map((o) => o.textContent)
      expect(origins).toEqual(['Rez-de-chaussée', '1er étage'])
    })
  })

  describe('casse ou perte', () => {
    it('enregistre une casse', async () => {
      await renderFiche()
      const dialog = await open('Casse ou perte')
      await userEvent.selectOptions(within(dialog).getByLabelText('Emplacement'), 'Rez-de-chaussée')
      await userEvent.type(within(dialog).getByLabelText('Quantité'), '6')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }))
      await waitFor(() => expect(api.removeEquipment).toHaveBeenCalledWith(1, 10, 6, 'breakage', TODAY, ''))
    })

    it('enregistre une perte', async () => {
      await renderFiche()
      const dialog = await open('Casse ou perte')
      await userEvent.selectOptions(within(dialog).getByLabelText('Type'), 'Perte')
      await userEvent.type(within(dialog).getByLabelText('Quantité'), '2')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }))
      await waitFor(() => expect(api.removeEquipment).toHaveBeenCalledWith(1, 10, 2, 'loss', TODAY, ''))
    })

    it('refuse plus que le disponible', async () => {
      await renderFiche()
      const dialog = await open('Casse ou perte')
      await userEvent.type(within(dialog).getByLabelText('Quantité'), '81')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }))
      expect((await within(dialog).findByRole('alert')).textContent).toBe("Il n'y a que 80 à cet endroit.")
      expect(api.removeEquipment).not.toHaveBeenCalled()
    })
  })

  describe('inventaire', () => {
    it('affiche l’écart avant la validation puis enregistre', async () => {
      await renderFiche()
      const dialog = await open('Inventaire')
      await userEvent.selectOptions(within(dialog).getByLabelText('Emplacement'), 'Rez-de-chaussée')
      await userEvent.type(within(dialog).getByLabelText('Quantité constatée'), '78')
      expect(within(dialog).getByText('Il en manquait 2.')).toBeTruthy()
      expect(api.countEquipment).not.toHaveBeenCalled()
      await userEvent.click(within(dialog).getByRole('button', { name: "Valider l'inventaire" }))
      await waitFor(() => expect(api.countEquipment).toHaveBeenCalledWith(1, 10, 78, TODAY, ''))
    })

    it('annonce un surplus', async () => {
      await renderFiche()
      const dialog = await open('Inventaire')
      await userEvent.selectOptions(within(dialog).getByLabelText('Emplacement'), 'Rez-de-chaussée')
      await userEvent.type(within(dialog).getByLabelText('Quantité constatée'), '83')
      expect(within(dialog).getByText('Il y en avait 3 de plus.')).toBeTruthy()
    })
  })

  describe('modification', () => {
    it('modifie le nom, la catégorie et la valeur', async () => {
      await renderFiche()
      await userEvent.click(await screen.findByRole('button', { name: "Modifier l'article" }))
      const name = screen.getByLabelText('Nom')
      await userEvent.clear(name)
      await userEvent.type(name, 'Chaise ivoire')
      await userEvent.clear(screen.getByLabelText('Valeur de remplacement (Ar)'))
      await userEvent.type(screen.getByLabelText('Valeur de remplacement (Ar)'), '16000')
      await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }))
      await waitFor(() => expect(api.saveItem).toHaveBeenCalledWith({ id: 1, name: 'Chaise ivoire', category: 'Mobilier', replacementValue: '16000' }))
    })

    it('refuse une valeur décimale', async () => {
      await renderFiche()
      await userEvent.click(await screen.findByRole('button', { name: "Modifier l'article" }))
      await userEvent.clear(screen.getByLabelText('Valeur de remplacement (Ar)'))
      await userEvent.type(screen.getByLabelText('Valeur de remplacement (Ar)'), '1,5')
      await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }))
      expect((await screen.findByRole('alert')).textContent).toBe('Valeur de remplacement : Saisissez un nombre entier.')
      expect(api.saveItem).not.toHaveBeenCalled()
    })

    it('désactive l’article', async () => {
      await renderFiche()
      await userEvent.click(await screen.findByRole('button', { name: "Désactiver l'article" }))
      await waitFor(() => expect(api.setItemActive).toHaveBeenCalledWith(1, false))
    })
  })

  it('ferme la boîte et signale l’échec du rechargement sans rejouer l’écriture', async () => {
    const items = [chair, { id: 2, name: 'Table', category: 'Mobilier', replacement_value: null, active: true }]
    api.listItems.mockReset()
    api.listItems.mockResolvedValueOnce(items).mockRejectedValueOnce(new Error('Connexion impossible. Vérifiez votre connexion internet puis réessayez.'))
    await renderFiche()
    const dialog = await open('Ajouter')
    await userEvent.type(within(dialog).getByLabelText('Quantité'), '5')
    await userEvent.click(within(dialog).getByRole('button', { name: "Enregistrer l'ajout" }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect((await screen.findByRole('alert')).textContent).toContain('Connexion impossible')
    expect(api.addEquipment).toHaveBeenCalledTimes(1)
  })

  it('affiche l’erreur du serveur dans la boîte', async () => {
    api.addEquipment.mockRejectedValue(new Error('Cet emplacement n\'est plus utilisé.'))
    await renderFiche()
    const dialog = await open('Ajouter')
    await userEvent.type(within(dialog).getByLabelText('Quantité'), '1')
    await userEvent.click(within(dialog).getByRole('button', { name: "Enregistrer l'ajout" }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe("Cet emplacement n'est plus utilisé.")
  })
})
