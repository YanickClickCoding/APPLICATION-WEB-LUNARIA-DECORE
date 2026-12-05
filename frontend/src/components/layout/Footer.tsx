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

// Deux colonnes de navigation courtes plutôt qu'une longue liste.
const SHOP_LINKS: { label: string; to: string }[] = [
  { label: 'Accueil', to: '/' },
  { label: 'Boutique', to: '/catalogue' },
  { label: 'Nos décorations', to: '/services' },
  { label: 'Réalisations', to: '/galerie' },
  { label: 'Blog', to: '/blog' },
]
const HELP_LINKS: { label: string; to: string }[] = [
  { label: 'Demander un devis', to: '/compte/planification' },
  { label: 'Notre histoire', to: '/a-propos' },
  { label: 'FAQ / Aide', to: '/faq' },
  { label: 'Contact', to: '/contact' },
]

const LEGAL_LINKS: { label: string; to: string }[] = [
  { label: 'Mentions légales', to: '/mentions-legales' },
  { label: 'Confidentialité', to: '/confidentialite' },
  { label: 'Conditions générales', to: '/cgv' },
]

export default function Footer() {
  return (
    <footer className="lun-footer">
      <div className="lun-footer-top">
        {/* Marque : logo, promesse, réseaux et contact WhatsApp direct */}
        <div className="lun-footer-about">
          <Logo color="#fff" mark="var(--gold-bright)" />
          <p className="lun-footer-desc">
            L'art de sublimer vos moments. Décorations romantiques et festives, livrées et installées à Cotonou.
          </p>
          <div className="lun-footer-socials">
            {SOCIALS.map((s) => (
              <a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer" className="lun-footer-soc" aria-label={s.label} title={s.label}>
                <SocialIcon name={s.name} size={18} color="currentColor" sw={1.7} />
              </a>
            ))}
          </div>
        </div>

        <nav aria-label="La boutique">
          <div className="lun-footer-h">La boutique</div>
          <div className="lun-footer-links">
            {SHOP_LINKS.map((l) => <Link key={l.to} to={l.to} className="lun-footer-link">{l.label}</Link>)}
          </div>
        </nav>

        <nav aria-label="Besoin d'aide">
          <div className="lun-footer-h">Besoin d'aide</div>
          <div className="lun-footer-links">
            {HELP_LINKS.map((l) => <Link key={l.to} to={l.to} className="lun-footer-link">{l.label}</Link>)}
          </div>
        </nav>

        {/* Coordonnées : une ligne par moyen de contact, icône dans une pastille */}
        <div>
          <div className="lun-footer-h">Nous joindre</div>
          <ul className="lun-footer-contact">
            <li>
              <span className="lun-footer-ic" aria-hidden="true"><Icon name="phone" size={15} /></span>
              <span className="lun-footer-ct">
                {CONTACT.phones.map((phone) => (
                  <a key={phone} href={`tel:${phone.replace(/\s/g, '')}`}>{phone}</a>
                ))}
              </span>
            </li>
            <li>
              <span className="lun-footer-ic" aria-hidden="true"><Icon name="mail" size={15} /></span>
              <span className="lun-footer-ct"><a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a></span>
            </li>
            <li>
              <span className="lun-footer-ic" aria-hidden="true"><Icon name="pin" size={15} /></span>
              <span className="lun-footer-ct">
                <span>{CONTACT.address}</span>
                <a href={CONTACT.mapsShare} target="_blank" rel="noopener noreferrer" className="lun-footer-more">Voir sur Maps <Icon name="arrowsm" size={13} /></a>
              </span>
            </li>
          </ul>
          <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" className="lun-footer-wa">
            <SocialIcon name="whatsapp" size={17} color="currentColor" sw={1.8} /> Écrire sur WhatsApp
          </a>
        </div>
      </div>

      <div className="lun-footer-rule" />
      <div className="lun-footer-bottom">
        <div className="lun-footer-legal">
          <span>© {new Date().getFullYear()} LUNARIA Décoration · Cotonou, Bénin</span>
          <nav className="lun-footer-legal-links" aria-label="Informations légales">
            {LEGAL_LINKS.map((l) => <Link key={l.to} to={l.to}>{l.label}</Link>)}
          </nav>
        </div>
        <span className="lun-footer-secure">
          <Icon name="shield" size={14} /> Paiement sécurisé · MTN MoMo, Moov Money, Celtiis Cash
        </span>
      </div>
    </footer>
  )
}
