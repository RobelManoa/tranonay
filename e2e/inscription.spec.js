// Création de compte client (code à 6 chiffres reçu par e-mail), reconnexion et redirections sûres.
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { BASE_URL, latestEmailCode, testAccounts } from './helpers.js'

const password = () => randomBytes(18).toString('base64url')

async function fillCredentials(page, email, pwd) {
  await page.getByLabel('Adresse e-mail').fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(pwd)
}

test('création de compte avec code, puis reconnexion par mot de passe', async ({ page }) => {
  const email = `e2e-inscrit-${randomBytes(4).toString('hex')}@example.test`
  const pwd = password()

  await page.goto('/connexion')
  await page.getByRole('tab', { name: 'Créer un compte' }).click()
  await fillCredentials(page, email, pwd)
  await page.getByRole('button', { name: 'Créer mon compte' }).click()

  const codeField = page.getByLabel('Code à 6 chiffres')
  await expect(codeField).toBeVisible()

  await codeField.fill('000000')
  await page.getByRole('button', { name: 'Valider le code' }).click()
  await expect(page.getByRole('alert')).toHaveText('Code incorrect ou expiré.')

  await codeField.fill(await latestEmailCode(email))
  await page.getByRole('button', { name: 'Valider le code' }).click()
  await expect(page).toHaveURL(`${BASE_URL}/`)

  // Déconnexion (aucun bouton public pour l'instant : on efface la session du navigateur), puis reconnexion.
  await page.evaluate(() => localStorage.clear())
  await page.goto('/connexion')
  await expect(page.getByRole('tab', { name: 'Connexion' })).toBeVisible()
  await fillCredentials(page, email, pwd)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await expect(page).toHaveURL(`${BASE_URL}/`)
})

test("recréer un compte avec une adresse déjà confirmée affiche aussi l'écran du code", async ({ page }) => {
  const { client } = testAccounts()
  await page.goto('/connexion')
  await page.getByRole('tab', { name: 'Créer un compte' }).click()
  await fillCredentials(page, client.email, password())
  await page.getByRole('button', { name: 'Créer mon compte' }).click()
  await expect(page.getByLabel('Code à 6 chiffres')).toBeVisible()
})

test("un retour vers un autre site mène à l'accueil après la connexion", async ({ page }) => {
  const { client } = testAccounts()
  await page.goto('/connexion?retour=https://evil.example')
  await fillCredentials(page, client.email, client.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await expect(page).toHaveURL(`${BASE_URL}/`)
})
