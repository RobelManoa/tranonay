import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildHeadersFile, headersFor, inlineScriptHashes, parseHeadersFile } from './security-headers.mjs'

const sha = (code) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`
const blockOf = (text, path) => parseHeadersFile(text).find((block) => block.path === path).headers
const cspOf = (options) =>
  Object.fromEntries(
    blockOf(buildHeadersFile(options), '/*')['Content-Security-Policy'].split('; ').map((part) => {
      const [name, ...values] = part.split(' ')
      return [name, values.join(' ')]
    }),
  )

describe('inlineScriptHashes', () => {
  it('ignore le JSON-LD et les scripts externes', () => {
    const html = '<script type="application/ld+json">{}</script><script type="module" src="/a.js"></script><script>window.a = 1</script>'
    expect(inlineScriptHashes(html)).toEqual([sha('window.a = 1')])
  })

  it('ne répète pas une empreinte', () => {
    expect(inlineScriptHashes('<script>x()</script><script data-a="1">x()</script>')).toEqual([sha('x()')])
  })
})

describe('buildHeadersFile', () => {
  it('écrit une politique de contenu stricte', () => {
    const csp = cspOf({ hashes: ["'sha256-abc'"] })
    expect(csp).toMatchObject({
      'default-src': "'self'",
      'script-src': "'self' 'sha256-abc'",
      'style-src': "'self' 'unsafe-inline'",
      'img-src': "'self' data: blob:",
      'font-src': "'self'",
      'frame-src': 'https://www.google.com',
      'object-src': "'none'",
      'base-uri': "'self'",
      'form-action': "'self'",
      'frame-ancestors': "'self'",
    })
  })

  it('autorise l’origine seule du projet Supabase', () => {
    expect(cspOf({ hashes: [], supabaseUrl: 'https://abc.supabase.co/rest/v1/' })['connect-src']).toBe("'self' https://abc.supabase.co")
  })

  it('sans adresse exploitable, autorise les projets Supabase', () => {
    for (const supabaseUrl of [undefined, '', 'pas une adresse']) {
      expect(cspOf({ hashes: [], supabaseUrl })['connect-src']).toBe("'self' https://*.supabase.co")
    }
  })

  it('porte les en-têtes de sécurité et le cache des fichiers', () => {
    const text = buildHeadersFile({ hashes: [] })
    expect(blockOf(text, '/*')).toMatchObject({
      'Strict-Transport-Security': 'max-age=31536000',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    })
    expect(blockOf(text, '/assets/*')).toEqual({ 'Cache-Control': 'public, max-age=31536000, immutable' })
  })

  it('headersFor cumule les blocs qui correspondent au chemin', () => {
    const blocks = parseHeadersFile(buildHeadersFile({ hashes: [] }))
    expect(headersFor(blocks, '/assets/a.js')['Cache-Control']).toContain('immutable')
    expect(headersFor(blocks, '/assets/a.js')['X-Content-Type-Options']).toBe('nosniff')
    expect(headersFor(blocks, '/contact')['Cache-Control']).toBeUndefined()
  })
})
