import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import Logo from '@/components/ui/Logo'
import Icon from '@/components/ui/Icon'
import { useAuthStore } from '@/stores/useAuthStore'
import { useCartStore } from '@/stores/useCartStore'
import { useChatStore } from '@/stores/useChatStore'
import { useNotificationsStore } from '@/stores/useNotificationsStore'
import NotificationBell from '@/components/notifications/NotificationBell'
import api from '@/services/api'
import { useGuardedLogout } from '@/hooks/useGuardedLogout'

interface NavChild { label: string; to: string }
interface NavItem { label: string; to?: string; children?: NavChild[] }

const LINKS: NavItem[] = [
  { label: 'Accueil', to: '/' },
  { label: 'Boutique', to: '/catalogue' },
  {
    label: 'Services',
    children: [
      { label: 'Nos décorations', to: '/services' },
      { label: 'Devis / Planifier', to: '/compte/planification' },
    ],
  },
  { label: 'Réalisations', to: '/galerie' },
  {
    label: 'À propos',
    children: [
      { label: 'Notre histoire', to: '/a-propos' },
      { label: 'FAQ / Aide', to: '/faq' },
      { label: 'Blog / Inspirations', to: '/blog' },
      { label: 'Contact', to: '/contact' },
    ],
  },
]

// Liens de l'espace client, affichés dans le tiroir mobile pour un client
// connecté (mêmes entrées que la sidebar de la page compte).
const ACCOUNT_LINKS: { icon: string; label: string; to: string }[] = [
  { icon: 'box', label: 'Mes commandes', to: '/compte/commandes' },
  { icon: 'cal', label: 'Mes événements', to: '/compte/planification' },
  { icon: 'heart', label: 'Favoris', to: '/compte/favoris' },
  { icon: 'chat', label: 'Messages', to: '/compte/messages' },
  { icon: 'user', label: 'Profil', to: '/compte/parametres' },
]

interface NavbarProps { dark?: boolean }

