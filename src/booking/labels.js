export const STATUS_LABELS = {
  awaiting_transfer: 'En attente de votre transfert',
  transfer_declared: 'Transfert déclaré, en cours de vérification',
  confirmed: 'Confirmée',
  expired: 'Expirée (délai dépassé)',
  refused: 'Refusée',
  cancelled: 'Annulée',
}

export const FORMULA_LABELS = {
  privatisation: 'Privatisation et piscine',
  reception: 'Salle de réception',
  chambre: 'Chambre',
}

export const SLOT_LABELS = { jour: 'journée (8h30-18h)', nuit: 'nuitée (18h-9h)' }

/** « 1 h 59 min 03 s » ; « Délai écoulé » quand il ne reste plus rien. */
export function formatCountdown(ms) {
  if (ms <= 0) return 'Délai écoulé'
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return `${h > 0 ? `${h} h ` : ''}${String(m).padStart(h > 0 ? 2 : 1, '0')} min ${String(s).padStart(2, '0')} s`
}
