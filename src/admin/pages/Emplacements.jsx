import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import ActionButton from '../components/ActionButton.jsx'
import Notice from '../components/Notice.jsx'
import { getEquipmentApi } from '../equipment/api.js'

const linkButton = 'touch-target rounded-xl px-3 text-sm font-semibold text-[#9A3412] underline underline-offset-2 hover:bg-[#FDF6EC]'

export function Component() {
  const api = useMemo(() => getEquipmentApi(), [])
  const [data, setData] = useState(null)
  const [newName, setNewName] = useState('')
  const [editing, setEditing] = useState(null) // { id, name }
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    const [locations, stockRows] = await Promise.all([api.listLocations(), api.loadEquipmentStock()])
    setData({ locations, stockRows })
  }, [api])

  useEffect(() => {
    let current = true
    Promise.all([api.listLocations(), api.loadEquipmentStock()])
      .then(([locations, stockRows]) => current && setData({ locations, stockRows }))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api])

  if (!data) {
    return (
      <section className="space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Emplacements</h1>
        {error ? <Notice kind="error">{error}</Notice> : <p className="text-slate-700">Chargement…</p>}
      </section>
    )
  }

  const presentAt = (locationId) => data.stockRows.filter((r) => r.location_id === locationId).reduce((sum, r) => sum + r.quantity, 0)

  async function add() {
    if (newName.trim() === '') throw new Error("Saisissez le nom de l'emplacement.")
    await api.saveLocation({ name: newName.trim() })
    setNewName('')
    await reload()
  }

  async function rename() {
    if (editing.name.trim() === '') throw new Error("Saisissez le nom de l'emplacement.")
    await api.saveLocation({ id: editing.id, name: editing.name.trim() })
    setEditing(null)
    await reload()
  }

  async function toggle(location) {
    if (location.active && presentAt(location.id) > 0) {
      throw new Error('Cet emplacement contient encore du matériel. Déplacez-le d’abord.')
    }
    await api.setLocationActive(location.id, !location.active)
    await reload()
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Emplacements</h1>
        <Link to="/admin/materiel" className="touch-target flex items-center px-3 text-sm font-semibold text-[#9A3412] underline underline-offset-2">
          Retour au matériel
        </Link>
      </div>

      <Notice kind="error">{error}</Notice>

      <ul aria-label="Emplacements" className="space-y-3">
        {data.locations.map((location) => (
          <li key={location.id} className="card-surface flex flex-wrap items-center justify-between gap-3">
            {editing?.id === location.id ? (
              <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => event.preventDefault()}>
                <div>
                  <label className="field-label" htmlFor="emplacement-nom">Nouveau nom</label>
                  <input id="emplacement-nom" className="input-field" value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} autoComplete="off" />
                </div>
                <ActionButton type="submit" onAction={rename} onError={setError}>Enregistrer le nom</ActionButton>
                <button type="button" className={linkButton} onClick={() => setEditing(null)}>Annuler</button>
              </form>
            ) : (
              <>
                <div>
                  <p className="font-semibold text-[#2B211B]">
                    {location.name}
                    {!location.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">Désactivé</span>}
                  </p>
                  <p className="text-sm text-slate-700">{presentAt(location.id)} exemplaires de matériel</p>
                </div>
                <div className="flex gap-1">
                  <button type="button" className={linkButton} aria-label={`Renommer ${location.name}`} onClick={() => { setError(''); setEditing({ id: location.id, name: location.name }) }}>
                    Renommer
                  </button>
                  <ActionButton className={linkButton} ariaLabel={`${location.active ? 'Désactiver' : 'Réactiver'} ${location.name}`} onAction={() => toggle(location)} onError={setError}>
                    {location.active ? 'Désactiver' : 'Réactiver'}
                  </ActionButton>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>

      <form className="card-surface flex flex-wrap items-end gap-3" onSubmit={(event) => event.preventDefault()}>
        <div className="min-w-[14rem] flex-1">
          <label className="field-label" htmlFor="emplacement-nouveau">Nom du nouvel emplacement</label>
          <input id="emplacement-nouveau" className="input-field" value={newName} onChange={(event) => setNewName(event.target.value)} autoComplete="off" />
        </div>
        <ActionButton type="submit" onAction={add} onError={setError} pendingLabel="Ajout…">
          Ajouter l'emplacement
        </ActionButton>
      </form>
    </section>
  )
}
