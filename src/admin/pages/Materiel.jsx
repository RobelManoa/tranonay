import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatAr } from '../../lib/format.js'
import ActionButton from '../components/ActionButton.jsx'
import Notice from '../components/Notice.jsx'
import QuantityStepper from '../components/QuantityStepper.jsx'
import { getEquipmentApi } from '../equipment/api.js'
import { filterByLocation, groupByCategory, itemTotals, matchesSearch, summarize } from '../equipment/equipment-stats.js'
import { addDays, todayInAntananarivo } from '../stock/dates.js'
import { parseOptionalQuantity } from '../stock/quantity.js'

const EMPTY_FORM = { name: '', category: '', value: '', quantities: {} }
const chip = 'touch-target rounded-full px-4 text-sm font-semibold ring-1 ring-black/10 aria-pressed:bg-[#C2410C] aria-pressed:text-white'

async function loadAll(api, today) {
  const [items, locations, stockRows, movements] = await Promise.all([
    api.listItems(),
    api.listLocations(),
    api.loadEquipmentStock(),
    api.loadRecentMovements(addDays(today, -30)),
  ])
  return { items, locations, stockRows, movements }
}

export function Component() {
  const api = useMemo(() => getEquipmentApi(), [])
  const today = todayInAntananarivo()
  const [data, setData] = useState(null)
  const [locationId, setLocationId] = useState(null)
  const [query, setQuery] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const reload = useCallback(async () => {
    setData(await loadAll(api, todayInAntananarivo()))
  }, [api])

  useEffect(() => {
    let current = true
    loadAll(api, todayInAntananarivo())
      .then((loaded) => current && setData(loaded))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api])

  const handleError = (message) => {
    setError(message)
    if (!message) setSuccess('')
  }

  if (!data) {
    return (
      <section className="space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Matériel</h1>
        {error ? <Notice kind="error">{error}</Notice> : <p className="text-slate-700">Chargement…</p>}
      </section>
    )
  }

  const { items, locations, stockRows, movements } = data
  const activeLocations = locations.filter((l) => l.active)
  const summary = summarize({ items, stockRows, movements, today })
  const visible = filterByLocation(items, stockRows, locationId, { includeInactive: showInactive }).filter((item) => matchesSearch(item.name, query))
  const groups = groupByCategory(visible)
  const categories = [...new Set(items.map((item) => item.category))]

  async function createItem() {
    if (form.name.trim() === '') throw new Error("Saisissez le nom de l'article.")
    const value = form.value.trim()
    if (value !== '') {
      const parsed = parseOptionalQuantity(value)
      if (parsed.error) throw new Error(`Valeur de remplacement : ${parsed.error}`)
    }
    const quantities = {}
    for (const location of activeLocations) {
      const parsed = parseOptionalQuantity(form.quantities[location.id])
      if (parsed.error) throw new Error(`${location.name} : ${parsed.error}`)
      if (parsed.value > 0) quantities[location.id] = parsed.value
    }
    await api.createItem({ name: form.name.trim(), category: form.category.trim() || 'Autres', replacementValue: value, quantities })
    setForm(EMPTY_FORM)
    setFormOpen(false)
    setSuccess('Article créé.')
    await reload()
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Matériel</h1>
        <Link to="/admin/materiel/emplacements" className="touch-target flex items-center px-3 text-sm font-semibold text-[#9A3412] underline underline-offset-2">
          Gérer les emplacements
        </Link>
      </div>

      <div role="group" aria-label="Synthèse" className="card-surface grid gap-3 text-sm text-slate-700 sm:grid-cols-3">
        <p>
          <span className="block text-2xl font-semibold text-[#2B211B]">{summary.itemCount} {summary.itemCount > 1 ? 'articles' : 'article'}</span>
          actifs
        </p>
        <p>
          <span className="block text-2xl font-semibold text-[#2B211B]">{formatAr(summary.totalValue)}</span>
          valeur de remplacement
        </p>
        <p>
          <span className="block text-2xl font-semibold text-[#2B211B]">{formatAr(summary.lossValue30)}</span>
          casse et pertes (30 jours)
        </p>
      </div>

      <div role="group" aria-label="Étage" className="flex flex-wrap gap-2">
        <button type="button" className={chip} aria-pressed={locationId === null} onClick={() => setLocationId(null)}>
          Tout
        </button>
        {activeLocations.map((location) => (
          <button key={location.id} type="button" className={chip} aria-pressed={locationId === location.id} onClick={() => setLocationId(location.id)}>
            {location.name}
          </button>
        ))}
      </div>

      <div className="max-w-sm">
        <label className="field-label" htmlFor="recherche-materiel">Rechercher un article</label>
        <input id="recherche-materiel" className="input-field" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" />
      </div>

      <label className="flex items-center gap-2 text-sm font-semibold text-[#2B211B]">
        <input type="checkbox" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} />
        Afficher les articles désactivés
      </label>

      <Notice kind="success">{success}</Notice>
      {!formOpen && <Notice kind="error">{error}</Notice>}

      {groups.length === 0 ? (
        <p className="text-slate-700">Aucun article à afficher.</p>
      ) : (
        <ul aria-label="Articles" className="space-y-6">
          {groups.map((group) => (
            <li key={group.category}>
              <h2 className="font-display text-xl font-semibold text-[#2B211B]">{group.category}</h2>
              <ul className="mt-3 space-y-3">
                {group.items.map((item) => {
                  const { total, byLocation } = itemTotals(item.id, stockRows)
                  const breakdown = locations
                    .filter((l) => (byLocation[l.id] ?? 0) > 0)
                    .map((l) => `${l.name} ${byLocation[l.id]}`)
                    .join(' · ')
                  return (
                    <li key={item.id} className="card-surface">
                      <Link to={`/admin/materiel/${item.id}`} className="font-semibold text-[#2B211B] underline-offset-2 hover:underline">
                        {item.name} — {locationId === null ? total : (byLocation[locationId] ?? 0)}
                      </Link>
                      {!item.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">Désactivé</span>}
                      {locationId === null && <p className="mt-1 text-sm text-slate-700">{breakdown || 'Aucun exemplaire en stock'}</p>}
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}

      {!formOpen ? (
        <button type="button" className="btn-primary touch-target" onClick={() => { setFormOpen(true); setError(''); setSuccess('') }}>
          Ajouter un article
        </button>
      ) : (
        <form aria-label="Nouvel article" className="card-surface space-y-4" onSubmit={(event) => event.preventDefault()}>
          <h2 className="font-display text-xl font-semibold text-[#2B211B]">Nouvel article</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="article-nom">Nom</label>
              <input id="article-nom" className="input-field" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} autoComplete="off" />
            </div>
            <div>
              <label className="field-label" htmlFor="article-categorie">Catégorie</label>
              <input id="article-categorie" className="input-field" list="categories-materiel" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} autoComplete="off" />
              <datalist id="categories-materiel">
                {categories.map((c) => <option key={c} value={c} />)}
              </datalist>
            </div>
            <div>
              <label className="field-label" htmlFor="article-valeur">Valeur de remplacement (Ar)</label>
              <input id="article-valeur" className="input-field" inputMode="numeric" value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} autoComplete="off" />
              <p className="mt-1 text-xs text-slate-600">Prix d'un exemplaire, facultatif.</p>
            </div>
          </div>
          <fieldset className="space-y-3">
            <legend className="field-label">Quantités de départ</legend>
            {activeLocations.map((location) => (
              <div key={location.id} className="flex items-center justify-between gap-3">
                <span className="text-sm text-slate-700">{location.name}</span>
                <QuantityStepper
                  label={`Quantité de départ : ${location.name}`}
                  value={form.quantities[location.id] ?? ''}
                  onChange={(value) => setForm((current) => ({ ...current, quantities: { ...current.quantities, [location.id]: value } }))}
                />
              </div>
            ))}
          </fieldset>
          <Notice kind="error">{error}</Notice>
          <div className="flex flex-wrap gap-3">
            <ActionButton type="submit" onAction={createItem} onError={handleError} pendingLabel="Création…">
              Créer l'article
            </ActionButton>
            <button type="button" className="touch-target px-3 text-sm font-semibold text-[#9A3412] underline underline-offset-2" onClick={() => { setFormOpen(false); setError('') }}>
              Annuler
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
