import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { formatAr, formatDateFr } from '../../lib/format.js'
import ActionButton from '../components/ActionButton.jsx'
import Notice from '../components/Notice.jsx'
import { getEquipmentApi } from '../equipment/api.js'
import { itemTotals } from '../equipment/equipment-stats.js'
import { todayInAntananarivo } from '../stock/dates.js'
import { parseOptionalQuantity, parseQuantity } from '../stock/quantity.js'

const linkButton = 'touch-target rounded-xl px-3 text-sm font-semibold text-[#9A3412] underline underline-offset-2 hover:bg-[#FDF6EC]'
const KIND_LABELS = { add: 'Ajout', breakage: 'Casse', loss: 'Perte', move: 'Déplacement', count: 'Inventaire' }

const ACTIONS = {
  add: { label: 'Ajouter', title: 'Ajouter', submit: "Enregistrer l'ajout", field: 'Quantité' },
  move: { label: 'Déplacer', title: 'Déplacer', submit: 'Déplacer', field: 'Quantité' },
  remove: { label: 'Casse ou perte', title: 'Casse ou perte', submit: 'Enregistrer', field: 'Quantité' },
  count: { label: 'Inventaire', title: 'Inventaire', submit: "Valider l'inventaire", field: 'Quantité constatée' },
}

const signed = (quantity) => `${quantity > 0 ? '+' : '−'}${Math.abs(quantity)}`
const availableMessage = (available) => `Il n'y a que ${available} à cet endroit.`

function gapMessage(gap) {
  if (gap === 0) return 'Le stock correspond à ce que vous avez compté.'
  return gap < 0 ? `Il en manquait ${-gap}.` : `Il y en avait ${gap} de plus.`
}

