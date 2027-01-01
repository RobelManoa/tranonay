// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../routes.jsx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** Reprend la route racine réelle, avec une page dont le chargement échoue (fichier disparu après un déploiement). */
function renderBrokenPage(rootPath) {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { ErrorBoundary } = routes.find((route) => route.path === rootPath)
  const lazy = () => Promise.reject(new Error('Failed to fetch dynamically imported module'))
  const router = createMemoryRouter([{ path: '/', ErrorBoundary, children: [{ path: 'page', lazy }] }], { initialEntries: ['/page'] })
  render(<RouterProvider router={router} />)
}

describe('page d’erreur', () => {
  it.each(['/', 'admin'])('remplace l’écran technique par un message en français (racine %s)', async (rootPath) => {
    renderBrokenPage(rootPath)
    expect(await screen.findByRole('heading', { name: 'Cette page n’a pas pu s’afficher' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Recharger la page' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Retour à l’accueil' }).getAttribute('href')).toBe('/')
    expect(screen.queryByText(/Failed to fetch/)).toBeNull()
  })
})
