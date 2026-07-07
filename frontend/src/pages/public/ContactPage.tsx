import { useNavigate } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import { CONTACT } from '@/utils/contact'
import Seo from '@/components/seo/Seo'

export default function ContactPage() {
  const navigate = useNavigate()

  return (
    <div>
      <Seo
        title="Contact"
        description="Contactez LUNARIA Décoration à Cotonou pour vos projets de décoration d'événements. Devis, questions et rendez-vous."
        path="/contact"
      />
      {/* Hero */}
      <div className="lun-gal-hero">
        <div className="glow" style={{ bottom: -120, left: -80, width: 460, height: 460, background: 'radial-gradient(circle, rgba(255,45,142,.20), transparent 62%)' }} />
        <div className="container lun-gal-hero-inner">
          <div className="eyebrow" style={{ color: 'var(--gold-bright)' }}>Parlons de votre événement</div>
          <h1 className="display lun-gal-h1">Contact</h1>
          <p className="lun-gal-sub">
            Une question, un projet ? Notre équipe vous répond rapidement, du premier message au jour&nbsp;J.
          </p>
        </div>
      </div>

      {/* Coordonnées + carte */}
      <div className="bg-ivory section">
        <div className="container">
          <div className="lun-contact-cta-row" style={{ marginBottom: 28 }}>
            <button onClick={() => navigate('/compte/planification')} className="btn btn-primary">
              Demander un devis <Icon name="arrow" size={16} color="#fff" />
            </button>
            <button onClick={() => navigate('/compte/messages')} className="btn btn-ghost btn-sm">
              Nous envoyer un message
            </button>
          </div>

          {/* Carte — coordonnées complètes désormais dans le footer */}
          <div className="lun-contact-map lun-contact-map-full">
            <iframe
              src={CONTACT.mapsEmbed}
              title="Localisation LUNARIA Décoration"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
          </div>
        </div>
      </div>

      {/* CTA */}
      <div className="bg-coral lun-cta">
        <h2 className="display lun-cta-title">Votre prochain souvenir commence ici</h2>
        <div className="lun-cta-actions">
          <button onClick={() => navigate('/catalogue')} className="btn btn-lg" style={{ background: '#fff', color: 'var(--coral)' }}>Parcourir la boutique</button>
          <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" className="btn btn-lg btn-glass">Écrire sur WhatsApp</a>
        </div>
      </div>
    </div>
  )
}
