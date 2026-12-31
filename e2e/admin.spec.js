// L'administrateur se connecte : accueil « À vérifier » et sections réservations, stock et matériel (l'édition de contenu a disparu).
import { expect, test } from '@playwright/test'
import { testAccounts } from './helpers.js'

test("l'administrateur voit la navigation des réservations, du stock et du matériel et l'accueil « À vérifier »", async ({ page }) => {
  const { admin } = testAccounts()

  await page.goto('/admin/connexion')
  await page.getByLabel('Adresse e-mail').fill(admin.email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(admin.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()

  const sections = page.getByRole('navigation', { name: 'Sections' })
  await expect(sections.getByRole('link')).toHaveCount(8)
  for (const name of ['Réservations', 'Calendrier', 'Comptes du jour', 'Stocks', 'Produits', 'Matériel', 'Réglages']) {
    await expect(sections.getByRole('link', { name })).toBeVisible()
  }
  await expect(sections.getByRole('link', { name: 'Accueil' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'À vérifier' })).toBeVisible()
})
