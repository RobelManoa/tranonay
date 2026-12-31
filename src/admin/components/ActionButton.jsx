import { useRef, useState } from 'react'

/**
 * Bouton d'action asynchrone : ignore un second clic tant que l'action est en cours.
 * `onError` reçoit le message d'une erreur, ou une chaîne vide au début de chaque nouvelle tentative.
 */
export default function ActionButton({ onAction, onError, pendingLabel, children, disabled = false, className = 'btn-primary', type = 'button', ariaLabel }) {
  const [pending, setPending] = useState(false)
  const busy = useRef(false)

  async function handleClick(event) {
    if (busy.current) return
    busy.current = true
    setPending(true)
    onError?.('')
    try {
      await onAction(event)
    } catch (error) {
      onError?.(error instanceof Error ? error.message : String(error))
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  return (
    <button type={type} aria-label={ariaLabel} className={`${className} touch-target disabled:opacity-60`} disabled={disabled || pending} onClick={handleClick}>
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  )
}
