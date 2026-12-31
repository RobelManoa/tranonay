import { useCallback, useEffect, useMemo, useState } from 'react'
import { formatDateFr } from '../../lib/format.js'
import ActionButton from '../components/ActionButton.jsx'
import Notice from '../components/Notice.jsx'
import { getStockApi } from '../stock/api.js'
import { addDays, todayInAntananarivo } from '../stock/dates.js'
import { parseQuantity, pluralize } from '../stock/quantity.js'
import { bestSellers, countDaysSince, daysOfStockLeft, missingDays, needsRestock, salesTotals } from '../stock/stock-stats.js'

const linkButton = 'touch-target rounded-xl px-3 text-sm font-semibold text-[#9A3412] underline underline-offset-2 hover:bg-[#FDF6EC]'

const ACTIONS = {
  reception: { label: 'Réception', title: 'Réception', submit: 'Enregistrer la réception', field: 'Quantité', min: 1, withDay: true },
  loss: { label: 'Perte ou casse', title: 'Perte ou casse', submit: 'Enregistrer la perte', field: 'Quantité', min: 1, withDay: true },
  count: { label: 'Inventaire', title: 'Inventaire', submit: "Valider l'inventaire", field: 'Quantité constatée', min: 0, withDay: false },
}

function gapMessage(gap, unit) {
  if (gap === 0) return 'Le stock correspond à ce que vous avez compté.'
  if (gap < 0) return `Il manquait ${-gap} ${pluralize(unit, -gap)}.`
  return `Il y avait ${gap} ${pluralize(unit, gap)} de plus.`
}

function ActionDialog({ api, product, action, today, onClose, onDone }) {
  const config = ACTIONS[action]
  const [quantity, setQuantity] = useState('')
  const [day, setDay] = useState(today)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const parsed = parseQuantity(quantity, { min: config.min })
  const gap = action === 'count' && !parsed.error ? parsed.value - product.stock : null

  async function submit() {
    if (parsed.error) throw new Error(parsed.error)
    if (action === 'reception') await api.receiveStock(product.id, parsed.value, day, note)
    else if (action === 'loss') await api.recordLoss(product.id, parsed.value, day, note)
    else await api.recordCount(product.id, parsed.value, note)
    await onDone()
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-4 sm:items-center" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`${config.title} : ${product.name}`} className="card-surface w-full max-w-md space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#2B211B]">
          {config.title} : {product.name}
        </h2>
        {action === 'count' && (
          <p className="text-sm text-slate-700">
            Stock calculé : {product.stock} {pluralize(product.unit, product.stock)}
          </p>
        )}
        <div>
          <label className="field-label" htmlFor="stock-quantite">{config.field}</label>
          <input id="stock-quantite" className="input-field" inputMode="numeric" autoComplete="off" autoFocus value={quantity} onChange={(event) => setQuantity(event.target.value)} />
        </div>
        {gap !== null && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">{gapMessage(gap, product.unit)}</p>}
        {config.withDay && (
          <div>
            <label className="field-label" htmlFor="stock-jour">Date</label>
            <input id="stock-jour" type="date" className="input-field" value={day} max={today} onChange={(event) => setDay(event.target.value)} />
          </div>
        )}
        <div>
          <label className="field-label" htmlFor="stock-note">Note (facultative)</label>
          <input id="stock-note" className="input-field" value={note} onChange={(event) => setNote(event.target.value)} autoComplete="off" />
        </div>
        <Notice kind="error">{error}</Notice>
        <div className="flex flex-wrap gap-3">
          <ActionButton onAction={submit} onError={setError} pendingLabel="Enregistrement…">
            {config.submit}
          </ActionButton>
          <button type="button" className={linkButton} onClick={onClose}>
            Annuler
          </button>
        </div>
      </div>
    </div>
  )
}

export function Component() {
  const api = useMemo(() => getStockApi(), [])
  const today = todayInAntananarivo()
  const [overview, setOverview] = useState(null)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState(null)

  const reload = useCallback(async () => {
    setOverview(await api.loadStockOverview(todayInAntananarivo()))
  }, [api])

  useEffect(() => {
    let current = true
    api.loadStockOverview(todayInAntananarivo())
      .then((data) => current && setOverview(data))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api])

  if (!overview) {
    return (
      <section className="space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Stocks</h1>
        {error ? <Notice kind="error">{error}</Notice> : <p className="text-slate-700">Chargement…</p>}
      </section>
    )
  }

  const { products, salesItems, enteredDays } = overview
  const { sold7, sold30 } = salesTotals({ salesItems, today })
  const entered30 = countDaysSince(enteredDays, today)
  const names = new Map(products.map((p) => [p.id, p.name]))
  const missing = missingDays({ enteredDays, today })
  const lastEntry = [...enteredDays].sort().at(-1)
  const from30 = addDays(today, -29)
  const best = bestSellers(salesItems.filter((item) => item.day >= from30 && item.day <= today))
  const rows = products
    .filter((p) => p.active)
    .map((product) => {
      const daysLeft = daysOfStockLeft({ stock: product.stock, soldLast30: sold30[product.id] ?? 0, enteredDays30: entered30 })
      return { product, daysLeft, restock: needsRestock({ stock: product.stock, threshold: product.low_stock_threshold, daysLeft }) }
    })

  return (
    <section className="space-y-6">
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Stocks</h1>

      <p className="rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-700 ring-1 ring-black/5">
        {lastEntry
          ? `Dernière saisie le ${formatDateFr(lastEntry)}${missing.length > 0 ? ` · ${missing.length} ${missing.length > 1 ? 'jours' : 'jour'} sans saisie` : ''}`
          : "Aucune journée saisie pour l'instant."}
      </p>

      <Notice kind="error">{error}</Notice>

      {rows.length === 0 ? (
        <p className="text-slate-700">Aucun produit actif. Ajoutez vos boissons dans l'écran Produits.</p>
      ) : (
        <ul aria-label="Produits" className="space-y-3">
          {rows.map(({ product, daysLeft, restock }) => (
            <li key={product.id} className="card-surface space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[#2B211B]">{product.name}</p>
                <div className="flex gap-2">
                  {restock && <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-900">À racheter</span>}
                  {product.stock < 0 && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">Stock à vérifier</span>}
                </div>
              </div>
              <p className="text-sm text-slate-700">
                Stock : {product.stock} {pluralize(product.unit, product.stock)} · seuil {product.low_stock_threshold}
              </p>
              <p className="text-sm text-slate-700">
                Ventes : {sold7[product.id] ?? 0} sur 7 jours · {sold30[product.id] ?? 0} sur 30 jours
              </p>
              <p className="text-sm text-slate-700">Jours de stock restants : {daysLeft === null ? '—' : daysLeft}</p>
              <div className="flex flex-wrap gap-1">
                {Object.entries(ACTIONS).map(([key, config]) => (
                  <button key={key} type="button" className={linkButton} onClick={() => setDialog({ product, action: key })}>
                    {config.label}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      {best.length > 0 && (
        <div className="card-surface">
          <h2 className="font-display text-xl font-semibold text-[#2B211B]">Meilleures ventes (30 jours)</h2>
          <ul aria-label="Meilleures ventes" className="mt-3 space-y-1 text-sm text-slate-700">
            {best.map(({ productId, quantity }) => (
              <li key={productId} className="flex justify-between gap-4">
                <span>{names.get(productId) ?? 'Produit supprimé'}</span>
                <span className="font-semibold">{quantity}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {dialog && (
        <ActionDialog
          api={api}
          product={dialog.product}
          action={dialog.action}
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
