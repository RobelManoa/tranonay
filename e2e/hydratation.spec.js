// Le HTML pré-rendu doit être repris tel quel par React : jamais une page rendue en double.
import { expect, test } from '@playwright/test'
import { collectCspViolations } from './helpers.js'

test('les pages pré-rendues s’affichent une seule fois, sans erreur d’hydratation', async ({ page }) => {
  const violations = collectCspViolations(page)
  for (const path of ['/', '/contact', '/connexion', '/chambres', '/tarifs-devis']) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toHaveCount(1)
    await expect(page.locator('#contenu')).toHaveCount(1)
  }
  expect(violations).toEqual([])
})
