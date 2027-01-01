// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./Photo.jsx', () => ({ default: ({ name }) => <img data-testid="diapo" data-name={name} alt="" /> }))
vi.mock('./WaveDivider.jsx', () => ({ default: () => null }))
const { default: HeroSlider } = await import('./HeroSlider.jsx')

const loaded = () => screen.getAllByTestId('diapo').map((img) => img.dataset.name)
const wait = (ms) => act(() => vi.advanceTimersByTime(ms))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('HeroSlider', () => {
  it('ne charge d’abord que la première photo, puis seulement la suivante à chaque étape', () => {
    render(<HeroSlider />)
    expect(loaded()).toEqual(['hero.1'])
    wait(1800)
    expect(loaded()).toEqual(['hero.1', 'hero.2'])
    wait(6500)
    expect(loaded()).toEqual(['hero.1', 'hero.2', 'hero.3'])
  })

  it('ne charge pas d’autre photo quand les animations sont réduites', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
    render(<HeroSlider />)
    wait(20000)
    expect(loaded()).toEqual(['hero.1'])
  })
})
