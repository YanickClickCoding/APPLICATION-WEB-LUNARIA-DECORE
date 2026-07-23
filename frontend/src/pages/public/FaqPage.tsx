import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import { CONTACT } from '@/utils/contact'
import PaymentLogos from '@/components/checkout/PaymentLogos'
import Seo from '@/components/seo/Seo'

// FAQ organisée par thèmes. Les réponses reflètent le fonctionnement réel du
// site (paiement via KKiaPay, compte requis, acompte 30 % sur devis, zones de
// livraison à frais calculés, avis sur commande livrée…).
const FAQ_SECTIONS: { title: string; items: [string, string][] }[] = [
  {
    title: 'Commande & compte',
    items: [
      ['Faut-il créer un compte pour commander ?', 'Oui. La navigation (boutique, réalisations, blog) est libre, mais un compte est nécessaire pour commander, payer, enregistrer vos favoris, discuter avec nous ou planifier un événement. La création de compte est gratuite et prend moins d’une minute.'],
      ['Comment suivre ma commande ?', 'Depuis « Mon compte › Mes commandes », vous suivez chaque étape en temps réel : confirmée, en préparation, prête, en route, puis livrée. Vous recevez aussi une notification (cloche) à chaque changement de statut.'],
      ['Puis-je modifier ou annuler ma commande ?', 'Tant que la commande n’est pas encore en préparation avancée, vous pouvez l’annuler depuis votre compte ou nous écrire via la messagerie / WhatsApp. Pour un événement planifié, la demande reste modifiable tant qu’aucun acompte n’a été réglé.'],
      ['Un reçu est-il disponible ?', 'Oui. Après une commande livrée ou un événement terminé, un reçu au format PDF est téléchargeable et partageable depuis la fiche correspondante de votre compte.'],
    ],
  },
  {
    title: 'Paiement',
    items: [
      ['Quels moyens de paiement acceptez-vous ?', 'Le paiement en ligne passe par KKiaPay, notre agrégateur sécurisé. Vous pouvez payer avec : MTN MoMo, Moov Money, Celtiis Cash, Orange Money, Mixx by Yas, Airtel Money, Wave, ainsi que par carte bancaire (Visa/Mastercard). Le paiement en espèces est aussi possible (retrait en boutique ou à la livraison).'],
      ['Le paiement est-il sécurisé ?', 'Oui, 100 %. Les transactions sont traitées et chiffrées par KKiaPay ; nous ne stockons aucune donnée bancaire. Chaque paiement est vérifié côté serveur avant validation de la commande.'],
      ['Puis-je payer pour quelqu’un au Bénin depuis l’étranger ?', 'Oui. Un proche à l’étranger (par ex. en Côte d’Ivoire) peut régler en ligne une commande ou un événement destiné à une personne au Bénin, qui sera livrée ou retirée en boutique ici. Les wallets régionaux et la carte bancaire le permettent.'],
      ['Y a-t-il un acompte pour les événements ?', 'Oui. Après acceptation du devis, un acompte de 30 % réserve votre date ; le solde se règle ensuite. Les montants sont calculés automatiquement et affichés avant tout paiement.'],
      ['Que se passe-t-il si je choisis les espèces ?', 'Votre commande est enregistrée et l’encaissement est confirmé par notre équipe au retrait en boutique ou à la livraison. Si vous préférez finalement payer en ligne, c’est possible : le système en tient compte.'],
    ],
  },
  {
    title: 'Livraison & zones',
    items: [
      ['Dans quelles zones livrez-vous ?', 'Nous livrons et installons à Cotonou et ses environs (Calavi, Akpakpa, Fidjrossè, Vèdoko…) et à Parakou sur demande. Au moment de la commande, saisissez votre quartier : les frais de livraison se calculent automatiquement selon la zone.'],
      ['Comment sont calculés les frais de livraison ?', 'Les frais dépendent de la zone de livraison et sont calculés automatiquement au checkout (base zone + distance/essence), avec un plafond raisonnable. Le montant exact s’affiche avant paiement — aucune surprise.'],
      ['Puis-je retirer ma commande en boutique ?', 'Oui. Choisissez « Retrait en boutique » à la commande (frais de livraison à 0 F). Notre boutique est à Vèdoko, Cotonou, en face du CEG Vèdoko.'],
      ['La pose et le démontage sont-ils inclus ?', 'Pour les prestations de décoration, oui : notre équipe installe entièrement le décor avant votre événement, puis revient assurer le démontage et le retrait du matériel.'],
    ],
  },
  {
    title: 'Événements & décoration sur mesure',
    items: [
      ['Comment demander une décoration sur mesure ?', 'Depuis « Mon compte › Mes événements », décrivez votre type d’événement, la date, le lieu, le nombre d’invités, votre budget et votre thème. Nous vous envoyons un devis personnalisé, généralement sous 48 h.'],
      ['Combien de temps à l’avance réserver ?', 'Idéalement 1 à 2 semaines avant l’événement pour les grandes prestations. Pour une demande urgente, contactez-nous : nous faisons notre maximum.'],
      ['Comment se passe le devis ?', 'Après votre demande, nous proposons un devis dans votre espace. Vous l’acceptez (ou le refusez) en un clic. Une fois accepté, l’acompte de 30 % réserve la date et lance la préparation. Vous pouvez échanger avec nous à tout moment via la Discussion liée à l’événement.'],
      ['Quels types d’événements décorez-vous ?', 'Mariages, anniversaires, Saint-Valentin, baby showers, baptêmes, demandes en mariage, cérémonies… Découvrez nos réalisations dans la Galerie pour vous inspirer.'],
    ],
  },
  {
    title: 'Boutique & produits',
    items: [
      ['Que vend la boutique ?', 'Des articles de fête et de décoration : ballons (latex, cœurs, chiffres, guirlandes « love » / « I love you »), roses éternelles, pétales, bougies, coffrets cadeaux, sacs et emballages, accessoires d’anniversaire, et bien plus.'],
      ['Comment fonctionnent les ballons vendus par couleur ?', 'Certains ballons (type « douzaine ») se composent en choisissant vos couleurs et les quantités par couleur, dans la limite du stock disponible. Le total se met à jour automatiquement.'],
      ['Puis-je laisser un avis ?', 'Oui, après réception d’une commande livrée (achat vérifié). Votre avis est ensuite modéré puis publié ; la note apparaît sur la fiche du produit.'],
    ],
  },
  {
    title: 'Compte & sécurité',
    items: [
      ['Comment protéger mon compte ?', 'Vous pouvez activer la double authentification (2FA) via Google Authenticator, gratuite. Elle ajoute un code à usage unique à la connexion pour sécuriser votre compte.'],
      ['J’ai oublié mon mot de passe, que faire ?', 'Si la 2FA (Google Authenticator) est activée, vous pouvez réinitialiser votre mot de passe vous-même grâce à votre application d’authentification. Sinon, contactez-nous pour être assisté.'],
      ['Puis-je ajouter une photo de profil ?', 'Oui, depuis « Mon compte › Profil ». Votre photo se synchronise sur tous vos appareils connectés au même compte.'],
    ],
  },
]