export default function Navbar({ dark = false }: NavbarProps) {
  const [scrolled, setScrolled] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  // Section repliée ouverte dans le tiroir mobile (Services / À propos), façon admin.
  const [openMobileGroup, setOpenMobileGroup] = useState<string | null>(null)
  const { isAuthenticated, user } = useAuthStore()
  // Déconnexion : un invité est averti qu'il perdra l'accès à ses commandes.
  const { requestLogout, logoutDialog } = useGuardedLogout()
  const { itemCount, openCart } = useCartStore()
  const { unreadTotal, setUnreadTotal } = useChatStore()
  const notifUnread = useNotificationsStore((s) => s.unread)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const childActive = (item: NavItem) => !!item.children?.some((c) => pathname === c.to)

  // Total d'alertes à signaler au client sur mobile (où icônes messages/cloche
  // sont masquées) : messages non lus + notifications non lues. Porté par le
  // bouton menu (burger), toujours visible.
  const mobileAlerts =
    isAuthenticated && user?.role !== 'ADMIN' ? unreadTotal + notifUnread : 0

  // Recharge le total de messages non lus à chaque changement de page (pastille
  // navbar). La page Messages remet unreadTotal à 0 ; sans ce rechargement, la
  // pastille restait à 0 en naviguant ailleurs malgré de nouveaux messages.
  useEffect(() => {
    if (!isAuthenticated) return
    if (pathname.startsWith('/compte/messages')) return
    api
      .get<{ total: number }>('/conversations/unread')
      .then((r) => setUnreadTotal(r.data.total))
      .catch(() => {})
  }, [pathname, isAuthenticated, setUnreadTotal])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 30)
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Ferme le tiroir à chaque changement de page.
  useEffect(() => { setMenuOpen(false) }, [pathname])

  // Tiroir ouvert : ferme avec Échap et bloque le scroll de la page derrière.
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('keydown', onKey)

    // Verrou de scroll robuste sur mobile : `overflow: hidden` seul ne bloque
    // PAS le scroll tactile (la page de fond « remonte » derrière le tiroir).
    // On fige donc le body en position: fixed en mémorisant la position, puis
    // on la restaure à la fermeture — sinon la page saute en haut.
    const scrollY = window.scrollY
    const body = document.body
    const prev = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
    }
    body.style.overflow = 'hidden'
    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.width = '100%'
    // Marque le body pendant l'ouverture du tiroir : sert à masquer la bascule
    // flottante « Vue Client/Admin » (RoleSwitcher) qui sinon reste par-dessus.
    body.classList.add('lun-menu-open')
    return () => {
      document.removeEventListener('keydown', onKey)
      body.style.overflow = prev.overflow
      body.style.position = prev.position
      body.style.top = prev.top
      body.style.width = prev.width
      body.classList.remove('lun-menu-open')
      window.scrollTo(0, scrollY)
    }
  }, [menuOpen])

  const onDark = dark && !scrolled
  const fg = onDark ? '#fff' : 'var(--ink)'
  const sub = onDark ? 'rgba(255,255,255,.7)' : 'var(--muted)'

  return (
    <header
      className={`lun-nav${scrolled ? ' is-scrolled' : ''}`}
      style={{
        color: fg,
        borderBottom: `1px solid ${onDark ? 'var(--line-dark)' : 'var(--line-2)'}`,
        // En haut de page (non scrollé), les heros sombres (.lun-gal-hero)
        // remontent SOUS la barre pour supprimer la bande crème : un fond
        // translucide laisserait alors transparaître le framboise. On l'opacifie
        // donc tant qu'on n'a pas scrollé ; une fois le contenu en mouvement
        // dessous, le verre dépoli reprend (plus agréable au défilement).
        background: onDark ? 'transparent' : scrolled ? 'rgba(255,255,255,.82)' : '#fff',
        backdropFilter: onDark || !scrolled ? 'none' : 'blur(10px)',
      }}
    >
      <Logo color={fg} mark={onDark ? 'var(--gold-bright)' : 'var(--coral)'} />

      <nav className="lun-nav-links">
        {LINKS.map((l) =>
          l.children ? (
            <div key={l.label} className={`lun-nav-item${openMenu === l.label ? ' is-open' : ''}`}
              onMouseEnter={() => setOpenMenu(l.label)}
              onMouseLeave={() => setOpenMenu(null)}>
              <button type="button" className="lun-nav-link lun-nav-trigger"
                aria-haspopup="true" aria-expanded={openMenu === l.label}
                onClick={() => setOpenMenu(openMenu === l.label ? null : l.label)}
                style={{ color: childActive(l) ? fg : sub, fontWeight: childActive(l) ? 600 : 500 }}>
                {l.label}
                <Icon name="chevd" size={14} color={childActive(l) ? fg : sub} />
                {childActive(l) && <span className="lun-nav-underline" />}
              </button>
              <div className="lun-nav-dropdown">
                {l.children.map((c) => (
                  <NavLink key={c.to} to={c.to} className="lun-nav-dropitem"
                    onClick={(e) => { setOpenMenu(null); (e.currentTarget as HTMLElement).blur() }}
                    style={({ isActive }) => ({ color: isActive ? 'var(--coral-deep)' : 'var(--ink)', fontWeight: isActive ? 700 : 500 })}>
                    {c.label}
                  </NavLink>
                ))}
              </div>
            </div>
          ) : (
            <NavLink key={l.to} to={l.to!} end={l.to === '/'} className="lun-nav-link"
              style={({ isActive }) => ({ color: isActive ? fg : sub, fontWeight: isActive ? 600 : 500 })}>
              {({ isActive }) => (
                <>
                  {l.label}
                  {isActive && <span className="lun-nav-underline" />}
                </>
              )}
            </NavLink>
          ),
        )}
      </nav>

      <div className="lun-nav-actions" style={{ color: fg }}>
        <button onClick={() => navigate('/catalogue?focus=search')} className="lun-icon-btn" aria-label="Rechercher">
          <Icon name="search" size={20} color={fg} />
        </button>
        {/* Favoris + cloche : visibles AUSSI sur mobile (le client n'a plus de
            bouton « Mon compte » dans le header — il passe par le tiroir). */}
        {isAuthenticated && user?.role !== 'ADMIN' && (
          <button onClick={() => navigate('/compte/favoris')} className="lun-icon-btn" aria-label="Favoris">
            <Icon name="heart" size={20} color={fg} />
            {(user?.favorites?.length ?? 0) > 0 && <span className="lun-badge">{user!.favorites!.length}</span>}
          </button>
        )}
        {isAuthenticated && user?.role !== 'ADMIN' && (
          <button onClick={() => navigate('/compte/messages')} className="lun-icon-btn lun-nav-hide" aria-label="Messages">
            <Icon name="chat" size={20} color={fg} />
            {unreadTotal > 0 && <span className="lun-badge">{unreadTotal}</span>}
          </button>
        )}
        {isAuthenticated && user?.role !== 'ADMIN' && (
          <NotificationBell iconColor={fg} />
        )}
        {user?.role !== 'ADMIN' && (
          <button onClick={openCart} className="lun-icon-btn" aria-label="Panier">
            <Icon name="cart" size={20} color={fg} />
            {itemCount > 0 && <span className="lun-badge">{itemCount}</span>}
          </button>
        )}

        <div className="lun-nav-div lun-nav-hide" style={{ background: onDark ? 'var(--line-dark)' : 'var(--line)' }} />

        {isAuthenticated ? (
          <div className="lun-nav-hide" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {user?.role === 'ADMIN' ? (
              // Un admin n'a PAS « Mon compte » (espace purement client : commandes,
              // événements, messages perso) — il a son espace Admin.
              <button onClick={() => navigate('/admin')} className="btn btn-sm"
                style={{ background: onDark ? '#fff' : 'var(--night)', color: onDark ? 'var(--night)' : '#fff' }}>
                <Icon name="grid" size={15} color={onDark ? 'var(--night)' : '#fff'} /> Admin
              </button>
            ) : (
              <button onClick={() => navigate('/compte')} className="btn btn-sm"
                style={{ background: onDark ? '#fff' : 'var(--night)', color: onDark ? 'var(--night)' : '#fff' }}>
                <Icon name="user" size={15} color={onDark ? 'var(--night)' : '#fff'} /> Mon compte
              </button>
            )}
          </div>
        ) : (
          <button onClick={() => navigate('/connexion')} className="btn btn-sm lun-nav-hide"
            style={{ 
              background: onDark ? 'transparent' : 'var(--night)', 
              color: onDark ? '#fff' : '#fff',
              border: onDark ? '1.5px solid rgba(255,255,255,0.4)' : '1.5px solid var(--night)'
            }}>
            Se connecter
          </button>
        )}

        <button onClick={() => setMenuOpen(!menuOpen)} className="lun-burger" style={{ position: 'relative' }} aria-label={mobileAlerts > 0 ? `Menu, ${mobileAlerts} nouveautés` : 'Menu'}>
          <Icon name={menuOpen ? 'close' : 'menu'} size={24} color={fg} />
          {!menuOpen && mobileAlerts > 0 && <span className="lun-badge">{mobileAlerts > 9 ? '9+' : mobileAlerts}</span>}
        </button>
      </div>

      {/* ── Tiroir mobile ──────────────────────────────────────────────
          Rendu via un PORTAL sur <body> : le header porte un backdrop-filter,
          ce qui en fait un « containing block » pour position:fixed — un tiroir
          rendu DANS le header se recale donc sur le header et se fait couper au
          scroll (il « disparaît »). Sur le body, plus aucun ancêtre ne le
          contraint → il reste ancré au viewport, visible en permanence.
          Structure = celle du tiroir admin (sections repliables), mais BLANC. */}
      {menuOpen && createPortal(
        <>
          <div className="lun-mobile-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <aside className="lun-mobile-menu" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="lun-mobile-menu-head">
              <Logo size={18} />
              <button onClick={() => setMenuOpen(false)} aria-label="Fermer le menu"
                style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', padding: 4 }}>
                <Icon name="close" size={22} color="var(--ink)" />
              </button>
            </div>

            <div className="lun-mobile-body">
              {LINKS.map((l) =>
                l.children ? (
                  // Section repliable (comme les groupes du tiroir admin)
                  <div key={l.label}>
                    <button type="button" className="lun-mobile-grouptrigger"
                      aria-expanded={openMobileGroup === l.label}
                      onClick={() => setOpenMobileGroup(openMobileGroup === l.label ? null : l.label)}>
                      <span style={{ flex: 1 }}>{l.label}</span>
                      <Icon name="chevd" size={15} color="var(--muted)"
                        style={{ transform: openMobileGroup === l.label ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
                    </button>
                    {openMobileGroup === l.label && (
                      <div className="lun-mobile-subwrap">
                        {l.children.map((c) => (
                          <NavLink key={c.to} to={c.to} onClick={() => setMenuOpen(false)}
                            className="lun-mobile-link lun-mobile-sublink">
                            {c.label}
                          </NavLink>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <NavLink key={l.to} to={l.to!} end={l.to === '/'} onClick={() => setMenuOpen(false)} className="lun-mobile-link">
                    {l.label}
                  </NavLink>
                ),
              )}

              {/* Espace client : tous les liens du compte, directement dans le
                  tiroir (le header n'a plus de bouton « Mon compte »). */}
              {isAuthenticated && user?.role !== 'ADMIN' && (
                <>
                  <div className="lun-mobile-sectionlabel">Mon espace</div>
                  {ACCOUNT_LINKS.map(({ icon, label, to }) => {
                    const badge =
                      to === '/compte/messages' ? unreadTotal :
                      to === '/compte/favoris' ? (user?.favorites?.length ?? 0) : 0
                    return (
                      <NavLink key={to} to={to} onClick={() => setMenuOpen(false)}
                        className="lun-mobile-link" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Icon name={icon} size={17} color="var(--muted)" />
                        <span style={{ flex: 1 }}>{label}</span>
                        {badge > 0 && <span className="lun-badge" style={{ position: 'static' }}>{badge}</span>}
                      </NavLink>
                    )
                  })}
                </>
              )}
            </div>

            <div className="lun-mobile-foot">
              {!isAuthenticated ? (
                <button onClick={() => { setMenuOpen(false); navigate('/connexion') }} className="btn btn-dark" style={{ width: '100%' }}>Se connecter</button>
              ) : user?.role === 'ADMIN' ? (
                <button onClick={() => { setMenuOpen(false); navigate('/admin') }} className="btn btn-dark" style={{ width: '100%' }}>Admin</button>
              ) : (
                <button onClick={() => { setMenuOpen(false); requestLogout() }}
                  className="btn btn-ghost" style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--coral-deep)' }}>
                  <Icon name="logout" size={17} color="var(--coral-deep)" /> Déconnexion
                </button>
              )}
            </div>
          </aside>
        </>,
        document.body,
      )}
      {logoutDialog}
    </header>
  )
}
