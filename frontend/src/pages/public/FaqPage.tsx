import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import { CONTACT } from '@/utils/contact'
import Seo from '@/components/seo/Seo'

// Sélection resserrée des questions vraiment fréquentes (réponses concises).
// Reflète le fonctionnement réel du site sans surcharger la page.
const FAQ: [string, string][] = [
  ['Quels moyens de paiement acceptez-vous ?', 'Le paiement en ligne est sécurisé (SasPay) et accepte MTN MoMo, Moov Money et Celtiis Cash : vous choisissez votre opérateur, saisissez votre numéro et confirmez sur votre téléphone. Les frais de transaction Mobile Money sont à votre charge et s\'ajoutent au montant ; le total exact s\'affiche sur votre téléphone avant validation. Avec un compte client, le règlement en espèces est aussi possible, au retrait en boutique ou à la livraison.'],
  ['Dans quelles zones livrez-vous ?', 'À Cotonou et ses environs (Calavi, Akpakpa, Fidjrossè, Vèdoko…) et à Parakou sur demande. Les frais de livraison se calculent automatiquement selon votre quartier, et s’affichent avant paiement. Le retrait en boutique est gratuit.'],
  ['Proposez-vous des décorations sur mesure ?', 'Oui, c’est notre cœur de métier. Depuis « Mes événements », décrivez votre thème, date, lieu et budget : nous vous envoyons un devis personnalisé, généralement sous 48 h. Un acompte de 30 % réserve ensuite votre date.'],
  ['La pose et le démontage sont-ils inclus ?', 'Oui pour les prestations de décoration : notre équipe installe entièrement le décor avant votre événement, puis revient assurer le démontage et le retrait du matériel.'],
  ['Combien de temps à l’avance réserver ?', 'Idéalement 1 à 2 semaines avant l’événement pour les grandes prestations. Pour une demande urgente, contactez-nous : nous faisons notre maximum.'],
  ['Puis-je modifier ou annuler ma commande ?', 'Oui, tant que la préparation n’est pas trop avancée : depuis votre compte ou en nous écrivant sur WhatsApp. Pour un événement, la demande reste modifiable tant qu’aucun acompte n’a été réglé.'],
]

// Données structurées FAQ (schema.org) → résultats enrichis Google.
const FAQ_JSONLD = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map(([q, a]) => ({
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

      {/* Accordéons */}
      <div className="bg-ivory section">
        <div className="container-tight">
          <div className="lun-faq">
            {FAQ.map(([q, a], i) => (
              <div key={q} className={`lun-faq-item ${open === i ? 'is-open' : ''}`}>
                <button className="lun-faq-q" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                  <span>{q}</span>
                  <Icon name="chevd" size={18} color="var(--coral)" />
                </button>
                {open === i && <p className="lun-faq-a">{a}</p>}
              </div>
            ))}
          </div>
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
