// Aides du test de bout en bout : accès à la pile Supabase LOCALE uniquement, jamais à une base en ligne.
// Les clés sont lues dans `supabase status` à chaque fois et ne sont ni écrites dans un fichier ni affichées.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { loadEnvLocal } from '../scripts/lib/env-local.mjs'

export const ROOT = fileURLToPath(new URL('../', import.meta.url))
export const DIST = fileURLToPath(new URL('../dist/', import.meta.url))
export const BASE_URL = 'http://localhost:4173'

const isLocalHost = (value) => {
  try {
    return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(new URL(value).hostname)
  } catch {
    return false
  }
}

/**
 * Refuse de continuer si une adresse Supabase de l'environnement, de `.env.local` ou de la pile pointe ailleurs que sur cette machine.
 * @param {string} apiUrl adresse de la pile locale
 */
export function assertLocalOnly(apiUrl) {
  const env = { ...process.env }
  loadEnvLocal(env, `${ROOT}.env.local`)
  const candidates = { 'la pile locale': apiUrl, SUPABASE_URL: env.SUPABASE_URL, VITE_SUPABASE_URL: env.VITE_SUPABASE_URL }
  for (const [name, value] of Object.entries(candidates)) {
    if (value && !isLocalHost(value)) {
      throw new Error(`Test de bout en bout refusé : ${name} ne désigne pas la machine locale. Il efface et réinitialise la base : à ne lancer que sur la pile locale.`)
    }
  }
}

/** @returns {{ apiUrl: string, anonKey: string, serviceKey: string }} lus dans `supabase status` (pile locale démarrée). */
export function localStack() {
  let output
  try {
    output = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    throw new Error('Pile Supabase locale introuvable : lancez `npm run db:start` (Docker requis) puis relancez `npm run e2e`.')
  }
  const values = Object.fromEntries(
    [...output.matchAll(/^([A-Z_]+)="?([^"\n]*)"?$/gm)].map((match) => [match[1], match[2]]),
  )
  const { API_URL: apiUrl, ANON_KEY: anonKey, SERVICE_ROLE_KEY: serviceKey } = values
  if (!apiUrl || !anonKey || !serviceKey) throw new Error('`supabase status` ne renvoie pas API_URL, ANON_KEY et SERVICE_ROLE_KEY : la pile locale est-elle démarrée ?')
  assertLocalOnly(apiUrl)
  return { apiUrl, anonKey, serviceKey }
}

/** Variables publiques seulement : le build ne reçoit jamais la clé service_role. */
export function publicBuildEnv({ apiUrl, anonKey }) {
  const env = { ...process.env, VITE_SUPABASE_URL: apiUrl, VITE_SUPABASE_ANON_KEY: anonKey }
  delete env.SUPABASE_SERVICE_ROLE_KEY
  delete env.BUILD_HOOK_URL
  return env
}

/** Lance une commande (sortie conservée) ; en cas d'échec, l'erreur contient la fin de la sortie, sans l'environnement. */
export function run(command, args, { env = process.env, input } = {}) {
  try {
    return execFileSync(command, args, { cwd: ROOT, env, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 })
  } catch (error) {
    const tail = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim().split('\n').slice(-25).join('\n')
    throw new Error(`Échec de « ${command} ${args.join(' ')} » :\n${tail}`)
  }
}

/** Compte de test créé pour la durée du test (mot de passe aléatoire, transmis aux tests par l'environnement du processus). */
export function testAccounts() {
  const read = (name) => {
    const value = process.env[name]
    if (!value) throw new Error(`${name} absente : le test doit être lancé avec \`npm run e2e\` (globalSetup crée les comptes).`)
    return value
  }
  return {
    admin: { email: read('E2E_ADMIN_EMAIL'), password: read('E2E_ADMIN_PASSWORD'), id: read('E2E_ADMIN_ID') },
    client: { email: read('E2E_CLIENT_EMAIL'), password: read('E2E_CLIENT_PASSWORD'), id: read('E2E_CLIENT_ID') },
    apiUrl: read('E2E_API_URL'),
    anonKey: read('E2E_ANON_KEY'),
  }
}

/** Connexion « comme le navigateur » (clé anonyme + mot de passe) hors du navigateur. @returns {Promise<{ client: object, token: string }>} */
export async function signIn({ apiUrl, anonKey }, { email, password }) {
  assertLocalOnly(apiUrl)
  const client = createClient(apiUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error || !data.session) throw new Error(`Connexion de test impossible (${error?.code ?? 'sans session'}).`)
  return { client, token: data.session.access_token }
}

/** Appel à l'API d'administration de GoTrue (clé service_role locale). */
export async function adminApi({ apiUrl, serviceKey }, path, init = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json', ...init.headers },
  })
  if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} : HTTP ${response.status}`)
  return response.status === 204 ? null : response.json().catch(() => null)
}

/**
 * Code à 6 chiffres du message le plus récent reçu par `email` sur le serveur d'e-mails LOCAL (Mailpit, port 54324).
 * Attend jusqu'à 15 s. Ne s'exécute que si la pile Supabase est locale.
 * @returns {Promise<string>}
 */
export async function latestEmailCode(email) {
  const { apiUrl } = localStack()
  assertLocalOnly(apiUrl)
  const mailApi = `http://${new URL(apiUrl).hostname}:54324/api/v1`
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    const search = await fetch(`${mailApi}/search?query=${encodeURIComponent(`to:${email}`)}`).then((r) => r.json()).catch(() => null)
    const id = search?.messages?.[0]?.ID
    if (id) {
      const message = await fetch(`${mailApi}/message/${id}`).then((r) => r.json()).catch(() => null)
      const code = /\b(\d{6})\b/.exec(message?.Text ?? '')?.[1]
      if (code) return code
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`Aucun e-mail avec un code reçu pour ${email} (serveur d'e-mails local).`)
}

/** Connexion de l'administrateur de test par l'interface, jusqu'à l'affichage de la navigation. */
export async function loginAsAdmin(page) {
  const { admin } = testAccounts()
  await page.goto('/admin/connexion')
  await page.getByLabel('Adresse e-mail').fill(admin.email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(admin.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Accueil' }).waitFor()
}

/** Jour d'Antananarivo (UTC+3) décalé de `offset` jours, au format AAAA-MM-JJ. */
export function dayInAntananarivo(offset = 0) {
  const date = new Date(Date.now() + 3 * 3600 * 1000)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

/** Appel d'une fonction SQL (rpc) avec le jeton d'un compte ; renvoie le statut et le corps. */
export async function rpc({ apiUrl, anonKey }, token, name, args) {
  const response = await fetch(`${apiUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  return { status: response.status, body: await response.json().catch(() => null) }
}

/** Lecture d'une table avec le jeton d'un compte ; renvoie le statut et le corps. */
export async function select({ apiUrl, anonKey }, token, table) {
  const response = await fetch(`${apiUrl}/rest/v1/${table}?select=*`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
  })
  return { status: response.status, body: await response.json().catch(() => null) }
}

/** Messages de la console signalant un blocage par la politique de sécurité du contenu, ou une erreur d'hydratation React. */
export function collectCspViolations(page) {
  const violations = []
  page.on('console', (message) => {
    if (/Content Security Policy|Hydration failed|HydrateFallback|Minified React error/i.test(message.text())) violations.push(message.text())
  })
  return violations
}
