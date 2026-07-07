import { Link } from 'react-router-dom'

interface LogoProps {
  /** Conservés pour compatibilité d'appel — non utilisés avec le logo image. */
  color?: string
  mark?: string
  size?: number
  to?: string
}

/** Logo LUNARIA original (ballons + texte manuscrit), fond transparent. */
export default function Logo({ size = 22, to = '/' }: LogoProps) {
  return (
    <Link to={to} className="lun-logo" aria-label="LUNARIA — Accueil"
      style={{ display: 'flex', alignItems: 'center', textDecoration: 'none' }}>
      {/* WebP (~21 Ko) d'abord, PNG optimisé en secours pour vieux navigateurs. */}
      <picture>
        <source srcSet="/logo.webp" type="image/webp" />
        <img src="/logo.opt.png" alt="LUNARIA" className="lun-logo-img"
          style={{ height: size * 3.4, width: 'auto', display: 'block' }} />
      </picture>
    </Link>
  )
}
