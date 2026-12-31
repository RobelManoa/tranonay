// Jours au fuseau d'Antananarivo (UTC+3, sans heure d'été), au format AAAA-MM-JJ.
const OFFSET_MS = 3 * 60 * 60 * 1000

export function todayInAntananarivo(now = new Date()) {
  return new Date(now.getTime() + OFFSET_MS).toISOString().slice(0, 10)
}

export function addDays(iso, n) {
  const date = new Date(`${iso}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}

export function isFutureDay(iso, now = new Date()) {
  return iso > todayInAntananarivo(now)
}
