import { useCallback, useEffect, useMemo, useState } from 'react'
import { formatAr } from '../../lib/format.js'
import ActionButton from '../components/ActionButton.jsx'
import Notice from '../components/Notice.jsx'
import { getStockApi } from '../stock/api.js'
import { parseQuantity } from '../stock/quantity.js'

const EMPTY_FORM = { id: undefined, name: '', category: '', unit: 'bouteille', sellPrice: '', threshold: '6' }
const linkButton = 'touch-target rounded-xl px-3 text-sm font-semibold text-[#9A3412] underline underline-offset-2 hover:bg-[#FDF6EC]'

export function Component() {
  const api = useMemo(() => getStockApi(), [])
  const [products, setProducts] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const reload = useCallback(async () => {
    try {
      setProducts(await api.listProducts())
    } catch (e) {
      setError(e.message)
    }
  }, [api])

  useEffect(() => {
    let current = true
    api.listProducts()
      .then((list) => current && setProducts(list))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api])

  const handleError = (message) => {
    setError(message)
    if (!message) setSuccess('')
  }
  const field = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }))
  const editing = form.id !== undefined
  const categories = [...new Set((products ?? []).map((p) => p.category))]

  async function submit() {
    if (form.name.trim() === '') throw new Error('Saisissez le nom du produit.')
    const price = parseQuantity(form.sellPrice)
    if (price.error) throw new Error(`Prix de vente : ${price.error}`)
    const threshold = parseQuantity(form.threshold)
    if (threshold.error) throw new Error(`Seuil d'alerte : ${threshold.error}`)
    await api.saveProduct({
      id: form.id,
      name: form.name.trim(),
      category: form.category.trim() || 'Autres',
      unit: form.unit.trim() || 'unité',
      sellPrice: price.value,
      lowStockThreshold: threshold.value,
    })
    setForm(EMPTY_FORM)
    setSuccess('Produit enregistré.')
    await reload()
  }

  async function toggle(product) {
    await api.setProductActive(product.id, !product.active)
    await reload()
  }

  return (
    <section className="space-y-8">
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Produits</h1>

      <form className="card-surface space-y-4" onSubmit={(event) => event.preventDefault()}>
        <h2 className="font-display text-xl font-semibold text-[#2B211B]">{editing ? 'Modifier un produit' : 'Ajouter un produit'}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="field-label" htmlFor="produit-nom">Nom</label>
            <input id="produit-nom" className="input-field" value={form.name} onChange={field('name')} autoComplete="off" />
          </div>
          <div>
            <label className="field-label" htmlFor="produit-categorie">Catégorie</label>
            <input id="produit-categorie" className="input-field" list="categories-produits" value={form.category} onChange={field('category')} autoComplete="off" />
            <datalist id="categories-produits">
              {categories.map((c) => <option key={c} value={c} />)}
            </datalist>
          </div>
          <div>
            <label className="field-label" htmlFor="produit-unite">Unité</label>
            <input id="produit-unite" className="input-field" value={form.unit} onChange={field('unit')} autoComplete="off" />
          </div>
          <div>
            <label className="field-label" htmlFor="produit-prix">Prix de vente (Ar)</label>
            <input id="produit-prix" className="input-field" inputMode="numeric" value={form.sellPrice} onChange={field('sellPrice')} autoComplete="off" />
          </div>
          <div>
            <label className="field-label" htmlFor="produit-seuil">Seuil d'alerte</label>
            <input id="produit-seuil" className="input-field" inputMode="numeric" value={form.threshold} onChange={field('threshold')} autoComplete="off" />
          </div>
        </div>
        <Notice kind="error">{error}</Notice>
        <Notice kind="success">{success}</Notice>
        <div className="flex flex-wrap gap-3">
          <ActionButton type="submit" onAction={submit} onError={handleError} pendingLabel="Enregistrement…">
            {editing ? 'Enregistrer les modifications' : 'Ajouter le produit'}
          </ActionButton>
          {editing && (
            <button type="button" className={linkButton} onClick={() => { setForm(EMPTY_FORM); setError('') }}>
              Annuler
            </button>
          )}
        </div>
      </form>

      {products === null ? (
        <p className="text-slate-700">Chargement…</p>
      ) : products.length === 0 ? (
        <p className="text-slate-700">Aucun produit pour l'instant. Ajoutez votre première boisson ci-dessus.</p>
      ) : (
        <ul className="space-y-3">
          {products.map((product) => (
            <li key={product.id} className="card-surface flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-[#2B211B]">
                  {product.name}
                  {!product.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">Désactivé</span>}
                </p>
                <p className="text-sm text-slate-700">
                  {product.category} · {product.unit} · {formatAr(product.sell_price)} · seuil {product.low_stock_threshold}
                </p>
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  className={linkButton}
                  aria-label={`Modifier ${product.name}`}
                  onClick={() => {
                    setError('')
                    setSuccess('')
                    setForm({
                      id: product.id,
                      name: product.name,
                      category: product.category,
                      unit: product.unit,
                      sellPrice: String(product.sell_price),
                      threshold: String(product.low_stock_threshold),
                    })
                  }}
                >
                  Modifier
                </button>
                <ActionButton
                  className={linkButton}
                  ariaLabel={`${product.active ? 'Désactiver' : 'Réactiver'} ${product.name}`}
                  onAction={() => toggle(product)}
                  onError={handleError}
                >
                  {product.active ? 'Désactiver' : 'Réactiver'}
                </ActionButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
