import { describe, expect, it, vi } from 'vitest'
import { createCustomerAuth } from './customer-auth.js'

const ok = (data = {}) => vi.fn().mockResolvedValue({ data, error: null })
const fail = (error) => vi.fn().mockResolvedValue({ data: null, error })

function fakeClient(overrides = {}) {
  return {
    auth: {
      signUp: ok({ user: { identities: [{}] }, session: null }),
      verifyOtp: ok({ session: {} }),
      resend: ok(),
      signInWithPassword: ok({ session: {} }),
      signInWithOAuth: ok(),
      resetPasswordForEmail: ok(),
      updateUser: ok(),
      signOut: vi.fn().mockResolvedValue({ error: null }),
      ...overrides,
    },
  }
}

const auth = (client) => createCustomerAuth(client, { origin: 'https://site.example' })
const rejection = async (promise) => promise.then(() => null, (error) => error)

describe('signUp', () => {
  it("appelle supabase.auth.signUp avec l'adresse nettoyée et renvoie { needsCode: true }", async () => {
    const client = fakeClient()
    await expect(auth(client).signUp('  Jean@Example.COM ', 'motdepasse10')).resolves.toEqual({ needsCode: true })
    expect(client.auth.signUp).toHaveBeenCalledWith({ email: 'jean@example.com', password: 'motdepasse10' })
  })

  it("renvoie la même réponse quand le compte existe déjà (aucune fuite)", async () => {
    const client = fakeClient({ signUp: ok({ user: { identities: [] }, session: null }) })
    await expect(auth(client).signUp('a@b.c', 'motdepasse10')).resolves.toEqual({ needsCode: true })
  })

  it("traite l'erreur user_already_exists comme un succès (aucune fuite de l'existence du compte)", async () => {
    const client = fakeClient({ signUp: fail({ code: 'user_already_exists', message: 'User already registered', status: 422 }) })
    await expect(auth(client).signUp('a@b.c', 'motdepasse10')).resolves.toEqual({ needsCode: true })
  })

  it("ne fait aucun appel avec un mot de passe trop court", async () => {
    const client = fakeClient()
    const error = await rejection(auth(client).signUp('a@b.c', 'court'))
    expect(error).toBeInstanceOf(Error)
    expect(error.message).toMatch(/10 caractères/)
    expect(client.auth.signUp).not.toHaveBeenCalled()
  })

  it('ne fait aucun appel avec une adresse invalide', async () => {
    const client = fakeClient()
    await expect(auth(client).signUp('pas-une-adresse', 'motdepasse10')).rejects.toThrow()
    expect(client.auth.signUp).not.toHaveBeenCalled()
  })

  it('traduit une erreur du service en message français', async () => {
    const client = fakeClient({ signUp: fail({ code: 'signup_disabled', message: 'Signups not allowed' }) })
    await expect(auth(client).signUp('a@b.c', 'motdepasse10')).rejects.toThrow('Les inscriptions sont momentanément fermées.')
  })
})

describe('verifySignupCode', () => {
  it("lève sans aucun appel réseau si le code n'a pas 6 chiffres", async () => {
    const client = fakeClient()
    await expect(auth(client).verifySignupCode('a@b.c', '12345')).rejects.toThrow('Le code comporte 6 chiffres.')
    expect(client.auth.verifyOtp).not.toHaveBeenCalled()
  })

  it('vérifie le code avec le type signup', async () => {
    const client = fakeClient()
    await auth(client).verifySignupCode(' A@B.c ', '123456')
    expect(client.auth.verifyOtp).toHaveBeenCalledWith({ email: 'a@b.c', token: '123456', type: 'signup' })
  })

  it('donne « Code incorrect ou expiré. » pour un mauvais code', async () => {
    const client = fakeClient({ verifyOtp: fail({ code: 'otp_expired', message: 'Token has expired or is invalid' }) })
    await expect(auth(client).verifySignupCode('a@b.c', '000000')).rejects.toThrow('Code incorrect ou expiré.')
  })
})

