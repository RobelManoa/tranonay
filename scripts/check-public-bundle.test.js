import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkPublicBundle } from './check-public-bundle.mjs'

const dirs = []
function site(files) {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-'))
  dirs.push(dir)
  mkdirSync(join(dir, 'assets'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content)
  return dir
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const INDEX = '<html><head><script type="module" crossorigin src="/assets/a.js"></script></head></html>'

describe('checkPublicBundle', () => {
  it('signale un fichier importé statiquement qui contient GoTrueClient', () => {
    const dir = site({
      'index.html': INDEX,
      'assets/a.js': 'import{x}from"./b.js";console.log(x)',
      'assets/b.js': 'export const x=class GoTrueClient{}',
    })
    expect(checkPublicBundle(dir)).toEqual({ ok: false, offending: ['assets/b.js'] })
  })

  it('réussit quand aucun fichier public ne contient la chaîne, et compte les fichiers vérifiés', () => {
    const dir = site({
      'index.html': INDEX,
      'assets/a.js': 'import{x}from"./b.js";console.log(x)',
      'assets/b.js': 'export const x=1',
    })
    expect(checkPublicBundle(dir)).toEqual({ ok: true, checked: 2 })
  })

  it("ne suit pas les import() dynamiques", () => {
    const dir = site({
      'index.html': INDEX,
      'assets/a.js': 'import("./c.js").then(console.log)',
      'assets/c.js': 'export const x=class GoTrueClient{}',
    })
    expect(checkPublicBundle(dir)).toEqual({ ok: true, checked: 1 })
  })

  it('suit les liens modulepreload et détecte supabase.auth', () => {
    const dir = site({
      'index.html': `${INDEX.replace('</head>', '<link rel="modulepreload" crossorigin href="/assets/p.js"></head>')}`,
      'assets/a.js': 'console.log(1)',
      'assets/p.js': 'const s=client.supabase.auth',
    })
    expect(checkPublicBundle(dir)).toEqual({ ok: false, offending: ['assets/p.js'] })
  })

  it('échoue quand le JavaScript de l’accueil dépasse le budget', () => {
    const dir = site({ 'index.html': INDEX, 'assets/a.js': 'import{x}from"./b.js";', 'assets/b.js': 'x'.repeat(200) })
    expect(checkPublicBundle(dir, { maxBytes: 100 })).toEqual({ ok: false, offending: [], bytes: 222, maxBytes: 100 })
  })

  it('donne le poids quand le budget est respecté', () => {
    const dir = site({ 'index.html': INDEX, 'assets/a.js': 'é' })
    expect(checkPublicBundle(dir, { maxBytes: 100 })).toEqual({ ok: true, checked: 1, bytes: 2 })
  })
})
