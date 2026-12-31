import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import Notice from '../admin/components/Notice.jsx'
import Seo from '../components/Seo.jsx'
import { getBookingApi } from './api.js'
import TicketCard from './TicketCard.jsx'
import { useCustomer } from './useCustomer.js'

function Shell({ children }) {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-6">
      <Seo path="/mes-reservations" title="Mes réservations | Tranonay" description="Vos tickets et reçus de réservation." noindex />
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Mes réservations</h1>
      {children}
    </main>
  )
}

function List() {
  const api = useMemo(() => getBookingApi(), [])
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    const [info, bookings] = await Promise.all([api.getInfo(), api.listMyBookings()])
    setData({ info, bookings })
  }, [api])

  useEffect(() => {
    let current = true
    Promise.all([api.getInfo(), api.listMyBookings()])
      .then(([info, bookings]) => current && setData({ info, bookings }))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api])

  if (error && !data) return <Shell><Notice kind="error">{error}</Notice></Shell>
  if (!data) return <Shell><p className="text-slate-700">Chargement…</p></Shell>
  return (
    <Shell>
      <Notice kind="error">{error}</Notice>
      {data.bookings.length === 0 ? (
        <div className="card-surface space-y-3">
          <p className="text-slate-700">Vous n'avez pas encore de réservation.</p>
          <Link className="btn-primary touch-target inline-flex" to="/reserver">Réserver</Link>
        </div>
      ) : (
        data.bookings.map((booking) => (
          <TicketCard key={booking.id} booking={booking} info={data.info} api={api} onChange={() => reload().catch((e) => setError(e.message))} />
        ))
      )}
    </Shell>
  )
}

export function Component() {
  const customer = useCustomer()
  if (customer.status === 'loading') return <Shell><p className="text-slate-700">Chargement…</p></Shell>
  if (customer.status === 'anonymous') return <Navigate to={`/connexion?retour=${encodeURIComponent('/mes-reservations')}`} replace />
  if (customer.status === 'error') return <Shell><Notice kind="error">{customer.error}</Notice></Shell>
  return <List />
}
