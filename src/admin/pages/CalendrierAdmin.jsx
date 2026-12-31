import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FORMULA_LABELS, STATUS_LABELS } from '../../booking/labels.js'
import { rooms } from '../../data/site.js'
import { eachDay, nightsBetween, ticketLabel } from '../../lib/booking.js'
import { addDays, todayInAntananarivo } from '../stock/dates.js'
import { getBookingsAdminApi } from '../bookings/api.js'
import ActionButton from '../components/ActionButton.jsx'
import Notice from '../components/Notice.jsx'

const MONTH_FORMAT = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const DAY_FORMAT = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const SCOPES = { all: 'Toute la journée', jour: 'Journée (8h30-18h)', nuit: 'Nuitée (18h-9h)', room: 'Une chambre' }

const monthStart = (iso) => `${iso.slice(0, 7)}-01`
const monthEnd = (iso) => addDays(`${addDays(`${iso.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, -1)

function occupiedDays(booking) {
  const days = eachDay(booking.start_date, booking.end_date)
  return booking.formula === 'chambre' ? days.slice(0, Math.max(0, nightsBetween(booking.start_date, booking.end_date))) : days
}

export function Component() {
  const api = useMemo(() => getBookingsAdminApi(), [])
  const [month, setMonth] = useState(() => monthStart(todayInAntananarivo()))
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [day, setDay] = useState('')
  const [scope, setScope] = useState('all')
  const [roomId, setRoomId] = useState(rooms[0]?.id ?? '')
  const [reason, setReason] = useState('')
  const from = month
  const to = monthEnd(month)

  const load = useCallback(async () => {
    const [bookings, blocked] = await Promise.all([api.listBlocking(from, to), api.listBlocked(from, to)])
    setData({ bookings, blocked })
  }, [api, from, to])

  useEffect(() => {
    let current = true
    Promise.all([api.listBlocking(from, to), api.listBlocked(from, to)])
      .then(([bookings, blocked]) => current && (setData({ bookings, blocked }), setError('')))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api, from, to])

  const byDay = new Map()
  const add = (iso, entry) => byDay.set(iso, [...(byDay.get(iso) ?? []), entry])
  for (const booking of data?.bookings ?? []) {
    for (const iso of occupiedDays(booking)) if (iso >= from && iso <= to) add(iso, { type: 'booking', booking })
  }
  for (const block of data?.blocked ?? []) add(block.day, { type: 'block', block })
  const days = [...byDay.keys()].sort()

  async function addBlock() {
    if (!day) throw new Error('Choisissez la date à bloquer.')
    await api.addBlocked({ day, scope, roomId, reason })
    setDone('Blocage ajouté.')
    setReason('')
    await load()
  }

  return (
    <section className="space-y-6">
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Calendrier</h1>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="touch-target rounded-xl px-3 font-semibold text-[#9A3412]" onClick={() => { setData(null); setMonth(monthStart(addDays(month, -1))) }}>Mois précédent</button>
        <p className="font-display text-xl font-semibold capitalize text-[#2B211B]">{MONTH_FORMAT.format(new Date(`${month}T00:00:00Z`))}</p>
        <button type="button" className="touch-target rounded-xl px-3 font-semibold text-[#9A3412]" onClick={() => { setData(null); setMonth(monthStart(addDays(monthEnd(month), 1))) }}>Mois suivant</button>
      </div>

      <Notice kind="error">{error}</Notice>
      <Notice kind="success">{done}</Notice>
      {!data && !error && <p className="text-slate-700">Chargement…</p>}
      {data && days.length === 0 && <p className="text-slate-700">Rien de réservé ni de bloqué ce mois-ci.</p>}
      {data && days.length > 0 && (
        <ul aria-label="Jours occupés" className="space-y-3">
          {days.map((iso) => (
            <li key={iso} className="card-surface space-y-2">
              <p className="font-semibold capitalize text-[#2B211B]">{DAY_FORMAT.format(new Date(`${iso}T00:00:00Z`))}</p>
              <ul className="space-y-1 text-sm text-slate-700">
                {byDay.get(iso).map((entry) =>
                  entry.type === 'booking' ? (
                    <li key={`b${entry.booking.id}`}>
                      <Link className="font-semibold text-[#9A3412] underline" to={`/admin/reservations/${entry.booking.id}`}>{ticketLabel(entry.booking.ticket_number)}</Link>{' '}
                      {entry.booking.contact_name} · {FORMULA_LABELS[entry.booking.formula]} · {STATUS_LABELS[entry.booking.status]}
                    </li>
                  ) : (
                    <li key={`x${entry.block.id}`} className="flex flex-wrap items-center justify-between gap-2">
                      <span>Blocage : {SCOPES[entry.block.scope]}{entry.block.room_id ? ` (${entry.block.room_id})` : ''}{entry.block.reason ? ` · ${entry.block.reason}` : ''}</span>
                      <ActionButton className="btn-outline" onError={setError} onAction={async () => { await api.removeBlocked(entry.block.id); setDone('Blocage supprimé.'); await load() }}>
                        Supprimer le blocage
                      </ActionButton>
                    </li>
                  ),
                )}
              </ul>
            </li>
          ))}
        </ul>
      )}

      <form className="card-surface space-y-3" aria-label="Nouveau blocage" onSubmit={(e) => e.preventDefault()}>
        <h2 className="font-display text-xl font-semibold text-[#2B211B]">Bloquer une date</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="field-label" htmlFor="bloc-date">Date</label>
            <input id="bloc-date" type="date" className="input-field" value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="bloc-portee">Ce qui est bloqué</label>
            <select id="bloc-portee" className="input-field" value={scope} onChange={(e) => setScope(e.target.value)}>
              {Object.entries(SCOPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          {scope === 'room' && (
            <div>
              <label className="field-label" htmlFor="bloc-chambre">Chambre</label>
              <select id="bloc-chambre" className="input-field" value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="field-label" htmlFor="bloc-motif">Motif (facultatif)</label>
            <input id="bloc-motif" className="input-field" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        <ActionButton pendingLabel="Enregistrement…" onError={setError} onAction={addBlock}>Bloquer</ActionButton>
      </form>
    </section>
  )
}
