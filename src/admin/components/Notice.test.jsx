// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Notice from './Notice.jsx'

afterEach(cleanup)

describe('Notice', () => {
  it('annonce une erreur avec role="alert"', () => {
    render(<Notice kind="error">Quantité invalide.</Notice>)
    expect(screen.getByRole('alert').textContent).toBe('Quantité invalide.')
  })
  it('annonce un succès avec role="status"', () => {
    render(<Notice kind="success">Journée enregistrée.</Notice>)
    expect(screen.getByRole('status').textContent).toBe('Journée enregistrée.')
  })
  it('n’affiche rien sans message', () => {
    const { container } = render(<Notice kind="error">{''}</Notice>)
    expect(container.innerHTML).toBe('')
  })
})
