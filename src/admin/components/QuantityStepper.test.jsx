// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import QuantityStepper from './QuantityStepper.jsx'

afterEach(cleanup)

function Harness({ initial }) {
  const [value, setValue] = useState(initial)
  return <QuantityStepper value={value} onChange={setValue} label="Bière" />
}

describe('QuantityStepper', () => {
  it('« + » ajoute un', async () => {
    render(<Harness initial="4" />)
    await userEvent.click(screen.getByRole('button', { name: 'Plus un Bière' }))
    expect(screen.getByLabelText('Bière').value).toBe('5')
  })
  it('« − » s’arrête à zéro', async () => {
    render(<Harness initial="1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Moins un Bière' }))
    await userEvent.click(screen.getByRole('button', { name: 'Moins un Bière' }))
    expect(screen.getByLabelText('Bière').value).toBe('0')
  })
  it('conserve une saisie libre et repart de zéro avec « + » si elle est invalide', async () => {
    render(<Harness initial="" />)
    await userEvent.type(screen.getByLabelText('Bière'), 'abc')
    expect(screen.getByLabelText('Bière').value).toBe('abc')
    await userEvent.click(screen.getByRole('button', { name: 'Plus un Bière' }))
    expect(screen.getByLabelText('Bière').value).toBe('1')
  })
  it('est un champ numérique pour le pavé du téléphone', () => {
    render(<Harness initial="3" />)
    expect(screen.getByLabelText('Bière').getAttribute('inputmode')).toBe('numeric')
  })
})
