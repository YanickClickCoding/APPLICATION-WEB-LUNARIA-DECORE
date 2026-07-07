import { useNavigate } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import { SERVICES } from '@/utils/images'
import Seo from '@/components/seo/Seo'

const VALUES: [string, string, string][] = [
  ['spark', 'Le souci du détail', 'Chaque bougie, chaque fleur, chaque lumière est placée avec soin. Le diable — et la magie — sont dans les détails.'],
  ['heart', 'L’émotion d’abord', 'Nous ne vendons pas des objets, nous créons des souvenirs. Votre émotion le jour J est notre vraie réussite.'],
  ['truck', 'Clé en main', 'Conception, livraison, installation et démontage. Vous profitez de votre événement, nous gérons le reste.'],
  ['shield', 'La confiance', 'Devis transparent, paiement Mobile Money sécurisé, équipe à votre écoute du premier message au jour J.'],
]

const STATS: [string, string][] = [
  ['2019', 'année de création'],
  ['1 200+', 'événements décorés'],
  ['4.9/5', 'satisfaction client'],
  ['100%', 'à Cotonou & alentours'],
]

export default function AboutPage() {
  const navigate = useNavigate()

  return (
    <div>
      <Seo
        title="À propos"
        description="LUNARIA, votre spécialiste de la décoration d'événements à Cotonou. Notre histoire, notre équipe et notre savoir-faire."
        path="/a-propos"
      />
      {/* Hero */}
      <div className="lun-gal-hero">
        <div className="glow" style={{ bottom: -120, left: -80, width: 460, height: 460, background: 'radial-gradient(circle, rgba(255,45,142,.20), transparent 62%)' }} />
        <div className="container lun-gal-hero-inner">
          <div className="eyebrow" style={{ color: 'var(--gold-bright)' }}>Qui sommes-nous</div>
          <h1 className="display lun-gal-h1">L’art de sublimer vos moments</h1>
          <p className="lun-gal-sub">
            LUNARIA Décoration imagine, livre et installe des décorations romantiques et festives à Cotonou. Notre mission&nbsp;: transformer vos événements en souvenirs inoubliables.
          </p>
        </div>
      </div>

      {/* Notre histoire */}
      <div className="bg-ivory section">
        <div className="container lun-about-story">
          <div className="lun-about-story-img"><img src={SERVICES.chambreRomantique} alt="Une réalisation LUNARIA" /></div>
          <div className="lun-about-story-copy">
            <div className="eyebrow">Notre histoire</div>
            <h2 className="display sec-title">Née d’une passion pour la beauté des instants</h2>
            <p className="lead" style={{ marginTop: 18 }}>
              Tout a commencé par une conviction simple&nbsp;: un moment bien décoré reste gravé pour toujours. Depuis 2019, nous accompagnons les familles et les couples du Bénin pour donner vie à leurs plus belles célébrations.
            </p>
            <p className="lead" style={{ marginTop: 14 }}>
              Mariages, anniversaires, baptêmes, chambres romantiques&nbsp;: chaque projet est unique, et nous le traitons comme tel — avec créativité, rigueur et une vraie écoute.
            </p>
            <button onClick={() => navigate('/galerie')} className="btn btn-ghost btn-lg" style={{ marginTop: 26 }}>
              Voir nos réalisations <Icon name="arrowsm" size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Chiffres */}
      <div className="bg-ivory-2 section-sm">
        <div className="container lun-about-stats">
          {STATS.map(([n, l]) => (
            <div key={l} className="lun-about-stat">
              <div className="display lun-about-stat-num">{n}</div>
              <div className="lun-about-stat-lbl">{l}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Valeurs */}
      <div className="bg-ivory section">
        <div className="container">
          <div className="sec-head-center">
            <div className="eyebrow">Ce qui nous guide</div>
            <h2 className="display sec-title">Nos valeurs</h2>
          </div>
          <div className="grid grid-4 lun-about-values">
            {VALUES.map(([ic, t, d], i) => (
              <div key={t} className="lun-value-card">
                <span className="lun-value-ico"><Icon name={ic} size={24} color="#fff" /></span>
                <span className="lun-value-idx">0{i + 1}</span>
                <div className="serif lun-value-title">{t}</div>
                <p className="lun-value-desc">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* CTA */}
      <div className="bg-coral lun-cta">
        <h2 className="display lun-cta-title">Parlons de votre prochain événement</h2>
        <div className="lun-cta-actions">
          <button onClick={() => navigate('/compte/planification')} className="btn btn-lg" style={{ background: '#fff', color: 'var(--coral)' }}>Demander un devis</button>
          <button onClick={() => navigate('/catalogue')} className="btn btn-lg btn-glass">Parcourir la boutique</button>
        </div>
      </div>
    </div>
  )
}
