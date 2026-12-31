import { describe, expect, it } from 'vitest'
import { routes } from '../routes.jsx'

describe("routes de l'administration", () => {
  it("déclare l'accueil, la connexion, les réservations, le stock et le matériel", () => {
    const admin = routes.find((r) => r.path === 'admin')
    expect(admin.children.map((c) => c.path)).toEqual([
      undefined, 'connexion', 'reservations', 'reservations/:id', 'calendrier', 'reglages', 'comptes-du-jour', 'stocks', 'produits', 'materiel', 'materiel/emplacements', 'materiel/:itemId',
    ])
  })
})
