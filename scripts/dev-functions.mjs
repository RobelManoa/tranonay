// Sert les fonctions Netlify (netlify/functions) pendant `npm run dev` et `npm run preview`, pour tester les réservations en local.
// Garde-fou : la clé service_role utilisée ici vient UNIQUEMENT de `supabase status` (pile locale) ; les fichiers .env ne sont jamais lus.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const FUNCTIONS = new Set(['create-booking', 'reschedule-booking'])
const root = resolve(import.meta.dirname, '..')
let localEnv = null

function readLocalStack() {
  if (localEnv) return localEnv
  let output
  try {
    output = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    throw new Error('Pile Supabase locale introuvable : lancez `npm run db:start` (Docker requis).')
  }
  const values = Object.fromEntries([...output.matchAll(/^([A-Z_]+)="?([^"\n]*)"?$/gm)].map((m) => [m[1], m[2]]))
  const host = new URL(values.API_URL ?? 'http://invalide').hostname
  if (!['127.0.0.1', 'localhost'].includes(host) || !values.SERVICE_ROLE_KEY) throw new Error('La pile Supabase locale n\'est pas disponible.')
  localEnv = { SUPABASE_URL: values.API_URL, SUPABASE_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY }
  return localEnv
}

async function loadFunction(name) {
  const outdir = resolve(root, 'node_modules/.cache/dev-functions')
  mkdirSync(outdir, { recursive: true })
  const outfile = resolve(outdir, `${name}-${Date.now()}.mjs`)
  await build({ entryPoints: [resolve(root, `netlify/functions/${name}.mjs`)], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'silent', external: ['@supabase/supabase-js'] })
  return (await import(pathToFileURL(outfile).href)).default
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks)
}

const middleware = async (req, res, next) => {
  const match = /^\/\.netlify\/functions\/([a-z-]+)$/.exec((req.url ?? '').split('?')[0])
  if (!match || !FUNCTIONS.has(match[1])) return next()
  try {
    Object.assign(process.env, readLocalStack())
    const handler = await loadFunction(match[1])
    const hasBody = !['GET', 'HEAD'].includes(req.method)
    const response = await handler(new Request(`http://localhost${req.url}`, { method: req.method, headers: req.headers, body: hasBody ? await readBody(req) : undefined }))
    res.statusCode = response.status
    res.setHeader('Content-Type', response.headers.get('content-type') ?? 'application/json')
    res.end(await response.text())
  } catch (error) {
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: error.message }))
  }
}

export function devFunctions() {
  return {
    name: 'dev-functions',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}
