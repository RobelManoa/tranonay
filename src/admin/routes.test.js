import { describe, expect, it } from 'vitest'
import { routes } from '../routes.jsx'

describe("routes de l'administration", () => {
  it("n'a plus que l'accueil et la connexion", () => {
    const admin = routes.find((r) => r.path === 'admin')
    expect(admin.children.map((c) => c.path)).toEqual([undefined, 'connexion'])
  })
})
