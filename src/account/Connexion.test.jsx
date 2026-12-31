// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.hoisted(() => ({
  signUp: vi.fn(),
  verifySignupCode: vi.fn(),
  resendSignupCode: vi.fn(),
  signIn: vi.fn(),
  signInWithGoogle: vi.fn(),
  requestPasswordReset: vi.fn(),
  resetPasswordWithCode: vi.fn(),
  signOut: vi.fn(),
}))
const supabaseMock = vi.hoisted(() => ({ auth: { getSession: vi.fn() } }))

vi.mock('./customer-auth.js', () => ({ createCustomerAuth: () => authMock }))
vi.mock('../lib/supabase.js', () => ({ getSupabase: () => supabaseMock }))
vi.mock('../components/Seo.jsx', () => ({ default: () => null }))

import { Component as Connexion } from './Connexion.jsx'

function renderAt(url = '/connexion') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/connexion" element={<Connexion />} />
        <Route path="/" element={<p>ACCUEIL</p>} />
        <Route path="/reserver" element={<p>RESERVER</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  for (const fn of Object.values(authMock)) fn.mockReset().mockResolvedValue(undefined)
  authMock.signUp.mockResolvedValue({ needsCode: true })
  supabaseMock.auth.getSession.mockReset().mockResolvedValue({ data: { session: null } })
})
afterEach(cleanup)

async function openSignupCodeStep(user) {
  renderAt()
  await user.click(screen.getByRole('tab', { name: 'Créer un compte' }))
  await user.type(screen.getByLabelText('Adresse e-mail'), 'a@b.c')
  await user.type(screen.getByLabelText('Mot de passe'), 'motdepasse10')
  await user.click(screen.getByRole('button', { name: 'Créer mon compte' }))
  return screen.findByLabelText('Code à 6 chiffres')
}

describe('page /connexion', () => {
  it("n'appelle aucun service avant toute interaction (hors vérification de session)", () => {
    renderAt()
    for (const fn of Object.values(authMock)) expect(fn).not.toHaveBeenCalled()
  })

  it("s'ouvre sur « Créer un compte » avec ?onglet=inscription et sur « Connexion » sinon", () => {
    renderAt('/connexion?onglet=inscription')
    expect(screen.getByRole('tab', { name: 'Créer un compte' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('heading', { name: 'Créer un compte' })).toBeTruthy()
    cleanup()
    renderAt('/connexion')
    expect(screen.getByRole('tab', { name: 'Connexion' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('heading', { name: 'Connexion' })).toBeTruthy()
  })

  it('la création de compte appelle signUp puis affiche le champ de code', async () => {
    const user = userEvent.setup()
    const field = await openSignupCodeStep(user)
    expect(authMock.signUp).toHaveBeenCalledWith('a@b.c', 'motdepasse10')
    expect(field.getAttribute('inputmode')).toBe('numeric')
    expect(field.getAttribute('autocomplete')).toBe('one-time-code')
  })

  it("un code de 5 chiffres affiche « Le code comporte 6 chiffres. » sans appeler verifySignupCode", async () => {
    const user = userEvent.setup()
    const field = await openSignupCodeStep(user)
    await user.type(field, '12345')
    await user.click(screen.getByRole('button', { name: 'Valider le code' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Le code comporte 6 chiffres.')
    expect(authMock.verifySignupCode).not.toHaveBeenCalled()
  })

  it('« Renvoyer le code » est désactivé juste après l’envoi, avec un compte à rebours', async () => {
    const user = userEvent.setup()
    await openSignupCodeStep(user)
    const resend = screen.getByRole('button', { name: /Renvoyer le code/ })
    expect(resend.disabled).toBe(true)
    expect(resend.textContent).toMatch(/\d+\s*s/)
  })

  it('une erreur de signIn s’affiche dans une zone role="alert"', async () => {
    authMock.signIn.mockRejectedValue(new Error('Adresse e-mail ou mot de passe incorrect.'))
    const user = userEvent.setup()
    renderAt()
    await user.type(screen.getByLabelText('Adresse e-mail'), 'a@b.c')
    await user.type(screen.getByLabelText('Mot de passe'), 'faux-mot-de-passe')
    await user.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Adresse e-mail ou mot de passe incorrect.')
  })

  it('une connexion réussie mène au chemin de retour interne', async () => {
    const user = userEvent.setup()
    renderAt('/connexion?retour=%2Freserver')
    await user.type(screen.getByLabelText('Adresse e-mail'), 'a@b.c')
    await user.type(screen.getByLabelText('Mot de passe'), 'motdepasse10')
    await user.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect(await screen.findByText('RESERVER')).toBeTruthy()
  })

  it("une adresse non confirmée renvoie un nouveau code et ouvre l'écran du code", async () => {
    authMock.signIn.mockRejectedValue(Object.assign(new Error("Confirmez d'abord votre adresse avec le code reçu par e-mail."), { code: 'email_not_confirmed' }))
    const user = userEvent.setup()
    renderAt()
    await user.type(screen.getByLabelText('Adresse e-mail'), 'a@b.c')
    await user.type(screen.getByLabelText('Mot de passe'), 'motdepasse10')
    await user.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect(await screen.findByLabelText('Code à 6 chiffres')).toBeTruthy()
    expect(authMock.resendSignupCode).toHaveBeenCalledWith('a@b.c')
  })

  it('un retour vers un autre site mène à / après connexion réussie', async () => {
    const user = userEvent.setup()
    renderAt('/connexion?retour=https://evil.example')
    await user.type(screen.getByLabelText('Adresse e-mail'), 'a@b.c')
    await user.type(screen.getByLabelText('Mot de passe'), 'motdepasse10')
    await user.click(screen.getByRole('button', { name: 'Se connecter' }))
    expect(await screen.findByText('ACCUEIL')).toBeTruthy()
  })

  it('un double clic n’envoie qu’une seule demande (bouton désactivé pendant l’appel)', async () => {
    let release
    authMock.signIn.mockReturnValue(new Promise((resolve) => (release = resolve)))
    const user = userEvent.setup()
    renderAt()
    await user.type(screen.getByLabelText('Adresse e-mail'), 'a@b.c')
    await user.type(screen.getByLabelText('Mot de passe'), 'motdepasse10')
    const button = screen.getByRole('button', { name: 'Se connecter' })
    await user.dblClick(button)
    expect(authMock.signIn).toHaveBeenCalledTimes(1)
    expect(button.disabled).toBe(true)
    release()
    await waitFor(() => expect(screen.queryByText('ACCUEIL')).toBeTruthy())
  })

  it('un visiteur déjà connecté est redirigé vers le chemin de retour', async () => {
    supabaseMock.auth.getSession.mockResolvedValue({ data: { session: { user: {} } } })
    renderAt('/connexion?retour=%2Freserver')
    expect(await screen.findByText('RESERVER')).toBeTruthy()
  })

  it('« Mot de passe oublié » annonce l’envoi sans révéler si le compte existe', async () => {
    const user = userEvent.setup()
    renderAt()
    await user.click(screen.getByRole('button', { name: 'Mot de passe oublié ?' }))
    await user.type(screen.getByLabelText('Adresse e-mail'), 'a@b.c')
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }))
    expect(await screen.findByText('Si un compte correspond à cette adresse, un code vient d’être envoyé.')).toBeTruthy()
    expect(await screen.findByLabelText('Nouveau mot de passe')).toBeTruthy()
  })
})
