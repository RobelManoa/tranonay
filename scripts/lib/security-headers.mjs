// En-têtes de sécurité du site : seule source, écrite dans dist/_headers au build (lu par Netlify) et appliquée
// à l'identique par `vite preview`, pour que les parcours de bout en bout vérifient la même politique.
import { createHash } from 'node:crypto'

const EXECUTABLE_TYPES = new Set(['', 'module', 'text/javascript'])

/** Empreintes CSP des scripts en ligne exécutables d'une page (le JSON-LD n'en est pas un). */
export function inlineScriptHashes(html) {
  const hashes = new Set()
  for (const [, attributes, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\ssrc=/.test(attributes)) continue
    const type = /\stype="([^"]*)"/.exec(attributes)?.[1] ?? ''
    if (!EXECUTABLE_TYPES.has(type)) continue
    hashes.add(`'sha256-${createHash('sha256').update(code).digest('base64')}'`)
  }
  return [...hashes]
}

function supabaseOrigin(url) {
  try {
    return new URL(url).origin
  } catch {
    return 'https://*.supabase.co'
  }
}

/** Contenu du fichier `_headers` (format Netlify). */
export function buildHeadersFile({ hashes, supabaseUrl }) {
  const csp = [
    "default-src 'self'",
    ['script-src', "'self'", ...hashes].join(' '),
    // Les animations posent des styles en ligne.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${supabaseOrigin(supabaseUrl)}`,
    'frame-src https://www.google.com',
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; ')
  return `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000
  Cross-Origin-Opener-Policy: same-origin
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`
}

export function parseHeadersFile(text) {
  const blocks = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    if (!/^\s/.test(line)) {
      blocks.push({ path: line.trim(), headers: {} })
      continue
    }
    const separator = line.indexOf(':')
    blocks.at(-1).headers[line.slice(0, separator).trim()] = line.slice(separator + 1).trim()
  }
  return blocks
}

/** En-têtes d'un chemin : cumul des blocs dont le motif (`/x/*`) correspond. */
export function headersFor(blocks, path) {
  return Object.assign({}, ...blocks.filter((block) => path.startsWith(block.path.replace(/\*$/, ''))).map((block) => block.headers))
}
