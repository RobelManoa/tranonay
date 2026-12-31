// Boissons : produit, réception, comptes du jour d'hier (saisie puis correction), stock, accès refusé.
import { expect, test } from '@playwright/test'
import { dayInAntananarivo, loginAsAdmin, rpc, select, signIn, testAccounts } from './helpers.js'

const goTo = (page, name) => page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name }).click()

test('saisir la journée d’hier, voir le stock baisser, corriger et voir le stock se rectifier', async ({ page }) => {
  await loginAsAdmin(page)

  // Produit
  await goTo(page, 'Produits')
  await page.getByLabel('Nom', { exact: true }).fill('Bière e2e')
  await page.getByLabel('Catégorie', { exact: true }).fill('Bières')
  await page.getByLabel('Prix de vente (Ar)', { exact: true }).fill('5000')
  await page.getByRole('button', { name: 'Ajouter le produit' }).click()
  await expect(page.getByText('Produit enregistré.')).toBeVisible()

  // Réception de 24
  await goTo(page, 'Stocks')
  const card = () => page.getByRole('list', { name: 'Produits' }).getByRole('listitem').filter({ hasText: 'Bière e2e' })
  await card().getByRole('button', { name: 'Réception' }).click()
  await page.getByRole('dialog').getByLabel('Quantité', { exact: true }).fill('24')
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer la réception' }).click()
  await expect(card()).toContainText('Stock restant : 24')

  // Journée d'hier : 5 vendues
  await goTo(page, 'Comptes du jour')
  const today = dayInAntananarivo()
  await expect(page.getByLabel('Date', { exact: true })).toHaveAttribute('max', today)
  await page.getByLabel('Date', { exact: true }).fill(dayInAntananarivo(-1))
  await page.getByLabel('Bière e2e, quantité vendue', { exact: true }).fill('5')
  await page.getByRole('button', { name: 'Enregistrer la journée' }).click()
  await expect(page.getByText(/Journée du .* enregistrée\./)).toBeVisible()
  await expect(page.getByText('Journée déjà saisie : vous la modifiez.')).toBeVisible()

  await goTo(page, 'Stocks')
  await expect(card()).toContainText('Stock restant : 19')

  // Correction à 7
  await goTo(page, 'Comptes du jour')
  await page.getByLabel('Date', { exact: true }).fill(dayInAntananarivo(-1))
  await expect(page.getByLabel('Bière e2e, quantité vendue', { exact: true })).toHaveValue('5')
  await page.getByLabel('Bière e2e, quantité vendue', { exact: true }).fill('7')
  await page.getByRole('button', { name: 'Enregistrer la journée' }).click()
  await expect(page.getByText(/Journée du .* enregistrée\./)).toBeVisible()

  await goTo(page, 'Stocks')
  await expect(card()).toContainText('Stock restant : 17')
})

test('une journée future est refusée et un compte client ne voit ni n’écrit rien', async () => {
  const accounts = testAccounts()
  const { token: adminToken } = await signIn(accounts, accounts.admin)
  const { token: clientToken } = await signIn(accounts, accounts.client)

  const future = await rpc(accounts, adminToken, 'save_sales_day', { p_day: dayInAntananarivo(1), p_items: [] })
  expect(future.status).toBe(400)
  expect(future.body.message).toBe('Cette date est dans le futur.')

  const refused = await rpc(accounts, clientToken, 'save_sales_day', { p_day: dayInAntananarivo(-1), p_items: [] })
  expect(refused.body.message).toBe('Accès refusé.')

  for (const table of ['products', 'stock_movements', 'sales_days', 'sales_day_items']) {
    const read = await select(accounts, clientToken, table)
    expect(read.status).toBe(200)
    expect(read.body).toEqual([])
  }
})
