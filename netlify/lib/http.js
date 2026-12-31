// Adaptation Requête/Réponse (fonctions Netlify v2) vers les cœurs de netlify/lib/handlers.js.
import { createClient } from '@supabase/supabase-js'

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** Client Supabase avec la clé service_role : lue dans l'environnement du serveur, jamais exposée au navigateur. */
export function serviceClient(env = process.env) {
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Configuration serveur manquante (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

export async function respond(request, handler) {
  if (request.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' })
  let body = null
  try {
    body = await request.json()
  } catch {
    return json(400, { error: 'Demande invalide.' })
  }
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  try {
    const result = await handler({ token, body }, { supabase: serviceClient() })
    return json(result.status, result.body)
  } catch {
    return json(500, { error: 'Une erreur est survenue. Réessayez dans un instant.' })
  }
}
