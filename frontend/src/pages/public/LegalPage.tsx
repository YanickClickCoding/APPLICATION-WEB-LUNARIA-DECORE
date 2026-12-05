import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import Seo from '@/components/seo/Seo'
import { CONTACT } from '@/utils/contact'
import '@/styles/legal.css'

/**
 * Pages légales : mentions légales, politique de confidentialité, CGV.
 * Cadre : loi n° 2017-20 portant Code du numérique en République du Bénin.
 *
 * Informations d'immatriculation : issues de l'extrait RCCM et de l'attestation
 * IFU (seules les données publiques de l'entreprise ; jamais les données
 * personnelles de l'exploitante). Une valeur vide masque simplement la ligne.
 */
const LEGAL = {
  tradeName: CONTACT.name,
  legalForm: 'Entreprise individuelle (nom commercial LUNARIA)',
  owner: 'Jeanie TCHANDO',
  publisher: 'Jeanie TCHANDO',
  rccm: 'RB/COT/21 A 68670 (Greffe du Tribunal de commerce de Cotonou)',
  ifu: '0202112657651',
  // Adresse de l'établissement principal telle que déclarée au RCCM / IFU.
  seat: 'Ilôt 641, Parcelle C, Maison Isaac Agbodjogbe, Gbégamey Ahito, 11e arrondissement, Cotonou, Bénin',
  updated: '5 décembre 2026',
}

export type LegalDoc = 'mentions' | 'confidentialite' | 'cgv'

const DOCS: Record<LegalDoc, { path: string; tab: string; title: string; description: string }> = {
  mentions: {
    path: '/mentions-legales', tab: 'Mentions légales', title: 'Mentions légales',
    description: "Mentions légales du site LUNARIA Décoration : éditeur, hébergement, propriété intellectuelle et responsabilité.",
  },
  confidentialite: {
    path: '/confidentialite', tab: 'Confidentialité', title: 'Politique de confidentialité',
    description: "Comment LUNARIA Décoration collecte, utilise et protège vos données personnelles, et comment exercer vos droits.",
  },
  cgv: {
    path: '/cgv', tab: 'CGV', title: 'Conditions générales de vente',
    description: "Conditions générales de vente de LUNARIA Décoration : commandes, prix, paiement, livraison, prestations d'événements et annulation.",
  },
}

const Mail = () => <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>

function Row({ label, value }: { label: string; value: ReactNode }) {
  if (!value) return null
  return <><dt>{label}</dt><dd>{value}</dd></>
}

function Mentions() {
  return (
    <>
      <h2>1. Éditeur du site</h2>
      <p>Le site <strong>lunariadeco.com</strong> est édité par :</p>
      <dl className="lg-facts">
        <Row label="Nom commercial" value={LEGAL.tradeName} />
        <Row label="Forme" value={LEGAL.legalForm} />
        <Row label="Exploitante" value={LEGAL.owner} />
        <Row label="Établissement principal" value={LEGAL.seat} />
        <Row label="Boutique" value={CONTACT.address} />
        <Row label="Téléphone" value={CONTACT.phones.join(' / ')} />
        <Row label="Email" value={<Mail />} />
        <Row label="RCCM" value={LEGAL.rccm} />
        <Row label="IFU" value={LEGAL.ifu} />
        <Row label="Responsable de la publication" value={LEGAL.publisher} />
      </dl>

      <h2>2. Hébergement</h2>
      <ul>
        <li><strong>Site web</strong> : Vercel Inc., États-Unis (vercel.com).</li>
        <li><strong>Serveur applicatif</strong> : Railway Corp., États-Unis (railway.com).</li>
        <li><strong>Base de données</strong> : MongoDB Atlas, MongoDB Inc., États-Unis (mongodb.com).</li>
        <li><strong>Images</strong> : Cloudinary Ltd. (cloudinary.com).</li>
      </ul>

      <h2>3. Propriété intellectuelle</h2>
      <p>
        Le nom LUNARIA, le logo, les textes, les photographies de nos réalisations et l'ensemble des
        éléments du site sont la propriété de {LEGAL.tradeName}, sauf mention contraire. Toute
        reproduction, représentation ou réutilisation, totale ou partielle, sans autorisation écrite
        préalable est interdite.
      </p>

      <h2>4. Responsabilité</h2>
      <p>
        Nous veillons à l'exactitude des informations publiées (produits, prix, disponibilités), sans
        pouvoir garantir l'absence de toute erreur. Les photographies sont aussi fidèles que possible ;
        de légères différences de teinte peuvent exister selon l'écran utilisé. Les liens vers des
        sites tiers (réseaux sociaux, Google Maps, WhatsApp) sont fournis pour votre commodité : leur
        contenu relève de leurs éditeurs respectifs.
      </p>

      <h2>5. Données personnelles</h2>
      <p>
        Le traitement de vos données est décrit dans notre <Link to="/confidentialite">politique de
        confidentialité</Link>.
      </p>

      <h2>6. Droit applicable</h2>
      <p>
        Le site est soumis au droit béninois, notamment à la loi n° 2017-20 portant Code du numérique
        en République du Bénin.
      </p>
    </>
  )
}