function EquipmentDialog({ api, item, locations, byLocation, action, today, onClose, onDone }) {
  const config = ACTIONS[action]
  const activeLocations = locations.filter((l) => l.active)
  const stocked = locations.filter((l) => (byLocation[l.id] ?? 0) > 0)
  const sourceOptions = action === 'count' ? locations.filter((l) => l.active || (byLocation[l.id] ?? 0) > 0) : stocked
  const firstSource = sourceOptions[0]?.id ?? ''
  const firstDestination = (activeLocations.find((l) => l.id !== firstSource) ?? activeLocations[0])?.id ?? ''

  const [locationId, setLocationId] = useState(action === 'add' ? (activeLocations[0]?.id ?? '') : firstSource)
  const [toId, setToId] = useState(firstDestination)
  const [kind, setKind] = useState('breakage')
  const [quantity, setQuantity] = useState('')
  const [day, setDay] = useState(today)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const parsed = parseQuantity(quantity, { min: action === 'count' ? 0 : 1 })
  const available = byLocation[locationId] ?? 0
  const gap = action === 'count' && !parsed.error && locationId !== '' ? parsed.value - available : null

  async function submit() {
    if (locationId === '') throw new Error('Choisissez un emplacement.')
    if (parsed.error) throw new Error(parsed.error)
    const value = parsed.value
    if (action === 'add') await api.addEquipment(item.id, Number(locationId), value, day, note)
    else if (action === 'move') {
      if (Number(toId) === Number(locationId)) throw new Error('Choisissez deux emplacements différents.')
      if (value > available) throw new Error(availableMessage(available))
      await api.moveEquipment(item.id, Number(locationId), Number(toId), value, day, note)
    } else if (action === 'remove') {
      if (value > available) throw new Error(availableMessage(available))
      await api.removeEquipment(item.id, Number(locationId), value, kind, day, note)
    } else await api.countEquipment(item.id, Number(locationId), value, today, note)
    await onDone()
  }

  const locationSelect = (id, label, value, onChange, options) => (
    <div>
      <label className="field-label" htmlFor={id}>{label}</label>
      <select id={id} className="input-field" value={value} onChange={(event) => onChange(event.target.value === '' ? '' : Number(event.target.value))}>
        {options.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
    </div>
  )

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center overflow-y-auto bg-black/40 p-4 sm:items-center" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`${config.title} : ${item.name}`} className="card-surface w-full max-w-md space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#2B211B]">{config.title} : {item.name}</h2>

        {action === 'remove' && (
          <div>
            <label className="field-label" htmlFor="materiel-type">Type</label>
            <select id="materiel-type" className="input-field" value={kind} onChange={(event) => setKind(event.target.value)}>
              <option value="breakage">Casse</option>
              <option value="loss">Perte</option>
            </select>
          </div>
        )}

        {action === 'move'
          ? locationSelect('materiel-de', 'De', locationId, setLocationId, sourceOptions)
          : locationSelect('materiel-emplacement', 'Emplacement', locationId, setLocationId, action === 'add' ? activeLocations : sourceOptions)}
        {action === 'move' && locationSelect('materiel-vers', 'Vers', toId, setToId, activeLocations)}

        {locationId !== '' && action !== 'add' && (
          <p className="text-sm text-slate-700">Présents à cet endroit : {available}</p>
        )}

        <div>
          <label className="field-label" htmlFor="materiel-quantite">{config.field}</label>
          <input id="materiel-quantite" className="input-field" inputMode="numeric" autoComplete="off" autoFocus value={quantity} onChange={(event) => setQuantity(event.target.value)} />
        </div>
        {gap !== null && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">{gapMessage(gap)}</p>}

        {action !== 'count' && (
          <div>
            <label className="field-label" htmlFor="materiel-jour">Date</label>
            <input id="materiel-jour" type="date" className="input-field" value={day} max={today} onChange={(event) => setDay(event.target.value)} />
          </div>
        )}
        <div>
          <label className="field-label" htmlFor="materiel-note">Note (facultative)</label>
          <input id="materiel-note" className="input-field" value={note} onChange={(event) => setNote(event.target.value)} autoComplete="off" />
        </div>

        <Notice kind="error">{error}</Notice>
        <div className="flex flex-wrap gap-3">
          <ActionButton onAction={submit} onError={setError} pendingLabel="Enregistrement…">{config.submit}</ActionButton>
          <button type="button" className={linkButton} onClick={onClose}>Annuler</button>
        </div>
      </div>
    </div>
  )
}

async function loadFiche(api, itemId) {
  const [items, locations, stockRows, movements] = await Promise.all([
    api.listItems(),
    api.listLocations(),
    api.loadEquipmentStock(),
    api.listItemMovements(itemId),
  ])
  return { item: items.find((i) => i.id === itemId) ?? null, locations, stockRows, movements }
}

export function Component() {
  const api = useMemo(() => getEquipmentApi(), [])
  const itemId = Number(useParams().itemId)
  const today = todayInAntananarivo()
  const [data, setData] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const reload = useCallback(async () => {
    setData(await loadFiche(api, itemId))
  }, [api, itemId])

  useEffect(() => {
    let current = true
    loadFiche(api, itemId)
      .then((loaded) => current && setData(loaded))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api, itemId])

  const handleError = (message) => {
    setError(message)
    if (!message) setSuccess('')
  }

  if (!data) {
    return (
      <section className="space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Fiche du matériel</h1>
        {error ? <Notice kind="error">{error}</Notice> : <p className="text-slate-700">Chargement…</p>}
      </section>
    )
  }

  const { item, locations, stockRows, movements } = data
  if (!item) {
    return (
      <section className="space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Fiche du matériel</h1>
        <p className="text-slate-700">Cet article n'existe pas.</p>
        <Link to="/admin/materiel" className="font-semibold text-[#9A3412] underline underline-offset-2">Retour au matériel</Link>
      </section>
    )
  }

  const { total, byLocation } = itemTotals(item.id, stockRows)
  const locationName = new Map(locations.map((l) => [l.id, l.name]))

  async function saveEdit() {
    if (editing.name.trim() === '') throw new Error("Saisissez le nom de l'article.")
    const value = editing.value.trim()
    if (value !== '') {
      const parsed = parseOptionalQuantity(value)
      if (parsed.error) throw new Error(`Valeur de remplacement : ${parsed.error}`)
    }
    await api.saveItem({ id: item.id, name: editing.name.trim(), category: editing.category.trim() || 'Autres', replacementValue: value })
    setEditing(null)
    setSuccess('Article modifié.')
    await reload()
  }

  async function toggleActive() {
    await api.setItemActive(item.id, !item.active)
    await reload()
  }

  return (
    <section className="space-y-6">
      <Link to="/admin/materiel" className="text-sm font-semibold text-[#9A3412] underline underline-offset-2">← Retour au matériel</Link>
      <div>
        <h1 className="font-display text-3xl font-semibold text-[#2B211B]">{item.name}</h1>
        <p className="mt-1 text-sm text-slate-700">
          {item.category} · {!item.active && 'désactivé · '}
          Valeur de remplacement :{' '}
          {item.replacement_value === null ? <span>valeur non renseignée</span> : <span>{formatAr(item.replacement_value)}</span>}
        </p>
      </div>

      <div className="card-surface space-y-3">
        <p className="text-lg font-semibold text-[#2B211B]">Total : {total} {total > 1 ? 'exemplaires' : 'exemplaire'}</p>
        <ul aria-label="Quantités par emplacement" className="space-y-1 text-sm text-slate-700">
          {locations.filter((l) => (byLocation[l.id] ?? 0) > 0).map((l) => (
            <li key={l.id} className="flex justify-between gap-4">
              <span>{l.name}</span>
              <span className="font-semibold">{byLocation[l.id]}</span>
            </li>
          ))}
        </ul>
        {total === 0 && <p className="text-sm text-slate-700">Aucun exemplaire en stock.</p>}
      </div>

      <Notice kind="success">{success}</Notice>
      {!dialog && <Notice kind="error">{error}</Notice>}

      <div className="flex flex-wrap gap-1">
        {Object.entries(ACTIONS).map(([key, config]) => (
          <button key={key} type="button" className={linkButton} onClick={() => { setError(''); setSuccess(''); setDialog(key) }}>
            {config.label}
          </button>
        ))}
      </div>

      {editing ? (
        <form className="card-surface space-y-4" onSubmit={(event) => event.preventDefault()}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="fiche-nom">Nom</label>
              <input id="fiche-nom" className="input-field" value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} autoComplete="off" />
            </div>
            <div>
              <label className="field-label" htmlFor="fiche-categorie">Catégorie</label>
              <input id="fiche-categorie" className="input-field" value={editing.category} onChange={(event) => setEditing({ ...editing, category: event.target.value })} autoComplete="off" />
            </div>
            <div>
              <label className="field-label" htmlFor="fiche-valeur">Valeur de remplacement (Ar)</label>
              <input id="fiche-valeur" className="input-field" inputMode="numeric" value={editing.value} onChange={(event) => setEditing({ ...editing, value: event.target.value })} autoComplete="off" />
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <ActionButton type="submit" onAction={saveEdit} onError={handleError} pendingLabel="Enregistrement…">Enregistrer les modifications</ActionButton>
            <button type="button" className={linkButton} onClick={() => { setEditing(null); setError('') }}>Annuler</button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            className={linkButton}
            onClick={() => { setError(''); setSuccess(''); setEditing({ name: item.name, category: item.category, value: item.replacement_value === null ? '' : String(item.replacement_value) }) }}
          >
            Modifier l'article
          </button>
          <ActionButton className={linkButton} onAction={toggleActive} onError={handleError}>
            {item.active ? "Désactiver l'article" : "Réactiver l'article"}
          </ActionButton>
        </div>
      )}

      <div>
        <h2 className="font-display text-xl font-semibold text-[#2B211B]">Historique</h2>
        {movements.length === 0 ? (
          <p className="mt-2 text-sm text-slate-700">Aucun mouvement pour l'instant.</p>
        ) : (
          <ul aria-label="Historique" className="mt-3 space-y-2">
            {movements.map((m) => (
              <li key={m.id} className="card-surface text-sm text-slate-700">
                <span className="font-semibold text-[#2B211B]">{KIND_LABELS[m.kind] ?? m.kind}</span>{' '}
                <span className="font-semibold">{signed(m.quantity)}</span> · {locationName.get(m.location_id) ?? 'Emplacement supprimé'} · {formatDateFr(m.day)}
                {m.note && <> · {m.note}</>}
              </li>
            ))}
          </ul>
        )}
      </div>

      {dialog && (
        <EquipmentDialog
          api={api}
          item={item}
          locations={locations}
          byLocation={byLocation}
          action={dialog}
          today={today}
          onClose={() => setDialog(null)}
          onDone={() => {
            // L'écriture a réussi : on ferme la boîte avant de recharger, pour qu'un échec du rechargement ne fasse pas rejouer l'écriture.
            setDialog(null)
            reload().catch((e) => setError(e.message))
          }}
        />
      )}
    </section>
  )
}
