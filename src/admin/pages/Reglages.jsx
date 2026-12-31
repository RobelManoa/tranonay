import { useEffect, useMemo, useState } from 'react'
import { getBookingsAdminApi } from '../bookings/api.js'
import ActionButton from '../components/ActionButton.jsx'
import Notice from '../components/Notice.jsx'

const FIELDS = [
  ['mobileMoneyNumber', 'Numéro MVola', 'inputMode'],
  ['mobileMoneyHolder', 'Nom du titulaire du compte MVola'],
  ['receiptCompanyName', 'Reçu : nom de l\'entreprise'],
  ['receiptNif', 'Reçu : NIF'],
  ['receiptStat', 'Reçu : STAT'],
  ['receiptAddress', 'Reçu : adresse'],
  ['notificationEmail', 'E-mail d\'alerte (facultatif)'],
]

const fromRow = (row) => ({
  depositPercent: String(row.deposit_percent),
  holdMinutes: String(row.hold_minutes),
  mobileMoneyNumber: row.mobile_money_number ?? '',
  mobileMoneyHolder: row.mobile_money_holder ?? '',
  cancellationPolicy: row.cancellation_policy ?? '',
  receiptCompanyName: row.receipt_company_name ?? '',
  receiptNif: row.receipt_nif ?? '',
  receiptStat: row.receipt_stat ?? '',
  receiptAddress: row.receipt_address ?? '',
  notificationEmail: row.notification_email ?? '',
})

export function Component() {
  const api = useMemo(() => getBookingsAdminApi(), [])
  const [values, setValues] = useState(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  useEffect(() => {
    let current = true
    api
      .getSettings()
      .then((row) => current && setValues(fromRow(row)))
      .catch((e) => current && setError(e.message))
    return () => {
      current = false
    }
  }, [api])

  if (!values) {
    return (
      <section className="space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Réglages de réservation</h1>
        {error ? <Notice kind="error">{error}</Notice> : <p className="text-slate-700">Chargement…</p>}
      </section>
    )
  }
  const set = (key) => (event) => setValues((prev) => ({ ...prev, [key]: event.target.value }))
  const closed = !values.mobileMoneyNumber.trim() || !values.mobileMoneyHolder.trim()

  async function save() {
    const deposit = Number(values.depositPercent)
    const hold = Number(values.holdMinutes)
    if (!Number.isInteger(deposit) || deposit < 1 || deposit > 100) throw new Error('Le pourcentage d\'acompte doit être entre 1 et 100.')
    if (!Number.isInteger(hold) || hold < 5 || hold > 1440) throw new Error('La durée de retenue doit être entre 5 et 1 440 minutes.')
    const digits = values.mobileMoneyNumber.replace(/\D/g, '')
    if (digits !== '' && !/^\d{9,15}$/.test(digits)) throw new Error('Le numéro MVola doit contenir de 9 à 15 chiffres.')
    if (!values.cancellationPolicy.trim()) throw new Error('La politique d\'annulation ne peut pas être vide.')
    setDone('')
    await api.saveSettings(values)
    setDone('Réglages enregistrés.')
  }

  return (
    <section className="space-y-6">
      <h1 className="font-display text-3xl font-semibold text-[#2B211B]">Réglages de réservation</h1>
      {closed && <Notice kind="error">Les réservations restent fermées tant que le numéro MVola et le nom du titulaire ne sont pas renseignés.</Notice>}
      <form className="card-surface space-y-4" onSubmit={(e) => e.preventDefault()} aria-label="Réglages">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="field-label" htmlFor="acompte">Acompte (%)</label>
            <input id="acompte" className="input-field" inputMode="numeric" value={values.depositPercent} onChange={set('depositPercent')} />
          </div>
          <div>
            <label className="field-label" htmlFor="retenue">Retenue des dates (minutes)</label>
            <input id="retenue" className="input-field" inputMode="numeric" value={values.holdMinutes} onChange={set('holdMinutes')} />
          </div>
          {FIELDS.map(([key, label, mode]) => (
            <div key={key}>
              <label className="field-label" htmlFor={`reglage-${key}`}>{label}</label>
              <input id={`reglage-${key}`} className="input-field" inputMode={mode ? 'tel' : undefined} value={values[key]} onChange={set(key)} />
            </div>
          ))}
        </div>
        <div>
          <label className="field-label" htmlFor="politique">Politique d'annulation (affichée au client)</label>
          <textarea id="politique" className="input-field" rows={8} value={values.cancellationPolicy} onChange={set('cancellationPolicy')} />
        </div>
        <Notice kind="error">{error}</Notice>
        <Notice kind="success">{done}</Notice>
        <ActionButton pendingLabel="Enregistrement…" onError={setError} onAction={save}>Enregistrer les réglages</ActionButton>
      </form>
    </section>
  )
}
