// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import RoomCarousel from './RoomCarousel.jsx'

afterEach(cleanup)

const loading = () => screen.getAllByRole('img').map((img) => img.getAttribute('loading'))

describe('RoomCarousel', () => {
  it('diffère toutes les photos par défaut', () => {
    render(<RoomCarousel />)
    expect(new Set(loading())).toEqual(new Set(['lazy']))
  })

  it('charge la première tout de suite quand elle est visible à l’ouverture', () => {
    render(<RoomCarousel priority />)
    const [first, ...others] = loading()
    expect(first).toBe('eager')
    expect(new Set(others)).toEqual(new Set(['lazy']))
  })
})
