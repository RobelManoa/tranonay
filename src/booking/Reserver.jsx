import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import ActionButton from '../admin/components/ActionButton.jsx'
import Notice from '../admin/components/Notice.jsx'
import { addDays, todayInAntananarivo } from '../admin/stock/dates.js'
import Seo from '../components/Seo.jsx'
import { eventTypes, prices, rooms as contentRooms, whatsappLink } from '../data/site.js'
import { buildBookingQuote, daysInclusive, depositFor, eachDay, findConflicts, formatAr } from '../lib/booking.js'
import { formatDateFr } from '../lib/format.js'
import { getBookingApi } from './api.js'
import Calendrier from './Calendrier.jsx'
import TicketCard from './TicketCard.jsx'
import { useCustomer } from './useCustomer.js'

const linkButton = 'touch-target rounded-xl px-3 text-sm font-semibold text-[#9A3412] underline underline-offset-2 hover:bg-[#FDF6EC]'
const choice = (active) =>
  `touch-target w-full rounded-2xl p-4 text-left ring-1 transition-colors ${active ? 'bg-[#C2410C] text-white ring-[#C2410C]' : 'bg-white text-[#2B211B] ring-black/10 hover:bg-[#FDF6EC]'}`
const BATHROOM = { commune: 'Salle de bain commune', privee: 'Salle de bain individuelle' }
const BED = { grand: 'Un grand lit', twin: 'Lit twin (2 lits)' }
const capacity = Object.fromEntries(contentRooms.map((room) => [room.id, room.quantity ?? 1]))
const newKey = () => globalThis.crypto?.randomUUID?.() ?? `cle-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

function Shell({ children }) {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-6">
      <Seo path="/reserver" title="Réserver | Tranonay" description="Réservez la salle, la piscine ou une chambre de Tranonay." noindex />
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Réserver</h1>
      {children}
    </main>
  )
}

function ProfileForm({ api, onSaved }) {
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  return (
    <form className="card-surface space-y-4" onSubmit={(event) => event.preventDefault()} aria-label="Vos coordonnées">
      <h2 className="font-display text-xl font-semibold text-[#2B211B]">Vos coordonnées</h2>
      <p className="text-sm text-slate-700">Nécessaires une seule fois pour vous joindre au sujet de votre réservation.</p>
      <div>
        <label className="field-label" htmlFor="nom">Nom complet</label>
        <input id="nom" className="input-field" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </div>
      <div>
        <label className="field-label" htmlFor="telephone">Téléphone (03x xx xxx xx)</label>
        <input id="telephone" className="input-field" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <Notice kind="error">{error}</Notice>
      <ActionButton pendingLabel="Enregistrement…" onError={setError} onAction={async () => {
        await api.saveProfile({ fullName, phone })
        onSaved()
      }}>
        Continuer
      </ActionButton>
    </form>
  )
}

function Wizard() {
  const api = useMemo(() => getBookingApi(), [])
  const today = todayInAntananarivo()
  const [data, setData] = useState(null) // { info, profile, usage }
  const [loadError, setLoadError] = useState('')
  const [step, setStep] = useState('offre')
  const [formula, setFormula] = useState('')
  const [provider, setProvider] = useState('')
  const [bathroom, setBathroom] = useState('')
  const [bed, setBed] = useState('')
  const [roomId, setRoomId] = useState('')
  const [range, setRange] = useState({ start: '', end: '' })
  const [slots, setSlots] = useState(['jour'])
  const [guests, setGuests] = useState('')
  const [eventType, setEventType] = useState('')
  const [message, setMessage] = useState('')
  const [couplePack, setCouplePack] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState('')
  const [conflictDays, setConflictDays] = useState([])
  const [booking, setBooking] = useState(null)
  const keyRef = useRef({ signature: '', key: '' })

  useEffect(() => {
    let current = true
    Promise.all([api.getInfo(), api.loadProfile(), api.getAvailability(today, addDays(today, 365))])
      .then(([info, profile, usage]) => current && setData({ info, profile, usage }))
      .catch((e) => current && setLoadError(e.message))
    return () => {
      current = false
    }
  }, [api, today])

  const input = useMemo(
    () => ({
      formula,
      provider: formula === 'reception' ? provider : undefined,
      start: range.start,
      end: range.end,
      slots: formula === 'privatisation' ? slots : [],
      guests: guests === '' ? undefined : Number(guests),
      rooms: formula === 'chambre' && roomId ? { [roomId]: 1 } : {},
      couplePacks: formula === 'chambre' && couplePack ? 1 : 0,
    }),
    [formula, provider, range, slots, guests, roomId, couplePack],
  )

  const takenDays = useMemo(() => {
    if (!data || !formula) return new Set()
    const taken = new Set()
    for (const day of eachDay(today, addDays(today, 364))) {
      const probe = formula === 'chambre' ? { ...input, start: day, end: addDays(day, 1) } : { ...input, start: day, end: day }
      if (findConflicts(probe, data.usage, capacity).length > 0) taken.add(day)
    }
    return taken
  }, [data, formula, input, today])

  if (loadError) return <Shell><Notice kind="error">{loadError}</Notice></Shell>
  if (!data) return <Shell><p className="text-slate-700">Chargement…</p></Shell>
  const { info } = data
  if (!info.open) {
    return (
      <Shell>
        <div className="card-surface space-y-3">
          <h2 className="font-display text-xl font-semibold text-[#2B211B]">Réservations bientôt ouvertes</h2>
          <p className="text-slate-700">La réservation en ligne n'est pas encore disponible. En attendant, contactez-nous sur WhatsApp.</p>
          <a className="btn-primary touch-target inline-flex" href={whatsappLink('Bonjour Tranonay, je souhaite réserver.')}>Écrire sur WhatsApp</a>
        </div>
      </Shell>
    )
  }
  if (!data.profile) return <Shell><ProfileForm api={api} onSaved={() => api.loadProfile().then((profile) => setData((prev) => ({ ...prev, profile })))} /></Shell>

  const candidates = contentRooms.filter((room) => (!bathroom || room.bathroom === bathroom) && (!bed || room.bed === bed))
  const bathrooms = [...new Set(contentRooms.map((room) => room.bathroom))]
  const beds = [...new Set(contentRooms.filter((room) => room.bathroom === bathroom).map((room) => room.bed))]
  const conflicts = range.start ? findConflicts(input, data.usage, capacity) : []
  const quote = buildBookingQuote(input)
  const deposit = depositFor(quote.total, info.deposit_percent)
  const nightsOk = formula !== 'chambre' || range.end > range.start
  const tooLong = range.start && daysInclusive(range.start, range.end) > 30
  const dateProblem = !range.start ? 'Choisissez vos dates.' : !nightsOk ? 'Choisissez la date d\'arrivée puis la date de départ (au moins une nuit).' : tooLong ? 'Une réservation ne peut pas dépasser 30 jours.' : formula === 'privatisation' && slots.length === 0 ? 'Choisissez la journée, la nuitée, ou les deux.' : ''
  const takenMessage = conflicts.length > 0 ? `Date déjà prise : ${conflicts.map(formatDateFr).join(', ')}. Choisissez d'autres dates.` : ''

  function chooseFormula(next) {
    setFormula(next)
    setProvider('')
    setBathroom('')
    setBed('')
    setRoomId('')
    setRange({ start: '', end: '' })
    setError('')
    setStep(next === 'privatisation' ? 'date' : 'questions')
  }
  const refreshAvailability = () => api.getAvailability(today, addDays(today, 365)).then((usage) => setData((prev) => ({ ...prev, usage })))

  async function submit() {
    const content = {
      formula, provider: input.provider, start: range.start, end: range.end, slots: input.slots, guests: input.guests, rooms: input.rooms,
      couplePacks: input.couplePacks, eventType: eventType || undefined, message: message || undefined,
    }
    // Même demande (réponse perdue puis nouvel essai) : même clé, donc pas de second ticket. Demande modifiée : nouvelle clé.
    const signature = JSON.stringify(content)
    if (keyRef.current.signature !== signature) keyRef.current = { signature, key: newKey() }
    const request = { ...content, idempotencyKey: keyRef.current.key }
    try {
      setBooking(await api.createBooking(request))
      setStep('ticket')
    } catch (e) {
      if (e.days) {
        setConflictDays(e.days)
        await refreshAvailability().catch(() => {})
        setStep('date')
        return
      }
      throw e
    }
  }

  const back = (to) => (
    <button type="button" className={linkButton} onClick={() => setStep(to)}>Retour</button>
  )

  return (
    <Shell>
      {step === 'offre' && (
        <section className="space-y-3" aria-label="Choix de l'offre">
          <h2 className="font-display text-xl font-semibold text-[#2B211B]">Que souhaitez-vous réserver ?</h2>
          <button type="button" className={choice(false)} onClick={() => chooseFormula('reception')}>
            <strong>Salle de réception</strong><br /><span className="text-sm">À partir de {formatAr(prices.reception.perDay)} par jour</span>
          </button>
          <button type="button" className={choice(false)} onClick={() => chooseFormula('privatisation')}>
            <strong>Privatisation et piscine</strong><br /><span className="text-sm">{formatAr(prices.privatisation.jour)} la journée ou la nuitée</span>
          </button>
          <button type="button" className={choice(false)} onClick={() => chooseFormula('chambre')}>
            <strong>Chambre sur place</strong><br /><span className="text-sm">Nuitée en chambre climatisée</span>
          </button>
        </section>
      )}

      {step === 'questions' && formula === 'reception' && (
        <section className="space-y-3" aria-label="Prestataire">
          <h2 className="font-display text-xl font-semibold text-[#2B211B]">Qui s'occupe de la réception ?</h2>
          <button type="button" aria-pressed={provider === 'externe'} className={choice(provider === 'externe')} onClick={() => setProvider('externe')}>
            <strong>Externe</strong><br /><span className="text-sm">Vous amenez vos prestataires : vous ne payez que la salle ({formatAr(prices.reception.perDay)} par jour).</span>
          </button>
          <button type="button" aria-pressed={provider === 'interne'} className={choice(provider === 'interne')} onClick={() => setProvider('interne')}>
            <strong>Interne</strong><br /><span className="text-sm">Tranonay s'occupe aussi du reste : tarif sur devis.</span>
          </button>
          {provider === 'interne' && (
            <div className="card-surface space-y-2">
              <p className="text-sm text-slate-700">Le prix dépend du nombre de personnes : demandez-nous un devis.</p>
              <a className="btn-primary touch-target inline-flex" href={whatsappLink('Bonjour Tranonay, je souhaite un devis pour une réception avec service interne.\nDates souhaitées :\nNombre de personnes :')}>
                Demander un devis sur WhatsApp
              </a>
            </div>
          )}
          <div className="flex gap-2">{back('offre')}<button type="button" className="btn-primary touch-target" disabled={provider !== 'externe'} onClick={() => setStep('date')}>Continuer</button></div>
        </section>
      )}

      {step === 'questions' && formula === 'chambre' && (
        <section className="space-y-4" aria-label="Choix de la chambre">
          <h2 className="font-display text-xl font-semibold text-[#2B211B]">Quelle chambre ?</h2>
          <div className="space-y-2">
            {bathrooms.map((value) => (
              <button key={value} type="button" aria-pressed={bathroom === value} className={choice(bathroom === value)} onClick={() => { setBathroom(value); setBed(''); setRoomId('') }}>{BATHROOM[value]}</button>
            ))}
          </div>
          {bathroom && beds.length > 1 && (
            <div className="space-y-2">
              {beds.map((value) => (
                <button key={value} type="button" aria-pressed={bed === value} className={choice(bed === value)} onClick={() => { setBed(value); setRoomId('') }}>{BED[value]}</button>
              ))}
            </div>
          )}
          {bathroom && (beds.length <= 1 || bed) && (
            <div className="space-y-2" role="group" aria-label="Chambres disponibles à la réservation">
              {candidates.map((room) => (
                <button key={room.id} type="button" aria-pressed={roomId === room.id} className={choice(roomId === room.id)} onClick={() => setRoomId(room.id)}>
                  <strong>{room.name}</strong> : {formatAr(room.price)} la nuit<br /><span className="text-sm">{room.features.join(' · ')}</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-2">{back('offre')}<button type="button" className="btn-primary touch-target" disabled={!roomId} onClick={() => setStep('date')}>Continuer</button></div>
        </section>
      )}

      {step === 'date' && (
        <section className="space-y-4" aria-label="Choix des dates">
          <h2 className="font-display text-xl font-semibold text-[#2B211B]">{formula === 'chambre' ? 'Arrivée et départ' : 'Vos dates'}</h2>
          {formula === 'privatisation' && (
            <fieldset className="space-y-2">
              <legend className="field-label">Créneaux</legend>
              {[['jour', 'Journée (8h30-18h)'], ['nuit', 'Nuitée (18h-9h)']].map(([slot, text]) => (
                <label key={slot} className="flex items-center gap-2 text-sm font-semibold text-[#2B211B]">
                  <input type="checkbox" checked={slots.includes(slot)} onChange={(e) => setSlots((prev) => (e.target.checked ? [...prev, slot] : prev.filter((s) => s !== slot)))} />
                  {text}
                </label>
              ))}
            </fieldset>
          )}
          <Calendrier today={today} range={range} takenDays={takenDays} onChange={(next) => { setRange(next); setConflictDays([]) }} />
          <Notice kind="error">{takenMessage || (conflictDays.length > 0 ? `Date déjà prise : ${conflictDays.map(formatDateFr).join(', ')}. Choisissez d'autres dates.` : '')}</Notice>
          {range.start && !takenMessage && dateProblem && <p className="text-sm text-slate-700">{dateProblem}</p>}
          {range.start && <p className="text-sm font-semibold text-[#2B211B]">{formatDateFr(range.start)}{range.end !== range.start ? ` → ${formatDateFr(range.end)}` : ''}</p>}
          <div className="flex gap-2">{back(formula === 'privatisation' ? 'offre' : 'questions')}<button type="button" className="btn-primary touch-target" disabled={Boolean(dateProblem) || conflicts.length > 0} onClick={() => setStep('options')}>Continuer</button></div>
        </section>
      )}

      {step === 'options' && (
        <section className="space-y-4" aria-label="Options">
          <h2 className="font-display text-xl font-semibold text-[#2B211B]">Quelques précisions</h2>
          {formula !== 'chambre' && (
            <div>
              <label className="field-label" htmlFor="invites">Nombre de personnes</label>
              <input id="invites" className="input-field" inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value.replace(/\D/g, ''))} />
              {formula === 'reception' && Number(guests) > prices.reception.maxGuests && <p className="mt-1 text-sm text-red-800">La réception accueille {prices.reception.maxGuests} personnes maximum.</p>}
            </div>
          )}
          {formula !== 'chambre' && (
            <div>
              <label className="field-label" htmlFor="evenement">Type d'événement</label>
              <input id="evenement" className="input-field" list="types-evenement" value={eventType} onChange={(e) => setEventType(e.target.value)} maxLength={80} />
              <datalist id="types-evenement">{eventTypes.map((type) => <option key={type} value={type} />)}</datalist>
            </div>
          )}
          {formula === 'chambre' && (
            <label className="flex items-center gap-2 text-sm font-semibold text-[#2B211B]">
              <input type="checkbox" checked={couplePack} onChange={(e) => setCouplePack(e.target.checked)} />
              Ajouter le pack couple (+ {formatAr(prices.couple)} par nuit : repas et petit-déjeuner)
            </label>
          )}
          <div>
            <label className="field-label" htmlFor="message">Message (facultatif)</label>
            <textarea id="message" className="input-field" rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          <div className="flex gap-2">{back('date')}<button type="button" className="btn-primary touch-target" disabled={formula === 'reception' && Number(guests) > prices.reception.maxGuests} onClick={() => setStep('recap')}>Voir le récapitulatif</button></div>
        </section>
      )}

      {step === 'recap' && (
        <section className="space-y-4" aria-label="Récapitulatif">
          <h2 className="font-display text-xl font-semibold text-[#2B211B]">Récapitulatif</h2>
          <ul className="card-surface space-y-1 text-sm text-slate-700" aria-label="Lignes de prix">
            {quote.lines.map((line) => <li key={line.label} className="flex justify-between gap-4"><span>{line.label}</span><strong>{formatAr(line.amount)}</strong></li>)}
          </ul>
          <p className="text-[#2B211B]">Total : <strong>{formatAr(quote.total)}</strong></p>
          <p className="text-[#2B211B]">Acompte à envoyer ({info.deposit_percent} %) : <strong>{formatAr(deposit)}</strong></p>
          <p className="text-sm text-slate-700">Reste à payer sur place : {formatAr(quote.total - deposit)}</p>
          <details className="card-surface text-sm text-slate-700"><summary className="cursor-pointer font-semibold">Politique d'annulation</summary><p className="mt-2 whitespace-pre-line">{info.cancellation_policy}</p></details>
          <label className="flex items-start gap-2 text-sm font-semibold text-[#2B211B]">
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            J'ai lu et j'accepte la politique d'annulation.
          </label>
          <Notice kind="error">{error}</Notice>
          <div className="flex gap-2">
            {back('options')}
            <ActionButton disabled={!accepted || quote.total < 1} pendingLabel="Création du ticket…" onError={setError} onAction={submit}>Valider ma réservation</ActionButton>
          </div>
        </section>
      )}

      {step === 'ticket' && booking && (
        <section className="space-y-4" aria-label="Votre ticket">
          <Notice kind="success">Votre ticket est créé. Les dates sont retenues pendant 2 heures.</Notice>
          <TicketCard booking={booking} info={info} api={api} onChange={async () => setBooking((await api.listMyBookings()).find((b) => b.id === booking.id) ?? booking)} />
          <Link className={linkButton} to="/mon-compte">Voir mon compte et mes réservations</Link>
        </section>
      )}
    </Shell>
  )
}

export function Component() {
  const customer = useCustomer()
  if (customer.status === 'loading') return <Shell><p className="text-slate-700">Chargement…</p></Shell>
  if (customer.status === 'anonymous') return <Navigate to={`/connexion?retour=${encodeURIComponent('/reserver')}`} replace />
  if (customer.status === 'error') return <Shell><Notice kind="error">{customer.error}</Notice></Shell>
  return <Wizard />
}
