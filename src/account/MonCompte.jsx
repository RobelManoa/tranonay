import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import ActionButton from '../admin/components/ActionButton.jsx'
import Notice from '../admin/components/Notice.jsx'
import { getBookingApi } from '../booking/api.js'
import { FORMULA_LABELS, STATUS_LABELS } from '../booking/labels.js'
import TicketCard from '../booking/TicketCard.jsx'
import { useCustomer, useNow } from '../booking/useCustomer.js'
import Seo from '../components/Seo.jsx'
import { whatsappLink } from '../data/site.js'
import { formatAr, ticketLabel } from '../lib/booking.js'
import { formatDateFr } from '../lib/format.js'
import { getSupabase } from '../lib/supabase.js'
import { createCustomerAuth } from './customer-auth.js'

const linkButton = 'touch-target rounded-xl px-3 text-sm font-semibold text-[#9A3412] underline underline-offset-2 hover:bg-[#FDF6EC]'

function Shell({ children }) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-6">
      <Seo path="/mon-compte" title="Mon compte | Tranonay" description="Vos coordonnées, réservations et reçus." noindex />
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Mon compte</h1>
      {children}
    </div>
  )
}

function Profile({ api, email, profile, onSignOut }) {
  const [fullName, setFullName] = useState(profile?.fullName ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const navigate = useNavigate()

  return (
    <section className="card-surface space-y-4" aria-label="Mes coordonnées">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl font-semibold text-[#2B211B]">Mes coordonnées</h2>
        <ActionButton
          className="btn-outline"
          pendingLabel="Déconnexion…"
          onError={setError}
          onAction={async () => {
            onSignOut()
            await createCustomerAuth(getSupabase()).signOut()
            navigate('/', { replace: true })
          }}
        >
          Se déconnecter
        </ActionButton>
      </div>
      <p className="text-sm text-slate-700">Adresse e-mail : <strong>{email}</strong></p>
      {!profile && <p className="text-sm font-semibold text-[#9A3412]">Complétez vos coordonnées pour pouvoir réserver.</p>}
      <div>
        <label className="field-label" htmlFor="compte-nom">Nom complet</label>
        <input id="compte-nom" className="input-field" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </div>
      <div>
        <label className="field-label" htmlFor="compte-telephone">Téléphone (03x xx xxx xx)</label>
        <input id="compte-telephone" className="input-field" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <Notice kind="error">{error}</Notice>
      <Notice kind="success">{done}</Notice>
      <ActionButton
        pendingLabel="Enregistrement…"
        onError={(message) => {
          setError(message)
          if (message) setDone('')
        }}
        onAction={async () => {
          await api.saveProfile({ fullName, phone })
          setDone('Coordonnées enregistrées.')
        }}
      >
        Enregistrer mes coordonnées
      </ActionButton>
    </section>
  )
}

function HistoryRow({ booking, label }) {
  return (
    <li className="space-y-1 rounded-2xl bg-white p-4 text-sm text-slate-700 ring-1 ring-black/5">
      <p className="flex flex-wrap items-center justify-between gap-2">
        <strong className="font-display text-base text-[#2B211B]">{label}</strong>
        <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-900">{STATUS_LABELS[booking.status]}</span>
      </p>
      <p>
        {FORMULA_LABELS[booking.formula]} · {formatDateFr(booking.start_date)}
        {booking.end_date !== booking.start_date ? ` → ${formatDateFr(booking.end_date)}` : ''} · {formatAr(booking.total)}
      </p>
      {booking.status === 'cancelled' && booking.refund_amount > 0 && (
        <p>{booking.refunded_at ? `Remboursé : ${formatAr(booking.refund_amount)}.` : `Remboursement de ${formatAr(booking.refund_amount)} en préparation.`}</p>
      )}
      {booking.status === 'expired' && (
        <p>
          Les dates ont été libérées. Si vous avez déjà envoyé l'acompte,{' '}
          <a className="font-semibold text-[#9A3412] underline" href={whatsappLink(`Bonjour, j'ai envoyé l'acompte du ticket ${label} après le délai.`)}>contactez-nous sur WhatsApp</a>.
        </p>
      )}
      {booking.status === 'confirmed' && (
        <Link className={linkButton} aria-label={`Voir le reçu ${label}`} to={`/mes-reservations/${label}/recu`}>Voir le reçu</Link>
      )}
    </li>
  )
}

function Account({ onSignOut }) {
  const api = useMemo(() => getBookingApi(), [])
  const now = useNow(60_000)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    Promise.all([api.getInfo(), api.listMyBookings(), api.getEmail(), api.loadProfile()])
      .then(([info, bookings, email, profile]) => current && setData({ info, bookings, email, profile }))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api])

  async function reload() {
    const bookings = await api.listMyBookings()
    setData((prev) => ({ ...prev, bookings }))
  }

  if (error && !data) return <Shell><Notice kind="error">{error}</Notice></Shell>
  if (!data) return <Shell><p className="text-slate-700">Chargement…</p></Shell>

  const today = new Date(now + 3 * 3600 * 1000).toISOString().slice(0, 10)
  const effective = (booking) => (booking.status === 'awaiting_transfer' && new Date(booking.hold_expires_at).getTime() <= now ? 'expired' : booking.status)
  const isCurrent = (booking) => {
    const status = effective(booking)
    return status === 'awaiting_transfer' || status === 'transfer_declared' || (status === 'confirmed' && booking.end_date >= today)
  }
  const current = data.bookings.filter(isCurrent).sort((a, b) => a.start_date.localeCompare(b.start_date))
  const history = data.bookings.filter((booking) => !isCurrent(booking))

  return (
    <Shell>
      <Notice kind="error">{error}</Notice>
      <Profile api={api} email={data.email} profile={data.profile} onSignOut={onSignOut} />

      <section className="space-y-3" aria-label="Réservations en cours">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold text-[#2B211B]">Réservations en cours</h2>
          <Link className="btn-primary touch-target" to="/reserver">Nouvelle réservation</Link>
        </div>
        {current.length === 0 && <p className="text-slate-700">Vous n'avez pas encore de réservation en cours.</p>}
        {current.map((booking) => (
          <TicketCard key={booking.id} booking={booking} info={data.info} api={api} onChange={() => reload().catch((e) => setError(e.message))} />
        ))}
      </section>

      <section className="space-y-3" aria-label="Historique">
        <h2 className="font-display text-xl font-semibold text-[#2B211B]">Historique</h2>
        {history.length === 0 ? (
          <p className="text-slate-700">Vos réservations passées, annulées ou expirées apparaîtront ici.</p>
        ) : (
          <ul className="space-y-3">
            {history.map((booking) => (
              <HistoryRow key={booking.id} booking={{ ...booking, status: effective(booking) }} label={ticketLabel(booking.ticket_number, data.info.ticket_prefix)} />
            ))}
          </ul>
        )}
      </section>
    </Shell>
  )
}

export function Component() {
  const customer = useCustomer()
  // Après « Se déconnecter », la session disparaît : on revient à l'accueil et non à la page de connexion.
  const [leaving, setLeaving] = useState(false)
  if (customer.status === 'loading') return <Shell><p className="text-slate-700">Chargement…</p></Shell>
  if (customer.status === 'anonymous') return <Navigate to={leaving ? '/' : `/connexion?retour=${encodeURIComponent('/mon-compte')}`} replace />
  if (customer.status === 'error') return <Shell><Notice kind="error">{customer.error}</Notice></Shell>
  return <Account onSignOut={() => setLeaving(true)} />
}
