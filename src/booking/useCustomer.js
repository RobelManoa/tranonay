import { useEffect, useState } from 'react'
import { getSupabase } from '../lib/supabase.js'

/** État de connexion du client : 'loading' | 'anonymous' | 'ready' | 'error'. */
export function useCustomer() {
  const [state, setState] = useState({ status: 'loading', error: '' })

  useEffect(() => {
    let current = true
    let subscription = null
    try {
      const supabase = getSupabase()
      supabase.auth
        .getSession()
        .then(({ data }) => current && setState({ status: data?.session ? 'ready' : 'anonymous', error: '' }))
        .catch(() => current && setState({ status: 'error', error: 'Connexion impossible. Vérifiez votre connexion internet puis réessayez.' }))
      subscription = supabase.auth.onAuthStateChange((_event, session) => {
        if (current) setState({ status: session ? 'ready' : 'anonymous', error: '' })
      }).data.subscription
    } catch (error) {
      queueMicrotask(() => current && setState({ status: 'error', error: error.message }))
    }
    return () => {
      current = false
      subscription?.unsubscribe()
    }
  }, [])

  return state
}

/** Heure courante, rafraîchie chaque seconde (compte à rebours). */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}
