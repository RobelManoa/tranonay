import { useState } from 'react'
import { addDays } from '../admin/stock/dates.js'

const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.']
const MONTH_FORMAT = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const DAY_FORMAT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

const monthStart = (iso) => `${iso.slice(0, 7)}-01`
const nextMonth = (iso) => addDays(`${iso.slice(0, 7)}-28`, 4).slice(0, 7) + '-01'
const previousMonth = (iso) => addDays(monthStart(iso), -1).slice(0, 7) + '-01'

/** Calendrier mensuel de choix d'une plage de dates. Les jours indisponibles sont grisés mais restent choisissables (le serveur tranche). */
export default function Calendrier({ today, range, takenDays, onChange }) {
  const [month, setMonth] = useState(monthStart(range.start || today))
  const [awaitingEnd, setAwaitingEnd] = useState(false)

  const firstWeekday = (new Date(`${month}T00:00:00Z`).getUTCDay() + 6) % 7
  const days = []
  for (let cursor = month; cursor.slice(0, 7) === month.slice(0, 7); cursor = addDays(cursor, 1)) days.push(cursor)

  function pick(day) {
    if (awaitingEnd && day >= range.start) {
      onChange({ start: range.start, end: day })
      setAwaitingEnd(false)
    } else {
      onChange({ start: day, end: day })
      setAwaitingEnd(true)
    }
  }

  const inRange = (day) => Boolean(range.start) && day >= range.start && day <= (range.end || range.start)

  return (
    <div className="card-surface space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="touch-target rounded-xl px-3 font-semibold text-[#9A3412] disabled:opacity-40" aria-label="Mois précédent" disabled={month <= monthStart(today)} onClick={() => setMonth(previousMonth(month))}>
          ‹
        </button>
        <p className="font-display text-lg font-semibold capitalize text-[#2B211B]">{MONTH_FORMAT.format(new Date(`${month}T00:00:00Z`))}</p>
        <button type="button" className="touch-target rounded-xl px-3 font-semibold text-[#9A3412]" aria-label="Mois suivant" onClick={() => setMonth(nextMonth(month))}>
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-600" aria-hidden="true">
        {WEEKDAYS.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: firstWeekday }, (_, i) => (
          <span key={`vide-${i}`} />
        ))}
        {days.map((day) => {
          const taken = takenDays.has(day)
          const selected = inRange(day)
          const label = `${DAY_FORMAT.format(new Date(`${day}T00:00:00Z`))}${taken ? ', indisponible' : ''}${selected ? ', sélectionné' : ''}`
          return (
            <button
              key={day}
              type="button"
              aria-label={label}
              aria-pressed={selected}
              disabled={day < today}
              onClick={() => pick(day)}
              className={`touch-target rounded-lg text-sm font-semibold disabled:cursor-not-allowed disabled:text-slate-300 ${
                selected ? 'bg-[#C2410C] text-white' : taken ? 'bg-slate-200 text-slate-500 line-through' : 'bg-white text-[#2B211B] ring-1 ring-black/10 hover:bg-[#FDF6EC]'
              }`}
            >
              {Number(day.slice(8))}
            </button>
          )
        })}
      </div>
      <p className="text-xs text-slate-600">Les jours grisés ne sont plus disponibles pour cette offre.</p>
    </div>
  )
}
