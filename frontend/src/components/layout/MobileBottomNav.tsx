import { NavLink, useLocation } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import { useCartStore } from '@/stores/useCartStore'
import { useAuthStore } from '@/stores/useAuthStore'

interface Tab {
  to: string
  label: string
  icon: string
  /** true = actif aussi sur les sous-routes (ex: /compte/...) */
  matchPrefix?: boolean
}

const TABS: Tab[] = [
  { to: '/', label: 'Accueil', icon: 'home' },
  { to: '/catalogue', label: 'Boutique', icon: 'box' },
  { to: '/panier', label: 'Panier', icon: 'cart' },
  { to: '/compte', label: 'Compte', icon: 'user', matchPrefix: true },
]

/**
 * Barre de navigation basse façon application mobile.
 * Affichée uniquement sur mobile (voir .lun-bottomnav dans pages.css) et jamais
 * sur l'espace admin (l'admin a son propre layout).
 */
export default function MobileBottomNav() {
  const { pathname } = useLocation()
  const itemCount = useCartStore((s) => s.itemCount)
  const { isAuthenticated, user } = useAuthStore()

  // On masque la bottom nav côté admin (layout dédié).
  if (user?.role === 'ADMIN') return null

  const isActive = (t: Tab) =>
    t.to === '/' ? pathname === '/' : t.matchPrefix ? pathname.startsWith(t.to) : pathname === t.to

  return (
    <nav className="lun-bottomnav" aria-label="Navigation principale">
      {TABS.map((t) => {
        const active = isActive(t)
        // Le compte redirige vers la connexion si non authentifié.
        const to = t.to === '/compte' && !isAuthenticated ? '/connexion' : t.to
        return (
          <NavLink key={t.to} to={to} className="lun-bottomnav-item" aria-current={active ? 'page' : undefined}
            data-active={active ? 'true' : undefined}>
            <span className="lun-bottomnav-ico">
              <Icon name={t.icon} size={22} color={active ? 'var(--coral)' : 'var(--muted)'} />
              {t.to === '/panier' && itemCount > 0 && (
                <span className="lun-bottomnav-badge">{itemCount}</span>
              )}
            </span>
            <span className="lun-bottomnav-label">{t.label}</span>
          </NavLink>
        )
      })}
    </nav>
  )
}