function Confidentialite() {
  return (
    <>
      <p>
        {LEGAL.tradeName} est responsable du traitement des données personnelles collectées sur ce
        site. Nous ne collectons que ce qui est nécessaire au service, et nous ne vendons ni ne louons
        jamais vos données.
      </p>

      <h2>1. Données collectées</h2>
      <ul>
        <li><strong>Compte</strong> : nom, prénom, email, téléphone, mot de passe (enregistré chiffré, jamais lisible, y compris par nous). Pour une commande sans compte : uniquement nom, prénom et téléphone.</li>
        <li><strong>Commandes</strong> : articles, adresse et quartier de livraison, mode de retrait, historique.</li>
        <li><strong>Événements</strong> : type, date, lieu, budget et détails de vos demandes de devis.</li>
        <li><strong>Échanges</strong> : messages envoyés via la messagerie du site, avis déposés.</li>
        <li><strong>Paiements</strong> : montant, statut et référence de transaction. Vos numéros de carte ou codes Mobile Money sont saisis chez notre prestataire de paiement KKiaPay : nous n'y avons jamais accès.</li>
        <li><strong>Sécurité</strong> : si vous activez la double authentification, la clé associée à votre application Google Authenticator.</li>
      </ul>

      <h2>2. Pourquoi nous les utilisons</h2>
      <ul>
        <li>Gérer votre compte, vos commandes, vos livraisons et vos prestations d'événements.</li>
        <li>Encaisser les paiements et prévenir la fraude.</li>
        <li>Répondre à vos messages et vous informer de l'avancement de vos commandes et devis.</li>
        <li>Respecter nos obligations légales et comptables.</li>
      </ul>

      <h2>3. Qui y a accès</h2>
      <p>
        Seule l'équipe LUNARIA y accède, pour traiter vos demandes. Nos prestataires techniques
        (hébergement, base de données, images, paiement) traitent certaines données pour notre
        compte et uniquement pour ce service ; certains sont situés hors du Bénin (voir les{' '}
        <Link to="/mentions-legales">mentions légales</Link>).
      </p>

      <h2>4. Durée de conservation</h2>
      <p>
        Vos données sont conservées tant que votre compte est actif. Un compte provisoire (commande sans
        compte) qui n'a mené à aucune commande est supprimé automatiquement après 30 jours. Les
        informations liées aux ventes sont conservées le temps imposé par les obligations comptables,
        puis supprimées.
      </p>

      <h2>5. Stockage local et cookies</h2>
      <p>
        Le site enregistre dans votre navigateur uniquement ce qui est nécessaire à son
        fonctionnement : votre session de connexion et vos préférences. Nous n'utilisons aucun cookie
        publicitaire ni outil de mesure d'audience. La carte Google Maps de la page Contact peut
        déposer ses propres cookies, régis par la politique de Google.
      </p>

      <h2>6. Sécurité</h2>
      <p>
        Les échanges sont chiffrés (HTTPS), les mots de passe sont chiffrés de façon irréversible et
        vous pouvez protéger votre compte par une double authentification depuis vos paramètres.
      </p>

      <h2>7. Vos droits</h2>
      <p>
        Conformément au Code du numérique en République du Bénin, vous disposez d'un droit d'accès, de
        rectification, d'opposition et de suppression de vos données. Vous pouvez modifier vos
        informations depuis votre compte, ou nous écrire à <Mail /> pour toute demande, y compris la
        suppression de votre compte. En cas de difficulté, vous pouvez saisir l'Autorité de Protection
        des Données à caractère Personnel (APDP).
      </p>
    </>
  )
}

