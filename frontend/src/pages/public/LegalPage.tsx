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
    path: '/cgv', tab: 'Conditions générales', title: "Conditions générales d'utilisation et de vente",
    description: "Conditions d'utilisation du site et conditions de vente de LUNARIA Décoration : compte, commandes, prix, paiement, livraison, prestations d'événements, annulation et réclamations.",
  },
}

const Mail = () => <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>

/** Encadré « L'essentiel » en tête de document, à la manière des grandes plateformes. */
function Summary({ items }: { items: ReactNode[] }) {
  return (
    <aside className="lg-summary" aria-label="L'essentiel">
      <p className="lg-summary-title">L'essentiel</p>
      <ul>{items.map((it, i) => <li key={i}>{it}</li>)}</ul>
    </aside>
  )
}

/** Sommaire cliquable : chaque entrée défile jusqu'à la section correspondante. */
function Toc({ sections }: { sections: [id: string, label: string][] }) {
  return (
    <nav className="lg-toc" aria-label="Sommaire">
      <p className="lg-toc-title">Sommaire</p>
      <ol>
        {sections.map(([id, label]) => (
          <li key={id}>
            <a
              href={`#${id}`}
              onClick={(e) => {
                e.preventDefault()
                document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                history.replaceState(null, '', `#${id}`)
              }}
            >
              {label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** Titre de section numéroté et ancré, aligné sur l'ordre du sommaire. */
function H({ sections, id }: { sections: [string, string][]; id: string }) {
  const i = sections.findIndex(([k]) => k === id)
  return <h2 id={id}>{i + 1}. {sections[i][1]}</h2>
}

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

const PRIVACY: [string, string][] = [
  ['responsable', 'Qui sommes-nous'],
  ['donnees', 'Les données que nous collectons'],
  ['google', 'Connexion avec Google'],
  ['finalites', 'Pourquoi nous utilisons vos données'],
  ['partage', 'Avec qui nous les partageons'],
  ['transferts', 'Transferts hors du Bénin'],
  ['conservation', 'Combien de temps nous les conservons'],
  ['securite', 'Comment nous les protégeons'],
  ['cookies', 'Stockage local et cookies'],
  ['droits', 'Vos droits et comment les exercer'],
  ['mineurs', 'Mineurs'],
  ['modifications', 'Modifications de cette politique'],
  ['contact', 'Nous contacter'],
]

function Confidentialite() {
  const S = PRIVACY
  return (
    <>
      <p>
        Votre confiance compte pour nous. Cette politique explique, simplement, quelles informations
        {' '}{CONTACT.name} recueille lorsque vous utilisez lunariadeco.com, ce que nous en faisons, et
        les moyens dont vous disposez pour les contrôler.
      </p>

      <Summary
        items={[
          <>Nous ne collectons que ce qui est utile pour traiter vos commandes et vos événements.</>,
          <>Nous ne vendons ni ne louons jamais vos données, et nous n'affichons aucune publicité.</>,
          <>Votre code secret Mobile Money ne passe jamais par nos serveurs : vous le saisissez uniquement sur votre téléphone.</>,
          <>Vous pouvez consulter, corriger ou supprimer vos données à tout moment en nous écrivant.</>,
        ]}
      />

      <Toc sections={S} />

      <H sections={S} id="responsable" />
      <p>
        Le site lunariadeco.com est exploité par <strong>{CONTACT.name}</strong>, boutique de décoration
        et d'organisation d'événements située à {CONTACT.address}. {CONTACT.name} est responsable du
        traitement des données personnelles décrites ici. Pour toute question : <Mail />.
      </p>

      <H sections={S} id="donnees" />
      <p><strong>Les informations que vous nous donnez</strong></p>
      <ul>
        <li><strong>Commande sans compte</strong> : votre numéro de téléphone, et votre nom si vous le souhaitez.</li>
        <li><strong>Compte client</strong> : nom, prénom, adresse email, téléphone et mot de passe. Le mot de passe est chiffré de façon irréversible : personne, pas même notre équipe, ne peut le lire.</li>
        <li><strong>Livraison</strong> : nom et téléphone de la personne à livrer, quartier, ville et point de repère.</li>
        <li><strong>Événements</strong> : type d'événement, date, lieu, budget, thème et précisions de votre demande de devis.</li>
        <li><strong>Échanges</strong> : messages envoyés par la messagerie du site et avis publiés après une commande.</li>
      </ul>
      <p><strong>Les informations générées par l'utilisation du service</strong></p>
      <ul>
        <li><strong>Commandes et paiements</strong> : articles, montants, statut, opérateur choisi, numéro utilisé pour payer et référence de la transaction.</li>
        <li><strong>Sécurité</strong> : si vous activez la double authentification, la clé liée à votre application Google Authenticator ; journaux techniques (adresse IP, date des connexions) servant à détecter les abus.</li>
      </ul>
      <p><strong>Les informations reçues de tiers</strong></p>
      <ul>
        <li><strong>Google</strong>, si vous choisissez « Continuer avec Google » (voir la section suivante).</li>
        <li><strong>SasPay</strong>, notre prestataire de paiement, qui nous confirme le résultat de chaque transaction.</li>
      </ul>
      <p>Nous ne recueillons aucune donnée bancaire, aucune pièce d'identité et aucune donnée sensible.</p>

      <H sections={S} id="google" />
      <p>
        Lorsque vous vous connectez avec Google, Google nous transmet uniquement votre <strong>nom</strong>,
        votre <strong>adresse email</strong>, votre <strong>photo de profil</strong> et un identifiant
        technique de compte. Nous n'accédons ni à vos emails, ni à vos contacts, ni à vos fichiers, ni à
        aucun autre service Google.
      </p>
      <ul>
        <li>Ces informations servent exclusivement à créer votre compte LUNARIA, à vous reconnaître lors de vos prochaines connexions et à afficher votre nom et votre photo sur votre profil.</li>
        <li>Elles ne sont jamais vendues, jamais utilisées à des fins publicitaires et jamais transmises à des tiers, sauf obligation légale.</li>
        <li>Vous pouvez retirer à tout moment l'accès de LUNARIA depuis les paramètres de votre compte Google (myaccount.google.com, rubrique « Sécurité », « Applications tierces »). Votre compte LUNARIA reste alors accessible par email et mot de passe.</li>
      </ul>
      <p>
        L'utilisation des informations reçues des API Google respecte les{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">
          règles relatives aux données utilisateur des services d'API Google
        </a>, y compris les exigences d'utilisation limitée.
      </p>

      <H sections={S} id="finalites" />
      <ul>
        <li><strong>Fournir le service</strong> : créer et gérer votre compte, préparer et livrer vos commandes, établir vos devis et réaliser vos événements.</li>
        <li><strong>Encaisser les paiements</strong> et prévenir la fraude (vérification de chaque transaction auprès du prestataire).</li>
        <li><strong>Vous tenir informé</strong> : suivi de commande, réponse à vos messages, notifications sur l'avancement de vos devis.</li>
        <li><strong>Protéger le site</strong> et ses utilisateurs contre les accès non autorisés et les abus.</li>
        <li><strong>Respecter nos obligations légales</strong>, notamment comptables et fiscales.</li>
      </ul>
      <p>
        Ces traitements reposent sur l'exécution de votre commande ou de votre demande, sur nos
        obligations légales et, pour la sécurité du site, sur notre intérêt légitime. Nous ne faisons
        aucun profilage publicitaire et ne prenons aucune décision automatisée à votre sujet.
      </p>

      <H sections={S} id="partage" />
      <p>
        Vos données sont traitées par l'équipe LUNARIA, uniquement pour les besoins de vos demandes. Nous
        faisons appel à des prestataires techniques qui agissent pour notre compte, selon nos
        instructions, et n'ont pas le droit de les utiliser à d'autres fins :
      </p>
      <ul>
        <li><strong>SasPay</strong> : traitement des paiements Mobile Money (MTN MoMo, Moov Money, Celtiis Cash).</li>
        <li><strong>Vercel</strong> : hébergement du site web.</li>
        <li><strong>Railway</strong> : hébergement du serveur applicatif.</li>
        <li><strong>MongoDB Atlas</strong> : hébergement de la base de données.</li>
        <li><strong>Cloudinary</strong> : stockage des images.</li>
        <li><strong>Google</strong> : connexion avec un compte Google et carte de la page Contact.</li>
      </ul>
      <p>
        Nous pouvons enfin communiquer des données aux autorités lorsque la loi l'exige. Nous ne vendons,
        ne louons et n'échangeons jamais vos données avec des annonceurs ou des partenaires commerciaux.
      </p>

      <H sections={S} id="transferts" />
      <p>
        Certains de nos prestataires (hébergement, base de données, images, connexion Google) stockent
        les données sur des serveurs situés hors du Bénin, notamment aux États-Unis et dans l'Union
        européenne. Nous les choisissons parmi des acteurs reconnus qui appliquent des garanties de
        sécurité et de confidentialité élevées, conformément au Code du numérique en République du Bénin.
      </p>

      <H sections={S} id="conservation" />
      <ul>
        <li><strong>Compte client</strong> : tant que votre compte existe. Vous pouvez en demander la suppression à tout moment.</li>
        <li><strong>Compte provisoire</strong> (commande sans compte) n'ayant abouti à aucune commande : supprimé automatiquement après 30 jours.</li>
        <li><strong>Commandes non payées</strong> en ligne : annulées après 2 heures.</li>
        <li><strong>Pièces liées aux ventes</strong> (commandes payées, factures, paiements) : 10 ans, durée imposée par le droit comptable OHADA, puis supprimées.</li>
        <li><strong>Journaux techniques</strong> : quelques semaines, le temps nécessaire à la sécurité du service.</li>
      </ul>

      <H sections={S} id="securite" />
      <ul>
        <li>Toutes les communications avec le site sont chiffrées (HTTPS).</li>
        <li>Les mots de passe sont chiffrés de façon irréversible ; les accès à l'administration sont réservés à l'équipe et protégés.</li>
        <li>Chaque paiement est vérifié directement auprès de SasPay avant d'être pris en compte.</li>
        <li>Vous pouvez renforcer la protection de votre compte par une double authentification depuis votre profil.</li>
      </ul>
      <p>
        Aucun système n'est infaillible : si un incident devait affecter vos données, nous vous en
        informerions dans les meilleurs délais, ainsi que l'autorité compétente lorsque la loi le prévoit.
      </p>

      <H sections={S} id="cookies" />
      <p>
        Le site enregistre dans votre navigateur uniquement ce qui est nécessaire à son fonctionnement :
        votre session de connexion, votre panier et quelques préférences d'affichage. Nous n'utilisons
        <strong> aucun cookie publicitaire</strong> et aucun outil de mesure d'audience. La carte Google
        Maps de la page Contact et le bouton « Continuer avec Google » peuvent déposer leurs propres
        cookies, régis par la politique de confidentialité de Google.
      </p>

      <H sections={S} id="droits" />
      <p>Conformément au Code du numérique en République du Bénin, vous pouvez à tout moment :</p>
      <ul>
        <li><strong>accéder</strong> à vos données et en obtenir une copie ;</li>
        <li><strong>les rectifier</strong> si elles sont inexactes ou incomplètes ;</li>
        <li><strong>demander leur suppression</strong>, y compris celle de votre compte ;</li>
        <li><strong>vous opposer</strong> à certains traitements ou en demander la limitation.</li>
      </ul>
      <p>
        La plupart de vos informations se modifient directement depuis votre profil. Pour toute autre
        demande, écrivez-nous à <Mail /> depuis l'adresse ou le numéro associé à votre compte : nous
        répondons dans un délai d'un mois au plus. La suppression d'un compte efface vos données
        personnelles, à l'exception des pièces de vente que la loi nous oblige à conserver.
      </p>
      <p>
        Si vous estimez que vos droits ne sont pas respectés, vous pouvez saisir l'Autorité de
        Protection des Données à caractère Personnel du Bénin (APDP).
      </p>

      <H sections={S} id="mineurs" />
      <p>
        Le site s'adresse aux personnes majeures. Nous ne collectons pas sciemment de données concernant
        des mineurs ; si vous pensez qu'un mineur nous a transmis des informations, contactez-nous et
        nous les supprimerons.
      </p>

      <H sections={S} id="modifications" />
      <p>
        Nous pouvons faire évoluer cette politique, par exemple lors de l'ajout d'une fonctionnalité. La
        date de dernière mise à jour figure en haut de la page. En cas de changement important, nous vous
        en informerons sur le site avant son entrée en vigueur.
      </p>

      <H sections={S} id="contact" />
      <p>
        Pour toute question sur vos données : <Mail />, la messagerie du site ou par téléphone au{' '}
        {CONTACT.phones[0]}.
      </p>
    </>
  )
}

const TERMS: [string, string][] = [
  ['objet', 'Objet et acceptation'],
  ['site', 'Utilisation du site'],
  ['compte', 'Compte client'],
  ['produits', 'Produits et prix'],
  ['commande', 'Commande'],
  ['paiement', 'Paiement'],
  ['livraison', 'Livraison et retrait'],
  ['evenements', "Prestations de décoration d'événements"],
  ['annulation', 'Modification et annulation'],
  ['reclamations', 'Réclamations, retours et remboursements'],
  ['avis', 'Avis clients'],
  ['responsabilite', 'Responsabilité et force majeure'],
  ['propriete', 'Propriété intellectuelle'],
  ['donnees', 'Données personnelles'],
  ['evolution', 'Modification des conditions'],
  ['droit', 'Droit applicable et litiges'],
]

function Cgv() {
  const S = TERMS
  return (
    <>
      <p>
        Bienvenue sur lunariadeco.com. Ces conditions encadrent l'utilisation du site et toute commande
        de produits ou de prestations de décoration passée auprès de {CONTACT.name}. Nous les avons
        voulues claires : prenez quelques minutes pour les lire.
      </p>

      <Summary
        items={[
          <>Vous pouvez commander sans créer de compte : votre numéro de téléphone suffit.</>,
          <>Les prix sont en francs CFA ; le montant total, livraison comprise, est affiché avant le paiement. Pour un paiement Mobile Money, les frais de transaction sont à la charge du client.</>,
          <>Une commande à payer en ligne qui n'est pas réglée sous 2 heures est annulée automatiquement.</>,
          <>Pour un événement, un acompte de 30 % réserve votre date après acceptation du devis.</>,
          <>Un problème avec votre commande ? Contactez-nous : nous trouvons une solution avec vous.</>,
        ]}
      />

      <Toc sections={S} />

      <H sections={S} id="objet" />
      <p>
        Les présentes conditions générales d'utilisation et de vente s'appliquent à toute personne qui
        navigue sur le site ou y passe commande. Le fait de créer un compte, de commander ou de demander
        un devis vaut acceptation de la version en vigueur à cette date. Elles prévalent sur tout autre
        document, sauf accord écrit particulier (par exemple un devis signé).
      </p>

      <H sections={S} id="site" />
      <p>L'accès au site est libre et gratuit. En l'utilisant, vous vous engagez à :</p>
      <ul>
        <li>fournir des informations exactes, notamment pour la livraison et le paiement ;</li>
        <li>ne pas tenter d'accéder sans autorisation aux comptes d'autres utilisateurs ou à l'administration du site ;</li>
        <li>ne pas perturber son fonctionnement (envois automatisés, tentatives d'intrusion, contenus malveillants) ;</li>
        <li>rester courtois dans la messagerie et les avis.</li>
      </ul>
      <p>
        Nous pouvons suspendre l'accès d'un utilisateur qui ne respecte pas ces règles. Le site peut être
        momentanément indisponible pour maintenance ; nous faisons notre possible pour limiter ces
        interruptions.
      </p>

      <H sections={S} id="compte" />
      <ul>
        <li><strong>Sans compte</strong> : vous commandez avec votre seul numéro de téléphone. Un compte provisoire est ouvert sur l'appareil utilisé pour suivre votre commande.</li>
        <li><strong>Avec un compte</strong> : créé par email et mot de passe, ou en un clic avec votre compte Google. Vous retrouvez vos commandes, vos devis et vos messages sur tous vos appareils.</li>
        <li>Un compte provisoire peut être finalisé à tout moment, depuis votre profil, pour devenir un compte complet.</li>
        <li>Le paiement en espèces et les codes promo sont réservés aux comptes complets.</li>
      </ul>
      <p>
        Vous êtes responsable de la confidentialité de vos identifiants et de l'activité de votre compte.
        Nous vous recommandons d'activer la double authentification depuis votre profil.
      </p>

      <H sections={S} id="produits" />
      <ul>
        <li>Les prix sont indiqués en francs CFA (FCFA), toutes taxes comprises.</li>
        <li>Le prix applicable est celui affiché au moment de la validation de la commande ; il est recalculé et vérifié par nos serveurs. Les frais de livraison s'ajoutent selon votre quartier et sont affichés avant le paiement.</li>
        <li>Les produits sont proposés dans la limite des stocks disponibles. Les ballons sont vendus à la douzaine, dans les couleurs disponibles au moment de la commande.</li>
        <li>Les photographies sont aussi fidèles que possible ; de légères différences de teinte peuvent exister selon l'écran utilisé.</li>
      </ul>

      <H sections={S} id="commande" />
      <p>
        Vous choisissez vos articles, votre mode de livraison ou de retrait, puis votre moyen de
        paiement. La commande est enregistrée dès sa validation et vous en suivez l'état en temps réel
        depuis « Mes commandes ».
      </p>
      <p>
        Une commande à payer en ligne qui n'est pas réglée dans les 2 heures est annulée
        automatiquement : les articles réservés sont remis en vente et le code promo éventuel redevient
        utilisable. Vous pouvez la repasser à tout moment.
      </p>
      <p>
        Nous pouvons refuser ou annuler une commande en cas d'erreur manifeste de prix, de rupture de
        stock ou de suspicion de fraude ; vous en êtes alors informé et tout montant payé vous est
        intégralement remboursé.
      </p>

      <H sections={S} id="paiement" />
      <ul>
        <li><strong>En ligne</strong> : par Mobile Money (MTN MoMo, Moov Money ou Celtiis Cash), via notre prestataire sécurisé SasPay. Vous recevez une demande de paiement sur votre téléphone et la validez avec votre code secret ; la commande est confirmée dès que le paiement est validé. Les frais de transaction Mobile Money sont à la charge du client : ils s'ajoutent au montant de la commande et le total débité s'affiche sur votre téléphone avant validation.</li>
        <li><strong>En espèces</strong> (comptes complets) : au retrait en boutique ou à la livraison. La commande est considérée comme payée dès l'encaissement confirmé par notre équipe.</li>
      </ul>
      <p>
        Votre code secret Mobile Money est saisi uniquement sur votre téléphone, chez votre opérateur : ni SasPay ni LUNARIA n'y ont accès.
      </p>

      <H sections={S} id="livraison" />
      <ul>
        <li>Nous livrons à Cotonou et ses environs, et à Parakou sur demande.</li>
        <li>Les frais de livraison dépendent de votre quartier et sont affichés avant le paiement.</li>
        <li>Le retrait en boutique, à {CONTACT.address}, est gratuit.</li>
        <li>Les délais sont communiqués à titre indicatif ; nous vous prévenons en cas de retard.</li>
        <li>Merci d'indiquer un point de repère précis et un numéro joignable : si le livreur ne parvient pas à vous joindre, une nouvelle livraison peut être facturée.</li>
      </ul>

      <H sections={S} id="evenements" />
      <ul>
        <li>Votre demande (type d'événement, thème, date, lieu, budget) donne lieu à un devis personnalisé, gratuit et sans engagement.</li>
        <li>Votre demande reste modifiable tant qu'aucun devis ne vous a été envoyé.</li>
        <li>Après acceptation du devis, un <strong>acompte de 30 %</strong> réserve votre date. Le solde est réglé au plus tard à l'issue de la prestation, en ligne ou en espèces.</li>
        <li>La pose et le démontage sont assurés par notre équipe. Le matériel de décoration fourni pour l'événement reste notre propriété, sauf mention contraire au devis ; il doit nous être restitué en bon état.</li>
        <li>Merci de nous garantir l'accès au lieu aux horaires convenus : un retard d'accès peut réduire le temps de mise en place.</li>
      </ul>

      <H sections={S} id="annulation" />
      <p>
        Une commande peut être modifiée ou annulée tant que sa préparation n'a pas commencé, depuis votre
        compte ou en nous contactant. Si elle a déjà été payée en ligne, le montant vous est remboursé
        sur le moyen de paiement utilisé.
      </p>
      <p>
        Pour un événement, les conditions applicables à l'acompte en cas d'annulation ou de report sont
        convenues avec vous lors de l'acceptation du devis.
      </p>

      <H sections={S} id="reclamations" />
      <p>
        Vérifiez votre commande à la réception. En cas d'article manquant, endommagé ou non conforme,
        contactez-nous dans les meilleurs délais, idéalement le jour même, par la messagerie du site, par
        email (<Mail />) ou au {CONTACT.phones[0]}, avec une photo si possible.
      </p>
      <p>
        Nous examinons chaque demande et proposons, selon le cas, un échange, un avoir ou un
        remboursement. Les articles personnalisés, les ballons gonflés et les compositions réalisées à
        votre demande ne peuvent être repris, sauf défaut constaté.
      </p>

      <H sections={S} id="avis" />
      <p>
        Seuls les clients ayant reçu leur commande peuvent publier un avis. Les avis sont modérés avant
        publication : les contenus injurieux, diffamatoires ou sans rapport avec la commande sont
        refusés. En publiant un avis, vous nous autorisez à l'afficher sur le site.
      </p>

      <H sections={S} id="responsabilite" />
      <p>
        Nous mettons tout en œuvre pour exécuter vos commandes et prestations avec soin. Notre
        responsabilité ne saurait être engagée en cas de mauvaise utilisation des produits, d'informations
        inexactes fournies lors de la commande, ou d'événement de force majeure (intempéries, coupure
        générale, troubles, décision administrative…) empêchant l'exécution. Dans ce cas, nous vous
        proposons un report ou le remboursement des sommes versées pour la partie non exécutée.
      </p>
      <p>
        Les liens vers des sites tiers (réseaux sociaux, Google Maps, WhatsApp) sont fournis pour votre
        commodité ; leur contenu relève de leurs éditeurs.
      </p>

      <H sections={S} id="propriete" />
      <p>
        Le nom LUNARIA, le logo, les textes, les photographies de nos réalisations et l'ensemble des
        éléments du site sont la propriété de {CONTACT.name}, sauf mention contraire. Toute
        reproduction ou réutilisation, totale ou partielle, sans autorisation écrite préalable est
        interdite. Nous pouvons photographier nos décorations pour présenter notre travail, sans faire
        apparaître vos invités ni d'informations personnelles sans votre accord.
      </p>

      <H sections={S} id="donnees" />
      <p>
        Le traitement de vos données personnelles est décrit dans notre{' '}
        <Link to="/confidentialite">politique de confidentialité</Link>.
      </p>

      <H sections={S} id="evolution" />
      <p>
        Nous pouvons faire évoluer ces conditions. La version applicable à une commande est celle en
        vigueur au jour de sa validation. La date de dernière mise à jour figure en haut de la page.
      </p>

      <H sections={S} id="droit" />
      <p>
        Les présentes conditions sont soumises au droit béninois, notamment à la loi n° 2017-20 portant
        Code du numérique en République du Bénin. En cas de différend, nous privilégions toujours une
        solution amiable : contactez-nous d'abord. À défaut d'accord, les juridictions compétentes de
        Cotonou pourront être saisies.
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
