import { describe, expect, it } from 'vitest'
import { withoutLoaders } from './without-loaders.js'

describe('withoutLoaders', () => {
  it('retire les loaders à tous les niveaux sans toucher au reste', () => {
    const Component = () => null
    const routes = [{ path: '/', loader: () => 1, Component, children: [{ path: 'contact', loader: () => 2, id: '0-1' }] }]
    expect(withoutLoaders(routes)).toEqual([{ path: '/', Component, children: [{ path: 'contact', id: '0-1' }] }])
    expect(routes[0].loader).toBeTypeOf('function')
  })
})
