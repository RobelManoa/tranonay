// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { Header } from './Layout.jsx'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const renderHeader = () => render(<MemoryRouter><Header /></MemoryRouter>)

describe('Header : compte client', () => {
  it('propose Connexion et Créer un compte aux visiteurs', async () => {
    renderHeader()
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    expect(within(nav).getByRole('link', { name: 'Connexion' }).getAttribute('href')).toBe('/connexion?retour=%2Fmon-compte')
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu' }))
    const menu = document.getElementById('mobile-menu')
    expect(within(menu).getByRole('link', { name: 'Connexion' })).toBeTruthy()
    expect(within(menu).getByRole('link', { name: 'Créer un compte' }).getAttribute('href')).toBe('/connexion?onglet=inscription&retour=%2Fmon-compte')
  })

  it('propose Mon compte aux visiteurs connectés', () => {
    localStorage.setItem('sb-127-auth-token', JSON.stringify({ access_token: 'x' }))
    renderHeader()
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    expect(within(nav).getByRole('link', { name: 'Mon compte' }).getAttribute('href')).toBe('/mon-compte')
    expect(within(nav).queryByRole('link', { name: 'Connexion' })).toBeNull()
  })
})
