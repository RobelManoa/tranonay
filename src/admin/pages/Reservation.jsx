import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { FORMULA_LABELS, SLOT_LABELS, STATUS_LABELS } from '../../booking/labels.js'
import { formatAr, ticketLabel } from '../../lib/booking.js'
import { formatDateFr } from '../../lib/format.js'
import { getBookingsAdminApi, phoneToWhatsapp } from '../bookings/api.js'
import ActionButton from '../components/ActionButton.jsx'
import Notice from '../components/Notice.jsx'
import { parseQuantity } from '../stock/quantity.js'

function Block({ title, children }) {
  return (
    <div className="card-surface space-y-3">
      <h2 className="font-display text-xl font-semibold text-[#2B211B]">{title}</h2>
      {children}
    </div>
  )
}

function Actions({ booking, api, reload }) {
  const [amount, setAmount] = useState(String(booking.deposit_amount))
  const [ref, setRef] = useState('')
  const [lowConfirmed, setLowConfirmed] = useState(false)
  const [refuseMessage, setRefuseMessage] = useState('')
  const [fee, setFee] = useState('0')
  // Demande du client hors délai → sans remboursement ; dans les délais → moins les frais ; annulation par Tranonay → intégral.
  const [refundMode, setRefundMode] = useState(booking.cancel_requested_at ? (booking.refund_eligible === false ? 'none' : 'fee') : 'full')
  const [cancelMessage, setCancelMessage] = useState('')
  const [start, setStart] = useState(booking.start_date)
  const [end, setEnd] = useState(booking.end_date)
  const [note, setNote] = useState(booking.internal_note ?? '')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const status = booking.status
  const open = ['awaiting_transfer', 'transfer_declared', 'confirmed'].includes(status)

  const run = (message, action) => async () => {
    setDone('')
    await action()
    await reload()
    setDone(message)
  }

  async function validate() {
    const parsed = parseQuantity(amount, { min: 1 })
    if (parsed.error) throw new Error('Indiquez le montant reçu.')
    if (parsed.value < booking.deposit_amount && !lowConfirmed) {
      setLowConfirmed(true)
      throw new Error(`Le montant reçu est inférieur à l'acompte attendu (${formatAr(booking.deposit_amount)}). Cliquez à nouveau pour valider quand même.`)
    }
    await api.confirm(booking.id, parsed.value, ref)
  }

  async function cancel() {
    const received = booking.amount_received ?? 0
    if (refundMode === 'none') return api.cancel(booking.id, received, cancelMessage)
    if (refundMode === 'full') return api.cancel(booking.id, 0, cancelMessage)
    const parsed = parseQuantity(fee || '0', { min: 0 })
    if (parsed.error) throw new Error('Indiquez des frais valides.')
    return api.cancel(booking.id, parsed.value, cancelMessage)
  }

  return (
    <div className="space-y-4">
      <Notice kind="error">{error}</Notice>
      <Notice kind="success">{done}</Notice>

      {(status === 'transfer_declared' || status === 'expired') && (
        <Block title={status === 'expired' ? 'Rétablir et valider le paiement' : 'Valider le paiement'}>
          {status === 'expired' && <p className="text-sm text-slate-700">Le délai est écoulé. Le ticket n'est rétabli que si les dates sont encore libres.</p>}
          <div>
            <label className="field-label" htmlFor="montant-recu">Montant reçu (Ar)</label>
            <input id="montant-recu" className="input-field" inputMode="numeric" value={amount} onChange={(e) => { setAmount(e.target.value); setLowConfirmed(false) }} />
          </div>
          <div>
            <label className="field-label" htmlFor="ref-mvola">Référence MVola (facultative)</label>
            <input id="ref-mvola" className="input-field" value={ref} onChange={(e) => setRef(e.target.value)} />
          </div>
          <ActionButton pendingLabel="Validation…" onError={setError} onAction={run('Paiement validé.', validate)}>
            {status === 'expired' ? 'Rétablir et valider' : 'Valider le paiement'}
          </ActionButton>
        </Block>
      )}

      {status === 'transfer_declared' && (
        <Block title="Refuser le transfert">
          <div>
            <label className="field-label" htmlFor="motif-refus">Message au client (facultatif)</label>
            <input id="motif-refus" className="input-field" value={refuseMessage} onChange={(e) => setRefuseMessage(e.target.value)} />
          </div>
          <ActionButton className="btn-outline" pendingLabel="Refus…" onError={setError} onAction={run('Transfert refusé.', () => api.refuse(booking.id, refuseMessage))}>
            Refuser
          </ActionButton>
        </Block>
      )}

      {open && (
        <Block title="Annuler la réservation">
          {booking.amount_received > 0 && (
            <fieldset className="space-y-2">
              <legend className="field-label">Remboursement de l'acompte reçu ({formatAr(booking.amount_received)})</legend>
              {[['full', 'Remboursement intégral'], ['fee', 'Moins les frais de transfert'], ['none', 'Sans remboursement']].map(([value, text]) => (
                <label key={value} className="flex items-center gap-2 text-sm font-semibold text-[#2B211B]">
                  <input type="radio" name="remboursement" checked={refundMode === value} onChange={() => setRefundMode(value)} />
                  {text}
                </label>
              ))}
              {refundMode === 'fee' && (
                <div>
                  <label className="field-label" htmlFor="frais">Frais de transfert retenus (Ar)</label>
                  <input id="frais" className="input-field" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} />
                </div>
              )}
            </fieldset>
          )}
          <div>
            <label className="field-label" htmlFor="motif-annulation">Message (facultatif)</label>
            <input id="motif-annulation" className="input-field" value={cancelMessage} onChange={(e) => setCancelMessage(e.target.value)} />
          </div>
          <ActionButton className="btn-outline" pendingLabel="Annulation…" onError={setError} onAction={run('Réservation annulée.', cancel)}>
            Annuler la réservation
          </ActionButton>
        </Block>
      )}

      {status === 'cancelled' && booking.refund_amount > 0 && !booking.refunded_at && (
        <Block title="Remboursement">
          <p className="text-sm text-slate-700">Envoyez {formatAr(booking.refund_amount)} par MVola au numéro qui a envoyé l'acompte, puis marquez-le.</p>
          <ActionButton pendingLabel="Enregistrement…" onError={setError} onAction={run('Remboursement enregistré.', () => api.markRefunded(booking.id))}>
            Marquer remboursé
          </ActionButton>
        </Block>
      )}

      {['awaiting_transfer', 'transfer_declared', 'confirmed'].includes(status) && (
        <Block title="Modifier les dates">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="nouvelle-debut">Nouveau début</label>
              <input id="nouvelle-debut" type="date" className="input-field" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div>
              <label className="field-label" htmlFor="nouvelle-fin">Nouvelle fin</label>
              <input id="nouvelle-fin" type="date" className="input-field" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>
          <p className="text-sm text-slate-700">Le prix est recalculé avec les tarifs actuels ; l'acompte déjà reçu ne change pas.</p>
          <ActionButton className="btn-outline" pendingLabel="Déplacement…" onError={setError} onAction={run('Dates modifiées.', () => api.reschedule(booking.id, start, end))}>
            Déplacer la réservation
          </ActionButton>
        </Block>
      )}

      <Block title="Note interne">
        <label className="sr-only" htmlFor="note-interne">Note interne</label>
        <textarea id="note-interne" className="input-field" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        <ActionButton className="btn-outline" pendingLabel="Enregistrement…" onError={setError} onAction={run('Note enregistrée.', () => api.saveNote(booking.id, note))}>
          Enregistrer la note
        </ActionButton>
      </Block>
    </div>
  )
}

