import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getBookingsAdminApi } from '../bookings/api.js'
import Notice from '../components/Notice.jsx'

export function Component() {
  const api = useMemo(() => getBookingsAdminApi(), [])
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    api
      .refresh()
      .catch(() => {})
      .then(() => api.pendingCount())
      .then((count) => current && setPending(count))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api])

  return (
    <section className="space-y-6">
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Tableau de bord</h1>
      <Notice kind="error">{error}</Notice>
      <div className="card-surface space-y-3">
        <h2 className="font-display text-xl font-semibold text-[#2B211B]">À vérifier</h2>
        {pending === null && !error && <p className="text-slate-700">Chargement…</p>}
        {pending === 0 && <p className="text-slate-700">Aucun transfert à vérifier.</p>}
        {pending > 0 && (
          <p className="text-slate-700">
            <strong>{pending}</strong> {pending > 1 ? 'transferts attendent' : 'transfert attend'} votre vérification.
          </p>
        )}
        <Link to="/admin/reservations" className="btn-primary touch-target inline-flex">Ouvrir les réservations</Link>
      </div>
      <p className="text-sm text-slate-700">Le contenu du site (textes, tarifs, photos) se modifie dans le code.</p>
    </section>
  )
}
