import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { formatAr, formatDateFr } from '../../lib/format.js'
import ActionButton from '../components/ActionButton.jsx'
import Notice from '../components/Notice.jsx'
import QuantityStepper from '../components/QuantityStepper.jsx'
import { getStockApi } from '../stock/api.js'
import { isFutureDay, todayInAntananarivo } from '../stock/dates.js'
import { parseOptionalQuantity } from '../stock/quantity.js'

const EMPTY_DAY = { exists: false, quantities: {}, prices: {} }

export function Component() {
  const api = useMemo(() => getStockApi(), [])
  const today = todayInAntananarivo()
  const [day, setDay] = useState(today)
  const [products, setProducts] = useState(null)
  const [saved, setSaved] = useState(EMPTY_DAY)
  const [values, setValues] = useState({})
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [lineErrors, setLineErrors] = useState({})
  const [loadingDay, setLoadingDay] = useState(true)
  const shownDay = useRef(day)

  const loadProducts = useCallback(async () => {
    const overview = await api.loadStockOverview(todayInAntananarivo())
    setProducts(overview.products)
  }, [api])

  const loadDay = useCallback(
    async (target) => {
      const data = await api.getSalesDay(target)
      // Une autre date est affichée entre-temps : ce résultat ne la concerne pas.
      if (shownDay.current !== target) return
      setSaved(data)
      setValues(Object.fromEntries(Object.entries(data.quantities).map(([id, quantity]) => [id, String(quantity)])))
      setLineErrors({})
    },
    [api],
  )

  useEffect(() => {
    let current = true
    api.loadStockOverview(todayInAntananarivo())
      .then((overview) => current && setProducts(overview.products))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api])

  const future = isFutureDay(day)
  useEffect(() => {
    if (!day || future) return undefined
    let current = true
    api.getSalesDay(day)
      .then((data) => {
        if (!current) return
        setSaved(data)
        setValues(Object.fromEntries(Object.entries(data.quantities).map(([id, quantity]) => [id, String(quantity)])))
        setLineErrors({})
        setLoadingDay(false)
      })
      .catch((e) => {
        if (!current) return
        // Échec : on n'affiche plus les quantités d'une autre date et la saisie reste bloquée jusqu'au choix d'une date qui se charge.
        setSaved(EMPTY_DAY)
        setValues({})
        setError(e.message)
      })
    return () => {
      current = false
    }
  }, [api, day, future])
  // Tant que la journée choisie n'est pas chargée, la saisie est bloquée : elle serait écrasée par les quantités chargées.
  const dayLoading = loadingDay && Boolean(day) && !future

  const handleError = (message) => {
    setError(message)
    if (!message) setSuccess('')
  }

  const shown = useMemo(
    () => (products ?? []).filter((p) => p.active || (saved.quantities[p.id] ?? 0) > 0),
    [products, saved],
  )

  const lines = shown.map((product) => {
    const parsed = parseOptionalQuantity(values[product.id])
    const savedQty = saved.quantities[product.id] ?? 0
    const quantity = parsed.error ? null : parsed.value
    const price = quantity === savedQty && saved.prices[product.id] !== undefined ? saved.prices[product.id] : product.sell_price
    return {
      product,
      quantity,
      subtotal: quantity === null ? 0 : quantity * price,
      check: quantity !== null && product.stock - (quantity - savedQty) < 0,
      readOnly: !product.active,
    }
  })
  const total = lines.reduce((sum, line) => sum + line.subtotal, 0)

  async function save() {
    const errors = {}
    const quantities = {}
    for (const { product } of lines) {
      const parsed = parseOptionalQuantity(values[product.id])
      if (parsed.error) errors[product.id] = parsed.error
      else quantities[product.id] = parsed.value
    }
    setLineErrors(errors)
    const bad = shown.filter((p) => errors[p.id])
    if (bad.length > 0) throw new Error(`Corrigez les quantités : ${bad.map((p) => p.name).join(', ')}.`)
    await api.saveSalesDay(day, quantities, '')
    setSuccess(`Journée du ${formatDateFr(day)} enregistrée.`)
    await Promise.all([loadProducts(), loadDay(day)])
  }

  return (
    <section className="space-y-6">
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Comptes du jour</h1>

      <div className="max-w-xs">
        <label className="field-label" htmlFor="jour">Date</label>
        <input id="jour" type="date" className="input-field" value={day} max={today} onChange={(event) => {
            shownDay.current = event.target.value
            setDay(event.target.value)
            setLoadingDay(true)
            setError('')
            setSuccess('')
          }} />
      </div>

      {saved.exists && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">Journée déjà saisie : vous la modifiez.</p>}

      {products === null ? (
        <p className="text-slate-700">Chargement…</p>
      ) : shown.length === 0 ? (
        <p className="text-slate-700">Aucun produit actif. Ajoutez vos boissons dans l'écran Produits.</p>
      ) : (
        <ul className="space-y-3">
          {lines.map(({ product, subtotal, check, readOnly }) => (
            <li key={product.id} className="card-surface flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-[#2B211B]">{product.name}</p>
                <p className="text-sm text-slate-700">
                  {formatAr(product.sell_price)} la {product.unit}
                  {readOnly && ' · produit désactivé'}
                </p>
                {check && <p className="mt-1 text-sm font-semibold text-amber-800">Stock à vérifier</p>}
                {lineErrors[product.id] && <p className="mt-1 text-sm font-semibold text-red-800">{lineErrors[product.id]}</p>}
              </div>
              <div className="flex items-center gap-4">
                <QuantityStepper
                  label={`${product.name}, quantité vendue`}
                  value={values[product.id] ?? ''}
                  disabled={readOnly || dayLoading}
                  onChange={(value) => setValues((current) => ({ ...current, [product.id]: value }))}
                />
                <p className="w-24 text-right text-sm font-semibold text-[#2B211B]">{formatAr(subtotal)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="text-lg font-semibold text-[#2B211B]">Total de la journée : {formatAr(total)}</p>

      <Notice kind="error">{future ? 'Cette date est dans le futur.' : error}</Notice>
      <Notice kind="success">{success}</Notice>

      <ActionButton onAction={save} onError={handleError} pendingLabel="Enregistrement…" disabled={products === null || !day || future || dayLoading}>
        Enregistrer la journée
      </ActionButton>
    </section>
  )
}
