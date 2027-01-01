// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ContactForm from './ContactForm.jsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const submit = () => fireEvent.submit(screen.getByRole('button', { name: 'Envoyer ma demande' }).closest('form'))

describe('ContactForm', () => {
  it('annonce la réussite et vide le formulaire après un envoi accepté', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true })))
    render(<ContactForm />)
    const name = screen.getByLabelText('Nom complet *')
    fireEvent.change(name, { target: { value: 'Rasoa' } })
    submit()
    expect(await screen.findByText(/Votre demande est bien envoyée/)).toBeTruthy()
    expect(screen.queryByText(/L’envoi n’a pas abouti/)).toBeNull()
    expect(name.value).toBe('')
  })

  it('propose WhatsApp quand l’envoi échoue, sans vider la saisie', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500 })))
    render(<ContactForm />)
    const name = screen.getByLabelText('Nom complet *')
    fireEvent.change(name, { target: { value: 'Rasoa' } })
    submit()
    expect(await screen.findByText(/L’envoi n’a pas abouti/)).toBeTruthy()
    expect(name.value).toBe('Rasoa')
  })

  it('n’accepte pas de date avant aujourd’hui à Antananarivo', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-03-01T22:00:00Z'))
    render(<ContactForm />)
    expect(screen.getByLabelText('Date souhaitée').getAttribute('min')).toBe('2027-03-02')
  })
})