// Données structurées FAQ (schema.org) → éligibilité aux résultats enrichis
// Google. Construites à partir de toutes les questions/réponses.
const FAQ_JSONLD = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ_SECTIONS.flatMap((s) => s.items).map(([q, a]) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: a },
  })),
}

export default function FaqPage() {
  const navigate = useNavigate()
  const [open, setOpen] = useState<number | null>(0)

  return (
    <div>
      <Seo
        title="Questions fréquentes"
        description="Réponses aux questions fréquentes sur les décorations, la livraison, l'installation et les paiements chez LUNARIA Cotonou."
        path="/faq"
      />
      {/* Résultats enrichis FAQ pour Google */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(FAQ_JSONLD) }} />
      {/* Hero */}
      <div className="lun-gal-hero">
        <div className="glow" style={{ bottom: -120, left: -80, width: 460, height: 460, background: 'radial-gradient(circle, rgba(255,45,142,.20), transparent 62%)' }} />
        <div className="container lun-gal-hero-inner">
          <div className="eyebrow" style={{ color: 'var(--gold-bright)' }}>Livraison · Paiement · Pratique</div>
          <h1 className="display lun-gal-h1">FAQ &amp; Aide</h1>
          <p className="lun-gal-sub">
            Les réponses aux questions les plus fréquentes. Vous ne trouvez pas ? Écrivez-nous, on adore aider.
          </p>
        </div>
      </div>

      {/* Moyens de paiement — bandeau visuel (les 7 wallets + carte) */}
      <div className="bg-ivory section" style={{ paddingBottom: 0 }}>
        <div className="container-tight" style={{ textAlign: 'center' }}>
          <div className="eyebrow" style={{ color: 'var(--coral)', marginBottom: 8 }}>Moyens de paiement acceptés</div>
          <p style={{ color: 'var(--muted)', fontSize: 14.5, maxWidth: 560, margin: '0 auto 18px' }}>
            Payez en toute sécurité avec le mobile money, la carte bancaire ou en espèces.
          </p>
          <div style={{ maxWidth: 520, margin: '0 auto' }}>
            <PaymentLogos framed />
          </div>
        </div>
      </div>

      {/* Accordéons groupés par thème */}
      <div className="bg-ivory section">
        <div className="container-tight">
          {(() => {
            // Index global continu pour piloter l'ouverture d'un seul panneau.
            let idx = -1
            return FAQ_SECTIONS.map((sec) => (
              <div key={sec.title} style={{ marginBottom: 30 }}>
                <h2 className="serif" style={{ fontSize: 20, fontWeight: 600, color: 'var(--ink)', margin: '0 0 12px' }}>{sec.title}</h2>
                <div className="lun-faq">
                  {sec.items.map(([q, a]) => {
                    idx += 1
                    const i = idx
                    return (
                      <div key={q} className={`lun-faq-item ${open === i ? 'is-open' : ''}`}>
                        <button className="lun-faq-q" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                          <span>{q}</span>
                          <Icon name="chevd" size={18} color="var(--coral)" />
                        </button>
                        {open === i && <p className="lun-faq-a">{a}</p>}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))
          })()}
        </div>
      </div>

      {/* CTA */}
      <div className="bg-coral lun-cta">
        <h2 className="display lun-cta-title">Une autre question&nbsp;?</h2>
        <div className="lun-cta-actions">
          <button onClick={() => navigate('/contact')} className="btn btn-lg" style={{ background: '#fff', color: 'var(--coral)' }}>Nous contacter</button>
          <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" className="btn btn-lg btn-glass">Écrire sur WhatsApp</a>
        </div>
      </div>
    </div>
  )
}
