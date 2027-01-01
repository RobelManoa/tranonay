import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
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
  const [result, setResult] = useState(null) // { rows, hasMore, page }
  const [loadingMore, setLoadingMore] = useState(false)
  const pending = useOutletContext()?.pending ?? 0 // compté par AdminLayout
  const [reload, setReload] = useState(0) // relance la liste quand ni l'onglet ni la recherche ne changent
  const generation = useRef(0) // change à chaque nouvelle liste : une page en retard est ignorée
  const rows = result?.rows ?? null
  const [loadedAt, setLoadedAt] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    generation.current += 1
    api
      .refresh()
      .catch(() => {})
      .then(() => api.list({ tab, search: submitted }))
      .then((first) => {
        if (!current) return
        setResult({ ...first, page: 0 })
        setLoadingMore(false)
        setLoadedAt(Date.now())
        setError('')
      })
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api, tab, submitted, reload])

  async function loadMore() {
    const asked = generation.current
    const page = result.page + 1
    setLoadingMore(true)
    setError('')
    try {
      const next = await api.list({ tab, search: submitted, page })
      if (generation.current !== asked) return
      setResult((previous) => {
        const shown = new Set(previous.rows.map((row) => row.id))
        return { rows: [...previous.rows, ...next.rows.filter((row) => !shown.has(row.id))], hasMore: next.hasMore, page }
      })
    } catch (e) {
      if (generation.current === asked) setError(e.message)
    }
    setLoadingMore(false)
  }

  return (
    <section className="space-y-6">
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Réservations</h1>

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          setResult(null)
          setReload((count) => count + 1)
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
              setResult(null)
              setReload((count) => count + 1)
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
      {result?.hasMore && (
        <button type="button" className="btn-outline touch-target w-full" disabled={loadingMore} onClick={loadMore}>
          {loadingMore ? 'Chargement…' : 'Voir plus'}
        </button>
      )}
    </section>
  )
}
