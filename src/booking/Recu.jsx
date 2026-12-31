import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import Notice from '../admin/components/Notice.jsx'
import Seo from '../components/Seo.jsx'
import { business } from '../data/site.js'
import { formatAr, ticketLabel } from '../lib/booking.js'
import { formatDateFr } from '../lib/format.js'
import { getBookingApi } from './api.js'
import { FORMULA_LABELS } from './labels.js'
import { useCustomer } from './useCustomer.js'

function Receipt({ booking, info }) {
  const received = booking.amount_received ?? booking.deposit_amount
  return (
    <article className="card-surface space-y-4" aria-label="Reçu d'acompte">
      <style>{'@media print { header, footer, nav, .no-print { display: none !important; } }'}</style>
      <div className="space-y-1">
        <h2 className="font-display text-2xl font-semibold text-[#2B211B]">Reçu d'acompte {ticketLabel(booking.ticket_number, info.ticket_prefix)}</h2>
        <p className="text-sm text-slate-700">Validé le {formatDateFr(new Date(Date.parse(booking.confirmed_at) + 3 * 3600 * 1000).toISOString().slice(0, 10))}</p>
      </div>
      <p className="text-sm text-slate-700">
        <strong>{info.receipt_company_name || business.name}</strong>
        {info.receipt_address ? <><br />{info.receipt_address}</> : null}
        {info.receipt_nif ? <><br />NIF : {info.receipt_nif}</> : null}
        {info.receipt_stat ? <><br />STAT : {info.receipt_stat}</> : null}
      </p>
      <p className="text-sm text-slate-700">
        Client : <strong>{booking.contact_name}</strong> ({booking.contact_phone})<br />
        {FORMULA_LABELS[booking.formula]} : {formatDateFr(booking.start_date)}
        {booking.end_date !== booking.start_date ? ` → ${formatDateFr(booking.end_date)}` : ''}
      </p>
      <ul className="space-y-1 text-sm text-slate-700" aria-label="Détail">
        {(booking.quote?.lines ?? []).map((line) => (
          <li key={line.label} className="flex justify-between gap-4"><span>{line.label}</span><strong>{formatAr(line.amount)}</strong></li>
        ))}
      </ul>
      <p className="text-[#2B211B]">Total : <strong>{formatAr(booking.total)}</strong></p>
      <p className="text-[#2B211B]">Acompte reçu : <strong>{formatAr(received)}</strong></p>
      <p className="text-[#2B211B]">Reste à payer sur place : <strong>{formatAr(booking.total - received)}</strong></p>
      <p className="text-xs text-slate-600">Ce reçu atteste du paiement de l'acompte ; ce n'est pas une facture.</p>
      <div className="no-print flex flex-wrap gap-2">
        <button type="button" className="btn-primary touch-target" onClick={() => window.print()}>Imprimer ou enregistrer en PDF</button>
        <Link className="touch-target rounded-xl px-3 py-2 text-sm font-semibold text-[#9A3412] underline underline-offset-2" to="/mes-reservations">Retour à mes réservations</Link>
      </div>
    </article>
  )
}

function Loaded() {
  const { ticket } = useParams()
  const number = Number(/(\d+)$/.exec(ticket ?? '')?.[1])
  const api = useMemo(() => getBookingApi(), [])
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    Promise.all([api.getInfo(), api.listMyBookings()])
      .then(([info, bookings]) => current && setData({ info, booking: bookings.find((b) => b.ticket_number === number) ?? null }))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api, number])

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-6">
      <Seo path="/mes-reservations" title="Reçu | Tranonay" description="Reçu d'acompte." noindex />
      {error && <Notice kind="error">{error}</Notice>}
      {!error && !data && <p className="text-slate-700">Chargement…</p>}
      {data && (data.booking?.status === 'confirmed' ? <Receipt booking={data.booking} info={data.info} /> : <Notice kind="error">Reçu indisponible : ce ticket n'existe pas ou n'est pas encore confirmé.</Notice>)}
    </main>
  )
}

export function Component() {
  const customer = useCustomer()
  const { ticket } = useParams()
  if (customer.status === 'loading') return <p className="px-4 py-10 text-slate-700">Chargement…</p>
  if (customer.status === 'anonymous') return <Navigate to={`/connexion?retour=${encodeURIComponent(`/mes-reservations/${ticket}/recu`)}`} replace />
  if (customer.status === 'error') return <main className="px-4 py-10"><Notice kind="error">{customer.error}</Notice></main>
  return <Loaded />
}
