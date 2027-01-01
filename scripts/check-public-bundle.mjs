// Vérifie que le client d'authentification (supabase-js) n'est pas dans les fichiers JavaScript chargés par la page d'accueil :
// il ne doit venir qu'avec les routes /connexion et /admin, chargées à la demande.
// Usage : node scripts/check-public-bundle.mjs [dossier=dist]
import { existsSync, readFileSync } from 'node:fs'
import { join, posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const FORBIDDEN = ['GoTrueClient', 'supabase.auth']
// Poids mesuré le 1er janvier 2027 + 10 % (voir docs/performance.md).
const MAX_BYTES = 344060

/** Valeurs d'un attribut (`src`, `href`) des balises <script type="module"> et <link rel="modulepreload">. */
function entryFiles(html) {
  const files = []
  for (const tag of html.match(/<(?:script|link)\b[^>]*>/g) ?? []) {
    const isModuleScript = /^<script\b/.test(tag) && /\btype="module"/.test(tag)
    const isPreload = /^<link\b/.test(tag) && /\brel="modulepreload"/.test(tag)
    if (!isModuleScript && !isPreload) continue
    const url = (/\b(?:src|href)="([^"]+)"/.exec(tag) ?? [])[1]
    if (url) files.push(url.replace(/^\//, ''))
  }
  return files
}

/** Imports statiques relatifs (`from"./x.js"`, `import"./x.js"`) ; les `import()` dynamiques ne sont pas suivis. */
function staticImports(source, file) {
  const found = []
  for (const match of source.matchAll(/(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+\.js)["']/g)) {
    found.push(posix.normalize(posix.join(posix.dirname(file), match[1])))
  }
  return found
}

/**
 * @param {string} dir dossier construit (contient index.html)
 * @param {{ maxBytes?: number }} [budget] poids maximal (non compressé) de ce JavaScript
 * @returns {{ ok: true, checked: number, bytes?: number } | { ok: false, offending: string[], bytes?: number, maxBytes?: number }}
 */
export function checkPublicBundle(dir, { maxBytes } = {}) {
  const queue = entryFiles(readFileSync(join(dir, 'index.html'), 'utf8'))
  const seen = new Set()
  const offending = []
  let bytes = 0
  while (queue.length > 0) {
    const file = queue.shift()
    if (seen.has(file) || !existsSync(join(dir, file))) continue
    seen.add(file)
    const source = readFileSync(join(dir, file), 'utf8')
    bytes += Buffer.byteLength(source)
    if (FORBIDDEN.some((text) => source.includes(text))) offending.push(file)
    queue.push(...staticImports(source, file))
  }
  if (maxBytes !== undefined && bytes > maxBytes) return { ok: false, offending, bytes, maxBytes }
  if (offending.length > 0) return { ok: false, offending }
  return maxBytes === undefined ? { ok: true, checked: seen.size } : { ok: true, checked: seen.size, bytes }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = resolve(process.argv[2] ?? 'dist')
  const result = checkPublicBundle(dir, { maxBytes: MAX_BYTES })
  if (!result.ok && result.bytes > result.maxBytes) {
    console.error(`JavaScript de l'accueil trop lourd : ${result.bytes} octets (budget : ${result.maxBytes}).`)
    process.exit(1)
  }
  if (!result.ok) {
    console.error(`supabase-js se trouve dans des fichiers chargés par la page d'accueil :\n  ${result.offending.join('\n  ')}`)
    process.exit(1)
  }
  console.log(`Bundle public sain : ${result.checked} fichiers vérifiés, aucun ne contient supabase-js.`)
}
