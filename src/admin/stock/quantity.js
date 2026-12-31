// Lit une quantité saisie à la main : entier positif ou nul, sans décimale ni signe.
export function parseQuantity(raw, { min = 0 } = {}) {
  const text = String(raw ?? '').trim()
  if (text === '') return { error: 'Saisissez une quantité.' }
  if (!/^[0-9]{1,9}$/.test(text)) return { error: 'Saisissez un nombre entier.' }
  const value = Number(text)
  if (value < min) return { error: `La quantité doit être au moins ${min}.` }
  return { value }
}

/** Unité au pluriel quand la quantité dépasse un (« bouteille » → « bouteilles »). */
export function pluralize(unit, count) {
  return count > 1 && !/[sx]$/i.test(unit) ? `${unit}s` : unit
}

/** Comme parseQuantity, mais une saisie vide compte pour 0 (champ facultatif). */
export function parseOptionalQuantity(raw) {
  return String(raw ?? '').trim() === '' ? { value: 0 } : parseQuantity(raw)
}
