import { useState } from 'react'
import { Link } from 'react-router-dom'
import ActionButton from '../admin/components/ActionButton.jsx'
import Notice from '../admin/components/Notice.jsx'
import { whatsappLink } from '../data/site.js'
import { formatAr, ticketLabel, ussdCode } from '../lib/booking.js'
import { formatDateFr } from '../lib/format.js'
import { FORMULA_LABELS, SLOT_LABELS, STATUS_LABELS, formatCountdown } from './labels.js'
import { useNow } from './useCustomer.js'

const linkButton = 'touch-target rounded-xl px-3 text-sm font-semibold text-[#9A3412] underline underline-offset-2 hover:bg-[#FDF6EC]'

function period(booking) {
  const start = formatDateFr(booking.start_date)
  if (booking.end_date === booking.start_date) return start
  return `${start} → ${formatDateFr(booking.end_date)}`
}

function Payment({ booking, info, label }) {
  const now = useNow()
  const [copied, setCopied] = useState('')
  const code = ussdCode(info.mobile_money_number, booking.deposit_amount)
  const remaining = new Date(booking.hold_expires_at).getTime() - now

  async function copy(text, what) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
    } catch {
      setCopied('')
    }
  }

  return (
    <div className="space-y-3 rounded-2xl bg-[#FDF6EC] p-4 ring-1 ring-black/5">
      <p className="font-semibold text-[#2B211B]">
        Envoyez l'acompte de {formatAr(booking.deposit_amount)} par MVola au {info.mobile_money_number} ({info.mobile_money_holder}).
      </p>
      <p className="break-all rounded-xl bg-white px-3 py-2 font-mono text-sm" aria-label="Code MVola">
        {code}
      </p>
      <div className="flex flex-wrap gap-2">
        <a className="btn-primary touch-target" href={`tel:${code.replace(/#/g, '%23')}`}>
          Composer le code
        </a>
        <button type="button" className={linkButton} onClick={() => copy(code, 'code')}>
          {copied === 'code' ? 'Code copié' : 'Copier le code'}
        </button>
        <button type="button" className={linkButton} onClick={() => copy(label, 'ticket')}>
          {copied === 'ticket' ? 'Ticket copié' : 'Copier le ticket'}
        </button>
      </div>
      <p className="text-sm text-slate-700">
        Après le code, entrez <strong>{label}</strong> quand le numéro de ticket est demandé, puis validez.
      </p>
      <p className="text-sm font-semibold text-[#9A3412]" aria-live="off">
        Temps restant : {formatCountdown(remaining)}
      </p>
    </div>
  )
}

/** Un ticket : résumé, instructions de paiement, déclaration du transfert, annulation, reçu. */
export default function TicketCard({ booking, info, api, onChange }) {
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(null)
  const label = ticketLabel(booking.ticket_number, info.ticket_prefix)
  const now = useNow()
  // Une retenue écoulée vaut « expirée » même si le serveur n'a pas encore mis le statut à jour.
  const status = booking.status === 'awaiting_transfer' && new Date(booking.hold_expires_at).getTime() <= now ? 'expired' : booking.status
  const rooms = Object.keys(booking.rooms ?? {})

  async function openCancellation() {
    setPreview(await api.cancellationPreview(booking.id))
  }

  async function confirmCancellation() {
    await api.requestCancellation(booking.id)
    setPreview(null)
    await onChange()
  }

  return (
    <article className="card-surface space-y-4" aria-label={`Ticket ${label}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-2xl font-semibold text-[#2B211B]">{label}</h2>
        <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-900">{STATUS_LABELS[status]}</span>
      </div>
      <p className="text-sm text-slate-700">
        {FORMULA_LABELS[booking.formula]}
        {rooms.length > 0 ? ` (${rooms.join(', ')})` : ''}
        {booking.slots?.length > 0 ? ` : ${booking.slots.map((slot) => SLOT_LABELS[slot]).join(' + ')}` : ''}
        <br />
        {period(booking)}
      </p>
      <p className="text-sm text-slate-700">
        Total : <strong>{formatAr(booking.total)}</strong> · Acompte ({booking.deposit_percent} %) : <strong>{formatAr(booking.deposit_amount)}</strong> · Reste à payer sur place :{' '}
        <strong>{formatAr(booking.total - (booking.amount_received ?? booking.deposit_amount))}</strong>
      </p>

      {status === 'awaiting_transfer' && (
        <>
          <Payment booking={booking} info={info} label={label} />
          <div className="flex flex-wrap gap-2">
            <ActionButton
              pendingLabel="Envoi…"
              onError={setError}
              onAction={async () => {
                await api.declareTransfer(booking.id)
                await onChange()
              }}
            >
              J'ai envoyé l'acompte
            </ActionButton>
            <button type="button" className={linkButton} onClick={() => openCancellation().catch((e) => setError(e.message))}>
              Annuler ce ticket
            </button>
          </div>
        </>
      )}

      {status === 'transfer_declared' && <Notice kind="success">Nous vérifions votre transfert. Vous recevrez votre reçu après validation.</Notice>}

      {status === 'confirmed' && (
        <div className="flex flex-wrap items-center gap-2">
          <Link className="btn-primary touch-target" to={`/mes-reservations/${label}/recu`}>
            Voir le reçu
          </Link>
          {booking.cancel_requested_at ? (
            <Notice kind="success">
              {booking.refund_eligible
                ? 'Demande d\'annulation enregistrée : remboursement prévu, moins les frais MVola.'
                : 'Demande d\'annulation enregistrée : délai dépassé, pas de remboursement.'}
            </Notice>
          ) : (
            <button type="button" className={linkButton} onClick={() => openCancellation().catch((e) => setError(e.message))}>
              Demander l'annulation
            </button>
          )}
        </div>
      )}

      {status === 'expired' && (
        <p className="text-sm text-slate-700">
          Le délai est écoulé et les dates ont été libérées. Si vous avez déjà envoyé l'acompte,{' '}
          <a className="font-semibold text-[#9A3412] underline" href={whatsappLink(`Bonjour, j'ai envoyé l'acompte du ticket ${label} après le délai.`)}>
            contactez-nous sur WhatsApp
          </a>
          .
        </p>
      )}

      {(status === 'refused' || status === 'cancelled') && booking.status_message && <p className="text-sm text-slate-700">{booking.status_message}</p>}
      {status === 'cancelled' && booking.refund_amount > 0 && (
        <Notice kind="success">
          {booking.refunded_at ? `Remboursé : ${formatAr(booking.refund_amount)}.` : `Remboursement de ${formatAr(booking.refund_amount)} en préparation.`}
        </Notice>
      )}

      {preview && (
        <div className="space-y-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200" role="dialog" aria-label="Confirmer l'annulation">
          <p className="text-sm font-semibold text-amber-900">
            {preview.kind === 'release'
              ? 'Ce ticket n\'a pas été payé : il sera annulé et les dates libérées.'
              : preview.eligible
                ? 'Annulation à temps : votre acompte sera remboursé, moins les frais de transfert MVola.'
                : 'Délai dépassé (moins de 2 jours avant le début) : l\'acompte ne sera pas remboursé.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <ActionButton pendingLabel="Envoi…" onError={setError} onAction={confirmCancellation}>
              Confirmer l'annulation
            </ActionButton>
            <button type="button" className={linkButton} onClick={() => setPreview(null)}>
              Renoncer
            </button>
          </div>
        </div>
      )}

      <Notice kind="error">{error}</Notice>
    </article>
  )
}
