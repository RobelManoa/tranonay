import { MIN_PASSWORD_LENGTH } from '../admin/password.js'

/** Chaque validation renvoie un message français, ou null si la valeur est valide. */
export function validateEmail(value) {
  const email = String(value ?? '').trim()
  if (!email) return 'Saisissez votre adresse e-mail.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Cette adresse e-mail n'est pas valide."
  return null
}

export function validateSignupPassword(value) {
  const password = String(value ?? '')
  if (!password) return 'Saisissez un mot de passe.'
  if (password.length < MIN_PASSWORD_LENGTH) return `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`
  return null
}

export function validateCode(value) {
  return /^\d{6}$/.test(String(value ?? '')) ? null : 'Le code comporte 6 chiffres.'
}
