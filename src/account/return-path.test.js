import { describe, expect, it } from 'vitest'
import { safeReturnPath } from './return-path.js'

describe('safeReturnPath', () => {
  it.each(['/reserver', '/mes-reservations?x=1'])('accepte le chemin interne %s', (path) => {
    expect(safeReturnPath(path)).toBe(path)
  })

  it.each([
    ['adresse absolue', 'https://evil.example'],
    ['adresse sans protocole', '//evil.example'],
    ['barre oblique inverse', '/\\evil'],
    ['schéma javascript', 'javascript:alert(1)'],
    ['deux-points dans le chemin', '/a:b'],
    ['chemin relatif', 'reserver'],
    ['vide', ''],
    ['indéfini', undefined],
    ['nombre', 42],
    ['caractère de contrôle', '/a\nb'],
  ])('renvoie / pour %s', (_label, raw) => {
    expect(safeReturnPath(raw)).toBe('/')
  })
})
