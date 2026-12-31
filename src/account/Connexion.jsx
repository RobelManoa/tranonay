import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Seo from '../components/Seo.jsx'
import { getSupabase } from '../lib/supabase.js'
import { createCustomerAuth } from './customer-auth.js'
import { safeReturnPath } from './return-path.js'
import { validateCode } from './validation.js'

const RESEND_DELAY_SECONDS = 60

/** Page /connexion : connexion, création de compte (code à 6 chiffres), Google, mot de passe oublié. */
export function Component() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const returnPath = safeReturnPath(params.get('retour'))

  // 'signin' | 'signup' | 'code' | 'forgot' | 'reset'
  const [mode, setMode] = useState(params.get('onglet') === 'inscription' ? 'signup' : 'signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [info, setInfo] = useState(null)
  const [cooldown, setCooldown] = useState(0)
  const busyRef = useRef(false)

  // Un visiteur déjà connecté (ou de retour de Google) repart directement vers sa destination.
  useEffect(() => {
    let cancelled = false
    try {
      getSupabase()
        .auth.getSession()
        .then(({ data }) => {
          if (!cancelled && data?.session) navigate(returnPath, { replace: true })
        })
        .catch(() => {})
    } catch {
      // Configuration absente : la page reste utilisable, l'erreur s'affichera à l'envoi.
    }
    return () => {
      cancelled = true
    }
  }, [navigate, returnPath])

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  /** Une seule action à la fois ; toute erreur est affichée en français. */
  async function run(action) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      let auth
      try {
        auth = createCustomerAuth(getSupabase())
      } catch {
        throw new Error('Le service de connexion est momentanément indisponible. Réessayez plus tard.')
      }
      await action(auth)
    } catch (e) {
      setError(e.message)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const goTo = (next) => {
    setMode(next)
    setError(null)
    setInfo(null)
    setCode('')
  }
  const done = () => navigate(returnPath, { replace: true })

  const onSignIn = (event) => {
    event.preventDefault()
    return run(async (auth) => {
      try {
        await auth.signIn(email, password)
      } catch (e) {
        if (e.code !== 'email_not_confirmed') throw e
        // Compte créé mais jamais confirmé : on renvoie un code et on ouvre l'écran pour le saisir.
        await auth.resendSignupCode(email)
        setMode('code')
        setCode('')
        setCooldown(RESEND_DELAY_SECONDS)
        return
      }
      done()
    })
  }

  const onSignUp = (event) => {
    event.preventDefault()
    return run(async (auth) => {
      await auth.signUp(email, password)
      setMode('code')
      setCode('')
      setCooldown(RESEND_DELAY_SECONDS)
    })
  }

  const onVerify = (event) => {
    event.preventDefault()
    const problem = validateCode(code)
    if (problem) {
      setError(problem)
      return undefined
    }
    return run(async (auth) => {
      await auth.verifySignupCode(email, code)
      done()
    })
  }

  const onResend = () =>
    run(async (auth) => {
      await auth.resendSignupCode(email)
      setInfo('Un nouveau code vient d’être envoyé.')
      setCooldown(RESEND_DELAY_SECONDS)
    })

  const onGoogle = () => run((auth) => auth.signInWithGoogle(returnPath))

  const onForgot = (event) => {
    event.preventDefault()
    return run(async (auth) => {
      await auth.requestPasswordReset(email)
      setMode('reset')
      setCode('')
      setPassword('')
      setInfo('Si un compte correspond à cette adresse, un code vient d’être envoyé.')
    })
  }

  const onReset = (event) => {
    event.preventDefault()
    const problem = validateCode(code)
    if (problem) {
      setError(problem)
      return undefined
    }
    return run(async (auth) => {
      await auth.resetPasswordWithCode(email, code, password)
      done()
    })
  }

  const emailField = (
    <div>
      <label htmlFor="connexion-email" className="field-label">Adresse e-mail</label>
      <input
        id="connexion-email"
        type="email"
        autoComplete="username"
        required
        className="input-field"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
    </div>
  )

  const codeField = (
    <div>
      <label htmlFor="connexion-code" className="field-label">Code à 6 chiffres</label>
      <input
        id="connexion-code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        required
        className="input-field tracking-[0.4em]"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))}
      />
    </div>
  )

  const passwordField = (id, label, autoComplete, hint) => (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      <input
        id={id}
        type="password"
        autoComplete={autoComplete}
        required
        className="input-field"
        aria-describedby={hint ? `${id}-aide` : undefined}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {hint && <p id={`${id}-aide`} className="mt-1 text-sm text-slate-600">{hint}</p>}
    </div>
  )

  const submit = (label) => (
    <button type="submit" disabled={busy} className="btn-primary w-full">
      {label}
    </button>
  )
  const linkButton = 'touch-target text-sm font-semibold text-[#9A3412] underline underline-offset-2'
  const tab = (active) =>
    `touch-target flex-1 rounded-xl px-3 text-sm font-semibold ${active ? 'bg-[#C2410C] text-white' : 'text-[#2B211B] hover:bg-[#FDF6EC]'}`

  return (
    <>
      <Seo path="/connexion" title="Connexion | Tranonay" description="Connectez-vous ou créez votre compte Tranonay." noindex />
      <section className="px-4 py-12 sm:py-16">
        <div className="card-surface mx-auto w-full max-w-md">
          <h1 className="text-2xl sm:text-3xl">
            {mode === 'code' ? 'Confirmez votre adresse' : mode === 'forgot' || mode === 'reset' ? 'Mot de passe oublié' : mode === 'signup' ? 'Créer un compte' : 'Connexion'}
          </h1>

          {(mode === 'signin' || mode === 'signup') && (
            <>
              <div role="tablist" aria-label="Connexion ou création de compte" className="mt-6 flex gap-2 rounded-2xl bg-white p-1 ring-1 ring-black/5">
                <button type="button" role="tab" aria-selected={mode === 'signin'} className={tab(mode === 'signin')} onClick={() => goTo('signin')}>
                  Connexion
                </button>
                <button type="button" role="tab" aria-selected={mode === 'signup'} className={tab(mode === 'signup')} onClick={() => goTo('signup')}>
                  Créer un compte
                </button>
              </div>

              <button type="button" disabled={busy} onClick={onGoogle} className="btn-outline mt-6 w-full">
                Continuer avec Google
              </button>
              <p className="my-4 text-center text-sm text-slate-600">ou avec votre adresse e-mail</p>

              {mode === 'signin' ? (
                <form onSubmit={onSignIn} className="space-y-4" noValidate>
                  {emailField}
                  {passwordField('connexion-motdepasse', 'Mot de passe', 'current-password')}
                  {submit('Se connecter')}
                  <button type="button" className={linkButton} onClick={() => goTo('forgot')}>
                    Mot de passe oublié ?
                  </button>
                </form>
              ) : (
                <form onSubmit={onSignUp} className="space-y-4" noValidate>
                  {emailField}
                  {passwordField('connexion-motdepasse', 'Mot de passe', 'new-password', '10 caractères minimum.')}
                  {submit('Créer mon compte')}
                </form>
              )}
            </>
          )}

          {mode === 'code' && (
            <form onSubmit={onVerify} className="mt-6 space-y-4" noValidate>
              <p className="text-slate-700">Si cette adresse peut recevoir un compte, un code à 6 chiffres vient d’y être envoyé. Saisissez-le ci-dessous.</p>
              {codeField}
              {submit('Valider le code')}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" disabled={busy || cooldown > 0} onClick={onResend} className={`${linkButton} disabled:no-underline disabled:opacity-60`}>
                  {cooldown > 0 ? `Renvoyer le code (${cooldown} s)` : 'Renvoyer le code'}
                </button>
                <button type="button" className={linkButton} onClick={() => goTo('signup')}>
                  Changer d’adresse
                </button>
              </div>
              <button type="button" className={linkButton} onClick={() => goTo('signin')}>
                J’ai déjà un compte
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={onForgot} className="mt-6 space-y-4" noValidate>
              <p className="text-slate-700">Saisissez votre adresse e-mail : nous vous enverrons un code à 6 chiffres.</p>
              {emailField}
              {submit('Recevoir un code')}
              <button type="button" className={linkButton} onClick={() => goTo('signin')}>
                Retour à la connexion
              </button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={onReset} className="mt-6 space-y-4" noValidate>
              {codeField}
              {passwordField('connexion-nouveau', 'Nouveau mot de passe', 'new-password', '10 caractères minimum.')}
              {submit('Changer le mot de passe')}
              <button type="button" className={linkButton} onClick={() => goTo('signin')}>
                Retour à la connexion
              </button>
            </form>
          )}

          {error && (
            <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-900 ring-1 ring-red-200">
              {error}
            </p>
          )}
          <div role="status">
            {info && <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-200">{info}</p>}
          </div>
        </div>
      </section>
    </>
  )
}
