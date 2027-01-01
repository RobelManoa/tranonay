import { useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ClientOnly, Head } from 'vite-react-ssg'
import { AuthProvider } from './auth.jsx'
import NewPassword from './NewPassword.jsx'
import { getBookingsAdminApi } from './bookings/api.js'
import { useAuth } from './useAuth.js'

const icon = (children) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

const SECTIONS = [
  { to: '/admin', label: 'Accueil', end: true, icon: icon(<path d="M4 11 12 4l8 7v9H4v-9Z" />) },
  { to: '/admin/reservations', label: 'Réservations', badge: true, icon: icon(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>) },
  { to: '/admin/calendrier', label: 'Calendrier', icon: icon(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8 14h2M12 14h2M8 17h2" /></>) },
  { to: '/admin/comptes-du-jour', label: 'Comptes du jour', icon: icon(<><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" /><path d="M9 8h6M9 12h6" /></>) },
  { to: '/admin/stocks', label: 'Stocks', icon: icon(<><path d="M3 8 12 3l9 5-9 5-9-5Z" /><path d="m3 8 0 8 9 5 9-5V8" /></>) },
  { to: '/admin/produits', label: 'Produits', icon: icon(<><path d="M8 3h8l-1 6a3 3 0 0 1-6 0L8 3Z" /><path d="M12 12v8M8 21h8" /></>) },
  { to: '/admin/materiel', label: 'Matériel', icon: icon(<><rect x="4" y="9" width="16" height="11" rx="1" /><path d="M8 9V5h8v4" /></>) },
  { to: '/admin/reglages', label: 'Réglages', icon: icon(<><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></>) },
]

/** Nombre de transferts à vérifier (pastille du menu), relu à chaque changement de page. */
function usePendingCount() {
  const { pathname } = useLocation()
  const [count, setCount] = useState(0)
  useEffect(() => {
    let current = true
    getBookingsAdminApi()
      .pendingCount()
      .then((value) => current && setCount(value))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [pathname])
  return count
}

function LoadingShell() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FDF6EC] text-slate-700" role="status">
      Chargement…
    </div>
  )
}

function Shell() {
  const { signOut, flash, clearFlash } = useAuth()
  const pending = usePendingCount()
  const sidebarLink =
    'touch-target flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#2B211B] transition-colors hover:bg-[#FDF6EC] aria-[current=page]:bg-[#C2410C] aria-[current=page]:text-white'
  const bottomLink =
    'touch-target flex min-w-[4.75rem] shrink-0 flex-col items-center justify-center gap-0.5 px-2 py-1.5 text-[11px] font-semibold text-[#2B211B] aria-[current=page]:text-[#C2410C] aria-[current=page]:underline underline-offset-4'

  return (
    <div className="min-h-screen bg-[#FFFCF8]">
      <a
        href="#contenu-admin"
        className="sr-only z-50 rounded-full bg-white px-4 py-2 font-semibold text-[#C2410C] focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Aller au contenu
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-black/5 bg-white p-4 md:flex">
        <p className="font-display px-3 py-2 text-xl font-semibold text-[#2B211B]">Tranonay</p>
        <nav aria-label="Sections" className="mt-2 flex flex-col gap-1">
          {SECTIONS.map((s) => (
            <NavLink key={s.to} to={s.to} end={s.end} className={sidebarLink}>
              {s.icon}
              {s.label}
              {s.badge && pending > 0 && <span className="ml-auto rounded-full bg-red-600 px-2 text-xs font-bold text-white" aria-label={`${pending} à vérifier`}>{pending}</span>}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="md:pl-60">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-black/5 bg-white/95 px-4 py-2 backdrop-blur">
          <p className="font-display text-lg font-semibold text-[#2B211B] md:hidden">Administration</p>
          <p className="hidden text-sm font-semibold text-slate-700 md:block">Administration</p>
          <div className="flex items-center gap-1">
            <Link to="/" className="touch-target flex items-center rounded-xl px-3 text-sm font-semibold text-[#9A3412] underline underline-offset-2">
              Voir le site
            </Link>
            <button
              type="button"
              onClick={() => signOut()}
              className="touch-target rounded-xl px-3 text-sm font-semibold text-[#2B211B] hover:bg-[#FDF6EC]"
            >
              Se déconnecter
            </button>
          </div>
        </header>

        <main id="contenu-admin" className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
          <div role="status">
            {flash && (
              <p className="mb-6 flex items-center justify-between gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-200">
                {flash}
                <button type="button" onClick={clearFlash} className="touch-target px-2 underline underline-offset-2">
                  Fermer
                </button>
              </p>
            )}
          </div>
          <Outlet context={{ pending }} />
        </main>
      </div>

      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-30 flex overflow-x-auto border-t border-black/10 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {SECTIONS.map((s) => (
          <NavLink key={s.to} to={s.to} end={s.end} className={bottomLink}>
            {s.icon}
            {s.label}
            {s.badge && pending > 0 && <span className="rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{pending}</span>}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

/** Garde : non connecté → connexion ; administrateur sur la connexion → accueil. */
function Guard() {
  const { session, isAdmin, loading, recovery } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const onLogin = pathname.replace(/\/+$/, '') === '/admin/connexion'
  const allowed = Boolean(session) && isAdmin

  if (loading) return <LoadingShell />
  // Lien « mot de passe oublié » : choisir un nouveau mot de passe avant tout (administrateurs seulement).
  if (recovery && allowed) return <NewPassword onDone={() => navigate('/admin', { replace: true })} />
  if (onLogin) return allowed ? <Navigate to="/admin" replace /> : <Outlet />
  if (!allowed) return <Navigate to="/admin/connexion" replace />
  return <Shell />
}

export function Component() {
  return (
    <>
      <Head>
        <title>Administration | Tranonay</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      {/* Pré-rendu : simple coquille « Chargement… », identique au premier rendu client. */}
      <ClientOnly fallback={<LoadingShell />}>
        {() => (
          <AuthProvider>
            <Guard />
          </AuthProvider>
        )}
      </ClientOnly>
    </>
  )
}
