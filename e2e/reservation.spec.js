// Réservation de bout en bout : réglages, ticket client (fonction Netlify servie en local), déclaration, validation par l'administrateur,
// reçu, et refus d'une seconde réservation sur des dates prises.
import { expect, test } from '@playwright/test'
import { BASE_URL, collectCspViolations, dayInAntananarivo, loginAsAdmin, testAccounts } from './helpers.js'

const LABEL_FORMAT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayLabel = (iso) => LABEL_FORMAT.format(new Date(`${iso}T00:00:00Z`))

/** Clique sur un jour du calendrier, en passant au mois suivant si besoin. */
async function pickDay(page, iso) {
  const day = page.getByRole('button', { name: new RegExp(`^${dayLabel(iso)}`) })
  if (!(await day.count())) await page.getByRole('button', { name: 'Mois suivant' }).click()
  await day.click()
}

async function loginAsClient(page, next) {
  const { client } = testAccounts()
  await page.goto(`/connexion?retour=${encodeURIComponent(next)}`)
  await page.getByLabel('Adresse e-mail').fill(client.email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(client.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await expect(page).toHaveURL(`${BASE_URL}${next}`)
}

test('réserver, déclarer le transfert, être validé, voir le reçu, puis trouver les dates prises', async ({ browser }) => {
  const adminPage = await (await browser.newContext()).newPage()
  const clientPage = await (await browser.newContext()).newPage()
  const target = dayInAntananarivo(10)
  const violations = [collectCspViolations(adminPage), collectCspViolations(clientPage)]

  // 1. Tant que le numéro MVola n'est pas saisi, les réservations restent fermées.
  await loginAsClient(clientPage, '/reserver')
  await expect(clientPage.getByRole('heading', { name: 'Réservations bientôt ouvertes' })).toBeVisible()

  // 2. L'administrateur renseigne les réglages.
  await loginAsAdmin(adminPage)
  await adminPage.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Réglages' }).click()
  await adminPage.getByLabel('Numéro MVola').fill('034 00 000 00')
  await adminPage.getByLabel('Nom du titulaire du compte MVola').fill('TITULAIRE TEST')
  await adminPage.getByRole('button', { name: 'Enregistrer les réglages' }).click()
  await expect(adminPage.getByText('Réglages enregistrés.')).toBeVisible()

  // 3. Le client réserve la privatisation (journée), dans 10 jours.
  await clientPage.goto('/reserver')
  await clientPage.getByLabel('Nom complet').fill('Client Test')
  await clientPage.getByLabel('Téléphone (03x xx xxx xx)').fill('034 12 345 67')
  await clientPage.getByRole('button', { name: 'Continuer' }).click()
  await clientPage.getByRole('button', { name: /Privatisation et piscine/ }).click()
  await clientPage.getByLabel('Journée (8h30-18h)').check()
  await pickDay(clientPage, target)
  await clientPage.getByRole('button', { name: 'Continuer' }).click()
  await clientPage.getByLabel('Nombre de personnes').fill('20')
  await clientPage.getByRole('button', { name: 'Voir le récapitulatif' }).click()
  await clientPage.getByLabel(/j'accepte la politique/).check()
  await clientPage.getByRole('button', { name: 'Valider ma réservation' }).click()

  const ticket = clientPage.getByRole('article', { name: 'Ticket CLT-001' })
  await expect(ticket).toBeVisible()
  await expect(ticket.getByLabel('Code MVola')).toContainText('#111*1*2*2*0340000000*')
  await ticket.getByRole('button', { name: /J'ai envoyé l'acompte/ }).click()
  await expect(clientPage.getByText(/Nous vérifions votre transfert/)).toBeVisible()

  // 4. L'administrateur voit le transfert à vérifier et valide le paiement.
  await adminPage.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Réservations' }).click()
  await adminPage.getByRole('list', { name: 'Réservations' }).getByRole('link', { name: /CLT-001/ }).click()
  await adminPage.getByLabel(/Référence MVola/).fill('REF-E2E')
  await adminPage.getByRole('button', { name: 'Valider le paiement' }).click()
  await expect(adminPage.getByText('Paiement validé.')).toBeVisible()

  // 5. Le client voit sa réservation confirmée et son reçu.
  await clientPage.goto('/')
  await clientPage.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Mon compte' }).click()
  await expect(clientPage).toHaveURL(`${BASE_URL}/mon-compte`)
  await expect(clientPage.getByRole('region', { name: 'Réservations en cours' }).getByRole('article', { name: 'Ticket CLT-001' })).toBeVisible()
  await clientPage.getByRole('link', { name: 'Voir le reçu' }).click()
  await expect(clientPage.getByRole('article', { name: "Reçu d'acompte" })).toContainText("Reçu d'acompte CLT-001")
  await expect(clientPage).toHaveURL(`${BASE_URL}/mes-reservations/CLT-001/recu`)

  // 5 bis. Le visiteur déconnecté retrouve « Connexion » dans l'en-tête.
  await clientPage.goto('/mon-compte')
  await clientPage.getByRole('button', { name: 'Se déconnecter' }).click()
  await expect(clientPage).toHaveURL(`${BASE_URL}/`)
  await expect(clientPage.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Connexion' })).toBeVisible()
  await loginAsClient(clientPage, '/reserver')

  // 6. Une nouvelle demande sur les mêmes dates est refusée : le calendrier les signale, le serveur confirme.
  await clientPage.goto('/reserver')
  await clientPage.getByRole('button', { name: /Privatisation et piscine/ }).click()
  await clientPage.getByLabel('Journée (8h30-18h)').check()
  await pickDay(clientPage, target)
  await expect(clientPage.getByRole('button', { name: 'Continuer' })).toBeDisabled()
  await expect(clientPage.getByText(/Date déjà prise/)).toBeVisible()
  expect(violations.flat()).toEqual([])
})
