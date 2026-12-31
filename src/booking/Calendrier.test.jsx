// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Calendrier from './Calendrier.jsx'

afterEach(cleanup)

function Harness({ onChange, takenDays = new Set() }) {
  const [range, setRange] = useState({ start: '', end: '' })
  return (
    <Calendrier
      today="2027-01-10"
      range={range}
      takenDays={takenDays}
      onChange={(next) => {
        setRange(next)
        onChange(next)
      }}
    />
  )
}

const day = (label) => screen.getByRole('button', { name: new RegExp(`^${label}`) })

describe('Calendrier', () => {
  it('affiche le mois du jour et désactive les jours passés', () => {
    render(<Calendrier today="2027-01-10" range={{ start: '', end: '' }} takenDays={new Set()} onChange={() => {}} />)
    expect(screen.getByText('janvier 2027')).toBeTruthy()
    expect(day('9 janvier 2027').disabled).toBe(true)
    expect(day('10 janvier 2027').disabled).toBe(false)
  })

  it('choisit une plage en deux clics', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(day('12 janvier 2027'))
    expect(onChange).toHaveBeenLastCalledWith({ start: '2027-01-12', end: '2027-01-12' })
    await userEvent.click(day('14 janvier 2027'))
    expect(onChange).toHaveBeenLastCalledWith({ start: '2027-01-12', end: '2027-01-14' })
  })

  it('un second clic avant le début recommence la plage', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(day('14 janvier 2027'))
    await userEvent.click(day('12 janvier 2027'))
    expect(onChange).toHaveBeenLastCalledWith({ start: '2027-01-12', end: '2027-01-12' })
  })

  it('signale les jours indisponibles sans empêcher de les choisir', async () => {
    const onChange = vi.fn()
    render(<Calendrier today="2027-01-10" range={{ start: '', end: '' }} takenDays={new Set(['2027-01-15'])} onChange={onChange} />)
    const taken = day('15 janvier 2027')
    expect(taken.getAttribute('aria-label')).toMatch(/indisponible/)
    await userEvent.click(taken)
    expect(onChange).toHaveBeenCalledWith({ start: '2027-01-15', end: '2027-01-15' })
  })

  it('marque la plage sélectionnée et navigue entre les mois', async () => {
    render(<Calendrier today="2027-01-10" range={{ start: '2027-01-12', end: '2027-01-13' }} takenDays={new Set()} onChange={() => {}} />)
    expect(day('12 janvier 2027').getAttribute('aria-pressed')).toBe('true')
    expect(day('13 janvier 2027').getAttribute('aria-pressed')).toBe('true')
    expect(day('14 janvier 2027').getAttribute('aria-pressed')).toBe('false')
    await userEvent.click(screen.getByRole('button', { name: 'Mois suivant' }))
    expect(screen.getByText('février 2027')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Mois précédent' }).disabled).toBe(false)
  })

  it('ne remonte pas avant le mois du jour', () => {
    render(<Calendrier today="2027-01-10" range={{ start: '', end: '' }} takenDays={new Set()} onChange={() => {}} />)
    expect(screen.getByRole('button', { name: 'Mois précédent' }).disabled).toBe(true)
  })
})
