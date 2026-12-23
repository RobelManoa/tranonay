// L'administrateur se connecte et ne voit que l'accueil provisoire (l'édition de contenu a disparu).
import { expect, test } from '@playwright/test'
import { testAccounts } from './helpers.js'

test("l'administrateur voit la navigation « Accueil » seule et le texte provisoire", async ({ page }) => {
  const { admin } = testAccounts()

  await page.goto('/admin/connexion')
  await page.getByLabel('Adresse e-mail').fill(admin.email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(admin.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()

  const sections = page.getByRole('navigation', { name: 'Sections' })
  await expect(sections.getByRole('link')).toHaveCount(1)
  await expect(sections.getByRole('link', { name: 'Accueil' })).toBeVisible()
  await expect(page.getByText('Les réservations arriveront ici bientôt')).toBeVisible()
})
