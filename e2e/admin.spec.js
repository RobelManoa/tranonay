// L'administrateur se connecte : accueil provisoire et sections du stock et du matériel (l'édition de contenu a disparu).
import { expect, test } from '@playwright/test'
import { testAccounts } from './helpers.js'

test("l'administrateur voit la navigation du stock et du matériel et le texte provisoire", async ({ page }) => {
  const { admin } = testAccounts()

  await page.goto('/admin/connexion')
  await page.getByLabel('Adresse e-mail').fill(admin.email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(admin.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()

  const sections = page.getByRole('navigation', { name: 'Sections' })
  await expect(sections.getByRole('link')).toHaveCount(5)
  for (const name of ['Comptes du jour', 'Stocks', 'Produits', 'Matériel']) {
    await expect(sections.getByRole('link', { name })).toBeVisible()
  }
  await expect(sections.getByRole('link', { name: 'Accueil' })).toBeVisible()
  await expect(page.getByText('Les réservations arriveront ici bientôt')).toBeVisible()
})
