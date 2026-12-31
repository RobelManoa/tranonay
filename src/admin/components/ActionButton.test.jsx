// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ActionButton from './ActionButton.jsx'

afterEach(cleanup)

describe('ActionButton', () => {
  it('ignore un second clic tant que l’action est en cours', async () => {
    let finish
    const onAction = vi.fn(() => new Promise((resolve) => { finish = resolve }))
    render(<ActionButton onAction={onAction} pendingLabel="Enregistrement…">Enregistrer</ActionButton>)
    await userEvent.dblClick(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Enregistrement…' }).disabled).toBe(true)
    finish()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enregistrer' }).disabled).toBe(false))
  })
  it('transmet le message d’une erreur et se réactive', async () => {
    const onError = vi.fn()
    render(<ActionButton onAction={() => Promise.reject(new Error('Quantité invalide.'))} onError={onError}>Valider</ActionButton>)
    await userEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(onError).toHaveBeenCalledWith('Quantité invalide.'))
    expect(screen.getByRole('button', { name: 'Valider' }).disabled).toBe(false)
  })
  it('efface l’erreur précédente au nouveau clic', async () => {
    const onError = vi.fn()
    const onAction = vi.fn().mockRejectedValueOnce(new Error('Échec')).mockResolvedValueOnce()
    render(<ActionButton onAction={onAction} onError={onError}>Valider</ActionButton>)
    await userEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(onError).toHaveBeenCalledWith('Échec'))
    await userEvent.click(screen.getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(onError).toHaveBeenLastCalledWith(''))
  })
})
