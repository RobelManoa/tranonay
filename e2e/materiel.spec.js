// Matériel du lieu : création par étage, déplacement, casse, refus d'un retrait trop grand, inventaire, accès refusé.
import { expect, test } from '@playwright/test'
import { dayInAntananarivo, loginAsAdmin, rpc, select, signIn, testAccounts } from './helpers.js'

const goTo = (page, name) => page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name }).click()

test('créer un article par étage, le déplacer, déclarer une casse et faire l’inventaire', async ({ page }) => {
  await loginAsAdmin(page)
  await goTo(page, 'Matériel')

  await page.getByRole('button', { name: 'Ajouter un article' }).click()
  const form = page.getByRole('form', { name: 'Nouvel article' })
  await form.getByLabel('Nom', { exact: true }).fill('Chaise e2e')
  await form.getByLabel('Catégorie', { exact: true }).fill('Mobilier')
  await form.getByLabel('Valeur de remplacement (Ar)', { exact: true }).fill('15000')
  await form.getByLabel('Quantité de départ : Rez-de-chaussée', { exact: true }).fill('80')
  await form.getByLabel('Quantité de départ : 1er étage', { exact: true }).fill('30')
  await form.getByRole('button', { name: "Créer l'article" }).click()
  await expect(page.getByText('Article créé.')).toBeVisible()

  const articles = page.getByRole('list', { name: 'Articles' })
  await expect(articles).toContainText('Chaise e2e — 110')
  await expect(page.getByRole('group', { name: 'Synthèse' })).toContainText('1 650 000')

  await articles.getByRole('link', { name: /Chaise e2e/ }).click()
  const quantities = page.getByRole('list', { name: 'Quantités par emplacement' })
  await expect(quantities).toContainText('80')

  // Déplacement de 20 du rez-de-chaussée au 1er étage
  await page.getByRole('button', { name: 'Déplacer' }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByLabel('De', { exact: true }).selectOption({ label: 'Rez-de-chaussée' })
  await dialog.getByLabel('Vers', { exact: true }).selectOption({ label: '1er étage' })
  await dialog.getByLabel('Quantité', { exact: true }).fill('20')
  await dialog.getByRole('button', { name: 'Déplacer' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(quantities.getByRole('listitem').filter({ hasText: 'Rez-de-chaussée' })).toContainText('60')
  await expect(quantities.getByRole('listitem').filter({ hasText: '1er étage' })).toContainText('50')
  await expect(page.getByText('Total : 110')).toBeVisible()

  // Casse de 6
  await page.getByRole('button', { name: 'Casse ou perte' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Emplacement', { exact: true }).selectOption({ label: 'Rez-de-chaussée' })
  await dialog.getByLabel('Quantité', { exact: true }).fill('6')
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByText('Total : 104')).toBeVisible()

  // Déplacement impossible : plus que le disponible
  await page.getByRole('button', { name: 'Déplacer' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('De', { exact: true }).selectOption({ label: 'Rez-de-chaussée' })
  await dialog.getByLabel('Vers', { exact: true }).selectOption({ label: '1er étage' })
  await dialog.getByLabel('Quantité', { exact: true }).fill('500')
  await dialog.getByRole('button', { name: 'Déplacer' }).click()
  await expect(dialog.getByRole('alert')).toHaveText("Il n'y a que 54 à cet endroit.")
  await dialog.getByRole('button', { name: 'Annuler' }).click()

  // Inventaire : 50 constatés au rez-de-chaussée au lieu de 54
  await page.getByRole('button', { name: 'Inventaire' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Emplacement', { exact: true }).selectOption({ label: 'Rez-de-chaussée' })
  await dialog.getByLabel('Quantité constatée', { exact: true }).fill('50')
  await expect(dialog.getByText('Il en manquait 4.')).toBeVisible()
  await dialog.getByRole('button', { name: "Valider l'inventaire" }).click()
  await expect(page.getByText('Total : 100')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Historique' })).toContainText('Inventaire')

  // Liste filtrée par étage
  await page.getByRole('link', { name: '← Retour au matériel' }).click()
  await page.getByRole('button', { name: '1er étage' }).click()
  await expect(page.getByRole('list', { name: 'Articles' })).toContainText('Chaise e2e — 50')
})

test('un compte client ne voit ni n’écrit rien dans le matériel', async () => {
  const accounts = testAccounts()
  const { token: clientToken } = await signIn(accounts, accounts.client)

  const refused = await rpc(accounts, clientToken, 'add_equipment', { p_item_id: 1, p_location_id: 1, p_quantity: 1, p_day: dayInAntananarivo(-1) })
  expect(refused.body.message).toBe('Accès refusé.')

  for (const table of ['equipment_items', 'equipment_locations', 'equipment_movements', 'equipment_stock']) {
    const read = await select(accounts, clientToken, table)
    expect(read.status).toBe(200)
    expect(read.body).toEqual([])
  }
})