function Cgv() {
  return (
    <>
      <p>
        Les présentes conditions s'appliquent à toute commande de produits et à toute prestation de
        décoration passée sur lunariadeco.com auprès de {LEGAL.tradeName}. Passer commande implique
        leur acceptation.
      </p>

      <h2>1. Compte client</h2>
      <p>
        La navigation est libre. Vous pouvez commander sans créer de compte : vos nom, prénom et
        téléphone suffisent, et un compte provisoire est ouvert sur l'appareil utilisé pour suivre
        votre commande. Vous pouvez le finaliser à tout moment avec un email et un mot de passe pour
        retrouver vos commandes depuis n'importe quel appareil. Le paiement en espèces et les codes promo
        nécessitent un compte complet (créé à l'inscription ou finalisé). Vous êtes
        responsable de la confidentialité de vos identifiants.
      </p>

      <h2>2. Produits et prix</h2>
      <p>
        Les prix sont indiqués en francs CFA (FCFA). Le prix applicable est celui affiché au moment de
        la validation de la commande ; il est recalculé et vérifié par nos serveurs. Les produits sont
        proposés dans la limite des stocks disponibles. Les ballons sont vendus à la douzaine, dans les
        couleurs choisies selon leur disponibilité.
      </p>

      <h2>3. Commande</h2>
      <p>
        La commande est enregistrée après validation du panier et choix du mode de retrait. Vous en
        suivez l'état en temps réel depuis « Mes commandes ». Une commande à payer en ligne qui n'est
        pas réglée dans les 2 heures est annulée automatiquement : les articles réservés sont remis en
        vente et le code promo éventuel redevient utilisable. Vous pouvez la repasser à tout moment.
      </p>

      <h2>4. Paiement</h2>
      <ul>
        <li><strong>En ligne</strong> : via notre prestataire sécurisé KKiaPay (MTN MoMo, Moov Money, Celtiis Cash et, le cas échéant, les autres moyens proposés au moment du paiement). La commande est confirmée dès le paiement validé.</li>
        <li><strong>En espèces</strong> (clients disposant d'un compte) : au retrait en boutique ou à la livraison. La commande est considérée comme payée dès l'encaissement confirmé par notre équipe.</li>
      </ul>

      <h2>5. Livraison et retrait</h2>
      <p>
        Nous livrons à Cotonou et ses environs, et à Parakou sur demande. Les frais de livraison
        dépendent de votre quartier et sont affichés avant le paiement. Le retrait en boutique est
        gratuit. Les délais sont communiqués à titre indicatif ; nous vous prévenons en cas de retard.
      </p>

      <h2>6. Prestations de décoration d'événements</h2>
      <ul>
        <li>Votre demande (thème, date, lieu, budget) donne lieu à un devis personnalisé, sans engagement.</li>
        <li>Votre demande reste modifiable tant qu'aucun devis n'a été envoyé.</li>
        <li>Après acceptation du devis, un <strong>acompte de 30 %</strong> réserve votre date. Le solde est réglé au plus tard à l'issue de la prestation, en ligne ou en espèces.</li>
        <li>La pose et le démontage sont assurés par notre équipe. Le matériel de décoration fourni pour l'événement reste notre propriété, sauf mention contraire au devis.</li>
      </ul>

      <h2>7. Modification et annulation</h2>
      <p>
        Une commande peut être modifiée ou annulée tant que sa préparation n'est pas engagée : depuis
        votre compte ou en nous contactant. Pour un événement, les conditions applicables à l'acompte en
        cas d'annulation sont convenues avec vous lors de l'acceptation du devis.
      </p>

      <h2>8. Réclamations</h2>
      <p>
        Pour toute réclamation (article endommagé, erreur de commande), contactez-nous dans les meilleurs
        délais, idéalement à la réception, par la messagerie du site, par email (<Mail />) ou au{' '}
        {CONTACT.phones[0]}. Nous chercherons avec vous une solution : échange, avoir ou remboursement
        selon le cas.
      </p>

      <h2>9. Avis clients</h2>
      <p>
        Seuls les clients ayant reçu leur commande peuvent déposer un avis. Les avis sont modérés avant
        publication ; les contenus injurieux ou hors sujet sont refusés.
      </p>

      <h2>10. Droit applicable et litiges</h2>
      <p>
        Les présentes conditions sont soumises au droit béninois. En cas de litige, nous privilégions
        une solution amiable ; à défaut, les tribunaux compétents de Cotonou seront saisis.
      </p>
    </>
  )
}

export default function LegalPage({ doc }: { doc: LegalDoc }) {
  const d = DOCS[doc]
  return (
    <div>
      <Seo title={d.title} description={d.description} path={d.path} />
      <div className="lun-gal-hero">
        <div className="container lun-gal-hero-inner">
          <div className="eyebrow" style={{ color: 'var(--gold-bright)' }}>Informations légales</div>
          <h1 className="display lun-gal-h1">{d.title}</h1>
          <p className="lun-gal-sub">Dernière mise à jour : {LEGAL.updated}</p>
        </div>
      </div>

      <div className="bg-ivory section">
        <div className="container-tight">
          <nav className="lg-tabs" aria-label="Documents légaux">
            {(Object.keys(DOCS) as LegalDoc[]).map((k) => (
              <NavLink key={k} to={DOCS[k].path} className={({ isActive }) => (isActive ? 'lg-tab is-active' : 'lg-tab')}>
                {DOCS[k].tab}
              </NavLink>
            ))}
          </nav>
          <article className="lg-body">
            {doc === 'mentions' ? <Mentions /> : doc === 'confidentialite' ? <Confidentialite /> : <Cgv />}
            <p className="lg-contact">
              Une question sur ces informations ? Écrivez-nous à <Mail /> ou via la page <Link to="/contact">Contact</Link>.
            </p>
          </article>
        </div>
      </div>
    </div>
  )
}
