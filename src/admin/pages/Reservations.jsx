import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { STATUS_LABELS, FORMULA_LABELS } from '../../booking/labels.js'
import { formatAr, ticketLabel } from '../../lib/booking.js'
import { formatDateFr } from '../../lib/format.js'
import { TABS, getBookingsAdminApi } from '../bookings/api.js'
import Notice from '../components/Notice.jsx'

const DAY_MS = 86_400_000

export function Component() {
  const api = useMemo(() => getBookingsAdminApi(), [])
  const [tab, setTab] = useState('verify')
  const [search, setSearch] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [rows, setRows] = useState(null)
  const [pending, setPending] = useState(0)
  const [loadedAt, setLoadedAt] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    api
      .refresh()
      .catch(() => {})
      .then(() => api.list({ tab, search: submitted }))
      .then((list) => {
        if (!current) return
        setRows(list)
        setLoadedAt(Date.now())
        setError('')
      })
      .catch((e) => current && setError(e.message))
    api
      .pendingCount()
      .then((count) => current && setPending(count))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [api, tab, submitted])

  return (
    <section className="space-y-6">
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Réservations</h1>

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          setRows(null)
          setSubmitted(search.trim())
        }}
      >
        <label className="sr-only" htmlFor="recherche-ticket">Rechercher un ticket</label>
        <input id="recherche-ticket" className="input-field" placeholder="Ticket (ex. CLT-004)" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button type="submit" className="btn-primary touch-target">Rechercher</button>
      </form>

      <div role="tablist" aria-label="Filtres" className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={!submitted && tab === item.id}
            className={`touch-target rounded-full px-4 text-sm font-semibold ring-1 ${!submitted && tab === item.id ? 'bg-[#C2410C] text-white ring-[#C2410C]' : 'bg-white text-[#2B211B] ring-black/10'}`}
            onClick={() => {
              setRows(null)
              setSearch('')
              setSubmitted('')
              setTab(item.id)
            }}
          >
            {item.label}
            {item.id === 'verify' && pending > 0 ? ` (${pending})` : ''}
          </button>
        ))}
      </div>

      <Notice kind="error">{error}</Notice>
      {!rows && !error && <p className="text-slate-700">Chargement…</p>}
      {rows && rows.length === 0 && <p className="text-slate-700">{submitted ? 'Aucun ticket ne correspond.' : 'Rien à afficher dans cet onglet.'}</p>}
      {rows && rows.length > 0 && (
        <ul aria-label="Réservations" className="space-y-3">
          {rows.map((booking) => {
            const late = booking.status === 'transfer_declared' && booking.declared_at && loadedAt - new Date(booking.declared_at).getTime() > DAY_MS
            return (
              <li key={booking.id} className="card-surface">
                <Link to={`/admin/reservations/${booking.id}`} className="block space-y-1">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="font-display text-lg text-[#2B211B]">{ticketLabel(booking.ticket_number)}</strong>
                    <span className="flex gap-2">
                      {late && <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-900">Déclaré depuis plus de 24 h</span>}
                      <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-900">{STATUS_LABELS[booking.status]}</span>
                    </span>
                  </span>
                  <span className="block text-sm text-slate-700">
                    {booking.contact_name} · {FORMULA_LABELS[booking.formula]} · {formatDateFr(booking.start_date)}
                    {booking.end_date !== booking.start_date ? ` → ${formatDateFr(booking.end_date)}` : ''}
                  </span>
                  <span className="block text-sm text-slate-700">Total {formatAr(booking.total)} · acompte {formatAr(booking.deposit_amount)}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
