import { business } from '../data/site.js'
import Seo from '../components/Seo.jsx'

export function Component() {
  return (
    <>
      <Seo path="/confidentialite" />
      <article className="prose-page mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:py-24">
        <h1>Politique de confidentialité</h1>

        <h2>Données collectées</h2>
        <p>
          Lorsque vous utilisez le formulaire de contact, nous recevons les informations que vous saisissez : nom, téléphone, email (facultatif), type d’événement, date, nombre de personnes et message.
        </p>

        <h2>Compte client</h2>
        <p>
          Si vous créez un compte, nous enregistrons votre adresse e-mail et votre mot de passe (conservé sous forme chiffrée par le service d’authentification : nous ne pouvons pas le lire). Si vous vous connectez avec Google, nous recevons votre nom et votre adresse e-mail confirmée. Votre nom et votre numéro de téléphone vous seront demandés plus tard, au moment d’une réservation.
        </p>

        <h2>Utilisation</h2>
        <p>
          Ces données servent uniquement à répondre à votre demande de renseignement ou de réservation. Elles ne sont ni vendues ni utilisées à des fins publicitaires.
        </p>

        <h2>Traitement et hébergement</h2>
        <p>
          Le formulaire est traité par Netlify (hébergeur du site). Le simulateur de devis fonctionne dans votre navigateur : rien n’est envoyé tant que vous ne cliquez pas sur WhatsApp, Messenger ou le formulaire. La carte d’invitation est générée localement sur votre appareil.
        </p>

        <h2>Hébergement des comptes</h2>
        <p>
          Les comptes et, plus tard, les réservations sont hébergés chez Supabase. Le site est hébergé par Netlify. Un service d’envoi d’e-mails sert à vous transmettre les codes de confirmation. Ces prestataires n’utilisent pas vos données à d’autres fins que ce service.
        </p>

        <h2>Finalités du compte</h2>
        <p>
          Votre compte sert à vous identifier de façon sûre, puis à gérer vos réservations et vos acomptes.
        </p>

        <h2>Cookies et services tiers</h2>
        <p>
          Ce site n’utilise aucun cookie publicitaire ni outil de suivi. Lorsque vous êtes connecté, votre navigateur garde une session de connexion sur votre appareil, nécessaire au fonctionnement du compte. La carte de la page Contact est fournie par Google Maps, qui peut déposer ses propres cookies lorsqu’elle s’affiche.
        </p>

        <h2>Conservation et suppression</h2>
        <p>
          Les données de votre compte sont conservées tant que le compte existe. Vous pouvez en demander la suppression à tout moment en écrivant à <a href={`mailto:${business.email}`}>{business.email}</a>.
        </p>

        <h2>Vos droits</h2>
        <p>
          Vous pouvez demander l’accès, la rectification ou la suppression de vos données en écrivant à <a href={`mailto:${business.email}`}>{business.email}</a>.
        </p>
      </article>
    </>
  )
}