export function Component() {
  const { id } = useParams()
  const api = useMemo(() => getBookingsAdminApi(), [])
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    setData(await api.get(id))
  }, [api, id])

  useEffect(() => {
    let current = true
    api
      .get(id)
      .then((result) => current && setData(result))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api, id])

  if (!data) {
    return (
      <section className="space-y-4">
        <Link to="/admin/reservations" className="text-sm font-semibold text-[#9A3412] underline">Retour aux réservations</Link>
        {error ? <Notice kind="error">{error}</Notice> : <p className="text-slate-700">Chargement…</p>}
      </section>
    )
  }
  const { booking, events } = data
  const phone = phoneToWhatsapp(booking.contact_phone)
  const rooms = Object.keys(booking.rooms ?? {})

  return (
    <section className="space-y-6">
      <Link to="/admin/reservations" className="text-sm font-semibold text-[#9A3412] underline">Retour aux réservations</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-3xl font-semibold text-[#2B211B]">{ticketLabel(booking.ticket_number)}</h1>
        <span className="rounded-full bg-orange-100 px-3 py-1 text-sm font-semibold text-orange-900">{STATUS_LABELS[booking.status]}</span>
      </div>

      {booking.cancel_requested_at && booking.status === 'confirmed' && (
        <Notice kind={booking.refund_eligible ? 'success' : 'error'}>
          Le client demande l'annulation : {booking.refund_eligible ? 'remboursement prévu, moins les frais MVola.' : 'délai dépassé, pas de remboursement.'}
        </Notice>
      )}

      <Block title="Détail">
        <dl className="grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
          <div><dt className="font-semibold">Client</dt><dd>{booking.contact_name} · {booking.contact_phone}</dd></div>
          <div><dt className="font-semibold">Offre</dt><dd>{FORMULA_LABELS[booking.formula]}{rooms.length > 0 ? ` (${rooms.join(', ')})` : ''}{booking.slots?.length > 0 ? ` : ${booking.slots.map((s) => SLOT_LABELS[s]).join(' + ')}` : ''}</dd></div>
          <div><dt className="font-semibold">Dates</dt><dd>{formatDateFr(booking.start_date)}{booking.end_date !== booking.start_date ? ` → ${formatDateFr(booking.end_date)}` : ''}</dd></div>
          <div><dt className="font-semibold">Personnes</dt><dd>{booking.guests ?? '—'}</dd></div>
          <div><dt className="font-semibold">Total</dt><dd>{formatAr(booking.total)}</dd></div>
          <div><dt className="font-semibold">Acompte attendu ({booking.deposit_percent} %)</dt><dd>{formatAr(booking.deposit_amount)}</dd></div>
          {booking.amount_received != null && <div><dt className="font-semibold">Acompte reçu</dt><dd>{formatAr(booking.amount_received)}{booking.mobile_money_ref ? ` · réf. ${booking.mobile_money_ref}` : ''}</dd></div>}
          {booking.event_type && <div><dt className="font-semibold">Événement</dt><dd>{booking.event_type}</dd></div>}
          {booking.message && <div className="sm:col-span-2"><dt className="font-semibold">Message du client</dt><dd>{booking.message}</dd></div>}
        </dl>
        <ul aria-label="Lignes du devis" className="space-y-1 text-sm text-slate-700">
          {(booking.quote?.lines ?? []).map((line) => <li key={line.label} className="flex justify-between gap-4"><span>{line.label}</span><span>{formatAr(line.amount)}</span></li>)}
        </ul>
        {phone && (
          <a className="btn-outline touch-target inline-flex" href={`https://wa.me/${phone}?text=${encodeURIComponent(`Bonjour, au sujet de votre réservation ${ticketLabel(booking.ticket_number)} à Tranonay.`)}`}>
            Répondre sur WhatsApp
          </a>
        )}
      </Block>

      <Actions key={booking.id} booking={booking} api={api} reload={reload} />

      <Block title="Historique">
        <ul aria-label="Historique" className="space-y-1 text-sm text-slate-700">
          {events.map((event) => (
            <li key={event.id}>{new Date(event.at).toLocaleString('fr-FR', { timeZone: 'Indian/Antananarivo' })} · {event.actor}{event.note ? ` : ${event.note}` : ''}</li>
          ))}
        </ul>
      </Block>
    </section>
  )
}
