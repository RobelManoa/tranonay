const isInteger = (text) => /^[0-9]{1,9}$/.test(text.trim())

/** Champ de quantité avec « − » et « + » ; la validation reste celle de parseQuantity (une saisie invalide est conservée). */
export default function QuantityStepper({ value, onChange, label, disabled = false }) {
  const current = isInteger(value) ? Number(value) : 0
  const button =
    'touch-target flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-lg font-semibold text-[#2B211B] hover:border-[#C2410C]/60 disabled:opacity-50'
  return (
    <div className="flex items-center gap-2">
      <button type="button" className={button} disabled={disabled} aria-label={`Moins un ${label}`} onClick={() => onChange(String(Math.max(0, current - 1)))}>
        −
      </button>
      <input
        className="input-field w-20 text-center"
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <button type="button" className={button} disabled={disabled} aria-label={`Plus un ${label}`} onClick={() => onChange(String(current + 1))}>
        +
      </button>
    </div>
  )
}
