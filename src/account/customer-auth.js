import { authErrorMessage } from '../lib/auth-errors.js'
import { safeReturnPath } from './return-path.js'
import { validateCode, validateEmail, validateSignupPassword } from './validation.js'

const normalize = (email) => String(email ?? '').trim().toLowerCase()

/** Lève une erreur au message français si la validation renvoie un message. */
function ensure(message) {
  if (message) throw new Error(message)
}

/** Lève une erreur au message français (jamais le texte brut du service) si l'appel a échoué ; le `code` du service est conservé. */
function unwrap({ error }) {
  if (error) throw Object.assign(new Error(authErrorMessage(error)), { code: error.code })
}

async function call(action) {
  try {
    return await action()
  } catch (error) {
    // Coupure réseau : supabase-js peut lever au lieu de renvoyer { error }.
    throw new Error(authErrorMessage(error))
  }
}

/**
 * Actions d'authentification des clients. Chaque fonction lève une `Error` dont le message est en français.
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {{ origin?: string }} [options] `origin` : adresse du site (par défaut `window.location.origin`)
 */
export function createCustomerAuth(supabase, { origin } = {}) {
  const siteOrigin = () => origin ?? window.location.origin

  return {
    /** Crée le compte puis attend le code reçu par e-mail. Même réponse que le compte existe déjà ou non. */
    async signUp(email, password) {
      ensure(validateEmail(email) ?? validateSignupPassword(password))
      const { error } = await call(() => supabase.auth.signUp({ email: normalize(email), password }))
      // Adresse déjà inscrite : Supabase répond « user_already_exists ». On ne le révèle pas : même écran du code
      // (aucun code ne sera envoyé ; la personne repasse par « Connexion » ou « Mot de passe oublié »).
      if (error && error.code !== 'user_already_exists') throw new Error(authErrorMessage(error))
      return { needsCode: true }
    },

    async verifySignupCode(email, code) {
      ensure(validateCode(code))
      unwrap(await call(() => supabase.auth.verifyOtp({ email: normalize(email), token: code, type: 'signup' })))
    },

    async resendSignupCode(email) {
      ensure(validateEmail(email))
      unwrap(await call(() => supabase.auth.resend({ type: 'signup', email: normalize(email) })))
    },

    async signIn(email, password) {
      ensure(validateEmail(email))
      unwrap(await call(() => supabase.auth.signInWithPassword({ email: normalize(email), password })))
    },

    async signInWithGoogle(returnPath) {
      const redirectTo = `${siteOrigin()}/connexion?retour=${encodeURIComponent(safeReturnPath(returnPath))}`
      unwrap(await call(() => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })))
    },

    /** Réponse identique que le compte existe ou non. */
    async requestPasswordReset(email) {
      ensure(validateEmail(email))
      unwrap(await call(() => supabase.auth.resetPasswordForEmail(normalize(email))))
    },

    async resetPasswordWithCode(email, code, newPassword) {
      ensure(validateCode(code) ?? validateSignupPassword(newPassword))
      unwrap(await call(() => supabase.auth.verifyOtp({ email: normalize(email), token: code, type: 'recovery' })))
      unwrap(await call(() => supabase.auth.updateUser({ password: newPassword })))
    },

    async signOut() {
      unwrap(await call(() => supabase.auth.signOut()))
    },
  }
}
