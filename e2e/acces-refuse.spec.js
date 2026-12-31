// Un compte authentifié qui n'est pas administrateur (compte client) est refusé et ne voit ni n'écrit rien d'administratif.
import { expect, test } from '@playwright/test'
import { adminApi, localStack, signIn, testAccounts } from './helpers.js'

test("un compte non administrateur est refusé sur /admin et ne peut accéder qu'à ses propres données", async ({ page }) => {
  const { client, admin, apiUrl, anonKey } = testAccounts()

  // Un profil existe pour l'administrateur (créé avec la clé locale) : le client ne doit jamais le lire.
  await adminApi(localStack(), '/rest/v1/profiles', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: admin.id, full_name: 'Administrateur Test', phone: '0321234567' }),
  })

  await page.goto('/admin/connexion')
  await page.getByLabel('Adresse e-mail').fill(client.email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(client.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()

  await expect(page.getByText("Ce compte n'est pas autorisé.")).toBeVisible()
  await expect(page).toHaveURL(/\/admin\/connexion$/)
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Sections' })).toHaveCount(0)

  // Directement sur l'API avec le jeton du compte : la base refuse (ou ne montre rien).
  const { token } = await signIn({ apiUrl, anonKey }, client)
  const headers = { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  const insert = await fetch(`${apiUrl}/rest/v1/admins`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=representation' },
    body: JSON.stringify({ user_id: client.id }),
  })
  expect([401, 403]).toContain(insert.status)

  const admins = await fetch(`${apiUrl}/rest/v1/admins?select=user_id`, { headers })
  expect(admins.status).toBe(200)
  expect(await admins.json()).toEqual([])

  const profiles = await fetch(`${apiUrl}/rest/v1/profiles?select=user_id&user_id=eq.${admin.id}`, { headers })
  expect(profiles.status).toBe(200)
  expect(await profiles.json()).toEqual([])
})