describe('resendSignupCode', () => {
  it('redemande un code de type signup', async () => {
    const client = fakeClient()
    await auth(client).resendSignupCode('A@b.c')
    expect(client.auth.resend).toHaveBeenCalledWith({ type: 'signup', email: 'a@b.c' })
  })
})

describe('signIn', () => {
  it('utilise signInWithPassword', async () => {
    const client = fakeClient()
    await auth(client).signIn('A@b.c', 'motdepasse10')
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.c', password: 'motdepasse10' })
  })

  it('traduit des identifiants invalides', async () => {
    const client = fakeClient({ signInWithPassword: fail({ code: 'invalid_credentials', message: 'x' }) })
    await expect(auth(client).signIn('a@b.c', 'x')).rejects.toThrow('Adresse e-mail ou mot de passe incorrect.')
  })

  it("conserve le code d'erreur du service pour que l'écran réagisse (adresse non confirmée)", async () => {
    const client = fakeClient({ signInWithPassword: fail({ code: 'email_not_confirmed', message: 'Email not confirmed' }) })
    const error = await rejection(auth(client).signIn('a@b.c', 'x'))
    expect(error.message).toBe("Confirmez d'abord votre adresse avec le code reçu par e-mail.")
    expect(error.code).toBe('email_not_confirmed')
  })

  it('donne le message de connexion en cas de coupure réseau', async () => {
    const client = fakeClient({ signInWithPassword: fail({ name: 'AuthRetryableFetchError', message: 'x' }) })
    await expect(auth(client).signIn('a@b.c', 'x')).rejects.toThrow(/Connexion impossible/)
  })
})

describe('signInWithGoogle', () => {
  it('redirige vers /connexion avec un retour interne', async () => {
    const client = fakeClient()
    await auth(client).signInWithGoogle('/reserver')
    expect(client.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: 'https://site.example/connexion?retour=%2Freserver' },
    })
  })

  it('remplace un retour externe par /', async () => {
    const client = fakeClient()
    await auth(client).signInWithGoogle('https://evil.example')
    const { redirectTo } = client.auth.signInWithOAuth.mock.calls[0][0].options
    expect(redirectTo.endsWith('retour=%2F')).toBe(true)
  })
})

describe('requestPasswordReset', () => {
  it("envoie la demande sans révéler l'existence du compte", async () => {
    const client = fakeClient()
    await expect(auth(client).requestPasswordReset(' A@b.c ')).resolves.toBeUndefined()
    expect(client.auth.resetPasswordForEmail).toHaveBeenCalledWith('a@b.c')
  })
})

describe('resetPasswordWithCode', () => {
  it('vérifie le code recovery puis change le mot de passe', async () => {
    const client = fakeClient()
    await auth(client).resetPasswordWithCode('a@b.c', '123456', 'nouveaumotdepasse')
    expect(client.auth.verifyOtp).toHaveBeenCalledWith({ email: 'a@b.c', token: '123456', type: 'recovery' })
    expect(client.auth.updateUser).toHaveBeenCalledWith({ password: 'nouveaumotdepasse' })
  })

  it('ne change pas le mot de passe si le code est refusé', async () => {
    const client = fakeClient({ verifyOtp: fail({ code: 'otp_expired', message: 'x' }) })
    await expect(auth(client).resetPasswordWithCode('a@b.c', '123456', 'nouveaumotdepasse')).rejects.toThrow('Code incorrect ou expiré.')
    expect(client.auth.updateUser).not.toHaveBeenCalled()
  })

  it('ne fait aucun appel si le code ou le mot de passe est invalide', async () => {
    const client = fakeClient()
    await expect(auth(client).resetPasswordWithCode('a@b.c', '12', 'nouveaumotdepasse')).rejects.toThrow()
    await expect(auth(client).resetPasswordWithCode('a@b.c', '123456', 'court')).rejects.toThrow()
    expect(client.auth.verifyOtp).not.toHaveBeenCalled()
  })
})

describe('signOut', () => {
  it('déconnecte', async () => {
    const client = fakeClient()
    await auth(client).signOut()
    expect(client.auth.signOut).toHaveBeenCalled()
  })
})
