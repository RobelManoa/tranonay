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

const MAX_BODY_BYTES = 16 * 1024

/** `deps` n'est fourni que par les tests : les fonctions Netlify appellent `respond(request, handler)`. */
export async function respond(request, handler, { supabase, logger = console } = {}) {
  if (request.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' })
  let body = null
  try {
    const text = await request.text()
    if (Buffer.byteLength(text) > MAX_BODY_BYTES) return json(413, { error: 'Demande trop volumineuse.' })
    body = JSON.parse(text)
  } catch {
    return json(400, { error: 'Demande invalide.' })
  }
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  try {
    const result = await handler({ token, body }, { supabase: supabase ?? serviceClient(), logger })
    return json(result.status, result.body)
  } catch (error) {
    // Journal serveur : jamais le message ni la demande (ils peuvent contenir un jeton ou des coordonnées).
    const name = new URL(request.url).pathname.split('/').pop()
    logger.error(`[${name}] erreur 500`, { name: error?.name, code: error?.code })
    return json(500, { error: 'Une erreur est survenue. Réessayez dans un instant.' })
  }
}
