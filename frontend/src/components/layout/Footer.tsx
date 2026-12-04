import { Link } from 'react-router-dom'
import Logo from '@/components/ui/Logo'
import Icon from '@/components/ui/Icon'
import SocialIcon, { type SocialName } from '@/components/ui/SocialIcon'
import { CONTACT } from '@/utils/contact'

const SOCIALS: { name: SocialName; label: string; href: string }[] = [
  { name: 'instagram', label: 'Instagram', href: CONTACT.instagram },
  { name: 'facebook', label: 'Facebook', href: CONTACT.facebook },
  { name: 'tiktok', label: 'TikTok', href: CONTACT.tiktok },
  { name: 'whatsapp', label: 'WhatsApp', href: CONTACT.whatsapp },
]

// Liens de navigation rapides vers les pages principales.
const QUICK_LINKS: { label: string; to: string }[] = [
  { label: 'Accueil', to: '/' },
  { label: 'Boutique', to: '/catalogue' },
  { label: 'Nos décorations', to: '/services' },
  { label: 'Réalisations', to: '/galerie' },
  { label: 'Demander un devis', to: '/compte/planification' },
  { label: 'Notre histoire', to: '/a-propos' },
  { label: 'Blog', to: '/blog' },
  { label: 'FAQ / Aide', to: '/faq' },
  { label: 'Contact', to: '/contact' },
]

export default function Footer() {
  return (
    <footer className="lun-footer">
      <div className="lun-footer-top">
        {/* À propos */}
        <div className="lun-footer-about">
          <Logo color="#fff" mark="var(--gold-bright)" />
          <p className="lun-footer-desc">
            L'art de sublimer vos moments. Décorations romantiques et festives, livrées et installées à Cotonou.
          </p>
        </div>

        {/* Liens rapides */}
        <div>
          <div className="eyebrow lun-footer-h">Liens rapides</div>
          <nav className="lun-footer-links" aria-label="Liens rapides">
            {QUICK_LINKS.map((l) => (
              <Link key={l.to} to={l.to} className="lun-footer-link">{l.label}</Link>
            ))}
          </nav>
        </div>

        {/* Contact */}
        <div>
          <div className="eyebrow lun-footer-h">Contact</div>
          <div className="lun-footer-contact">
            <a href={`mailto:${CONTACT.email}`} className="lun-footer-link">Email : {CONTACT.email}</a>
            <div className="lun-footer-link" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Icon name="phone" size={16} color="var(--gold-bright)" />
              {CONTACT.phones.map((phone, i) => (
                <span key={phone} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {i > 0 && <span style={{ opacity: 0.4 }}>/</span>}
                  <a href={`tel:${phone.replace(/\s/g, '')}`} style={{ color: 'inherit', textDecoration: 'none' }}>{phone}</a>
                </span>
              ))}
            </div>
            <a href={CONTACT.mapsShare} target="_blank" rel="noopener noreferrer" className="lun-footer-link" style={{ marginBottom: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon name="pin" size={14} /> Adresse : {CONTACT.address} — voir sur Maps
            </a>
          </div>
        </div>

        {/* Suivez-nous */}
        <div>
          <div className="eyebrow lun-footer-h">Suivez-nous</div>
          <div className="lun-footer-socials">
            {SOCIALS.map((s) => (
              <a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer" className="lun-footer-soc-o" aria-label={s.label}>
                <SocialIcon name={s.name} size={24} color="currentColor" sw={1.6} />
              </a>
            ))}
          </div>
        </div>
      </div>
      <div className="lun-footer-rule" />
      <div className="lun-footer-bottom">
        <span>© {new Date().getFullYear()} LUNARIA Décoration · Cotonou, Bénin</span>
        <nav className="lun-footer-legal" aria-label="Informations légales">
          <Link to="/mentions-legales">Mentions légales</Link>
          <span aria-hidden="true">·</span>
          <Link to="/confidentialite">Confidentialité</Link>
          <span aria-hidden="true">·</span>
          <Link to="/cgv">CGV</Link>
        </nav>
      </div>
    </footer>
  )
}
