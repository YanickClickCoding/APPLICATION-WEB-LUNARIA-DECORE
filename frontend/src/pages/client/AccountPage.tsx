import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import { useAuthStore } from '@/stores/useAuthStore'
import { useChatStore } from '@/stores/useChatStore'
import { ordersService } from '@/services/orders.service'
import api from '@/services/api'
import type { Order } from '@/types'
import GuestAccountCard from '@/components/account/GuestAccountCard'
import { useGuardedLogout } from '@/hooks/useGuardedLogout'
import { shortName } from '@/utils/displayName'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'

const STATUS_COLORS: Record<string, string> = {
  EN_ATTENTE: 'var(--muted)', CONFIRME: '#3b82f6', EN_PREPARATION: 'var(--gold)',
  PRET: '#8b5cf6', EN_LIVRAISON: 'var(--coral)', LIVRE: '#3ec47a', ANNULE: '#ef4444',
}
const STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: 'En attente', CONFIRME: 'Confirmé', EN_PREPARATION: 'En préparation',
  PRET: 'Prêt', EN_LIVRAISON: 'En route', LIVRE: 'Livré', ANNULE: 'Annulé',
}

const MENU: [string, string, string][] = [
  ['box', 'Mes commandes', '/compte/commandes'],
  ['cal', 'Mes événements', '/compte/planification'],
  ['heart', 'Favoris', '/compte/favoris'],
  ['chat', 'Messages', '/compte/messages'],
  ['user', 'Profil', '/compte/parametres'],
]

export function AccountSidebar() {
  const { user } = useAuthStore()
  const { pathname } = useLocation()
  const { requestLogout, logoutDialog } = useGuardedLogout()
  const { unreadTotal, setUnreadTotal } = useChatStore()

  // Recharge le total de messages non lus (pastille sur « Messages »).
  useEffect(() => {
    if (pathname.startsWith('/compte/messages')) return
    api
      .get<{ total: number }>('/conversations/unread')
      .then((r) => setUnreadTotal(r.data.total))
      .catch(() => {})
  }, [pathname, setUnreadTotal])

  return (
    <div className="lun-acc-side">
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 26 }}>
        <div style={{ width: 54, height: 54, borderRadius: '50%', background: 'var(--coral-soft)', color: 'var(--coral-deep)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--serif)', fontSize: 24, fontWeight: 600 }}>
          {user?.firstName?.[0]?.toUpperCase() ?? 'C'}
        </div>
        <div>
          <div className="serif" style={{ fontSize: 20, fontWeight: 600 }}>{shortName(user)}</div>
          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{user?.phone}</div>
        </div>
      </div>
      {MENU.map(([ic, t, to]) => {
        const on = pathname === to
        const showBadge = to === '/compte/messages' && unreadTotal > 0
        return (
          <Link key={to} to={to} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderRadius: 'var(--r-sm)', textDecoration: 'none',
            background: on ? 'var(--paper)' : 'transparent', border: on ? '1px solid var(--line-2)' : '1px solid transparent',
            fontSize: 14.5, fontWeight: on ? 700 : 500, color: on ? 'var(--ink)' : 'var(--muted)', marginBottom: 4, boxShadow: on ? 'var(--sh-sm)' : 'none' }}>
            <Icon name={ic} size={18} color={on ? 'var(--coral)' : 'var(--muted)'} />
            <span style={{ flex: 1 }}>{t}</span>
            {showBadge && (
              <span style={{ background: 'var(--coral)', color: '#fff', fontSize: 10.5, fontWeight: 700, minWidth: 18, height: 18, borderRadius: 9, padding: '0 5px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{unreadTotal}</span>
            )}
          </Link>
        )
      })}
      <button onClick={requestLogout}
        style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '12px 16px', borderRadius: 'var(--r-sm)',
          background: 'transparent', border: '1px solid transparent', cursor: 'pointer',
          fontSize: 14.5, fontWeight: 500, color: 'var(--muted)', marginTop: 12 }}>
        <Icon name="logout" size={18} color="var(--muted)" /> Déconnexion
      </button>
      {logoutDialog}
    </div>
  )
}

export default function AccountPage() {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const { data } = useQuery({ queryKey: ['my-orders-summary'], queryFn: () => ordersService.getMyOrders({ page: 1 }).then((r) => r.data) })
  // Aperçu du compte : seulement les 4 dernières commandes (la liste complète
  // est sur /compte/commandes).
  const recent: Order[] = (data?.data ?? []).slice(0, 4)

  return (
    <div className="lun-acc">
      <AccountSidebar />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
          <div>
            <h1 className="display" style={{ fontSize: 40, margin: '0 0 6px' }}>Bonjour {user?.firstName}</h1>
            <div style={{ fontSize: 14, color: 'var(--muted)' }}>Voici vos dernières commandes.</div>
          </div>
          <button onClick={() => navigate('/catalogue')} className="btn btn-primary">
            <Icon name="cart" size={16} color="#fff" /> Aller en boutique
          </button>
        </div>

        {/* Commande passée sans compte : invitation à le finaliser. */}
        <GuestAccountCard style={{ marginBottom: 24 }} />

        {recent.length === 0 ? (
          <div className="card" style={{ padding: 48, textAlign: 'center' }}>
            <p style={{ color: 'var(--muted)', marginBottom: 16 }}>Aucune commande pour le moment.</p>
            <button onClick={() => navigate('/catalogue')} className="btn btn-primary">Découvrir la boutique</button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div className="serif" style={{ fontSize: 20, fontWeight: 600 }}>Dernières commandes</div>
              <Link to="/compte/commandes" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--coral)', textDecoration: 'none' }}>
                Voir toutes mes commandes →
              </Link>
            </div>
            {/* Même modèle « tableau » que l'admin (grille à colonnes fixes) → scroll
                latéral propre sur mobile au lieu d'un débordement tronqué. */}
            <div className="lun-table" style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--sh-sm)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr 130px 120px 40px', alignItems: 'center', gap: 14, padding: '13px 22px', fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', borderBottom: '1px solid var(--line-2)' }}>
                <span></span><span>Commande</span><span>Statut</span><span style={{ textAlign: 'right' }}>Total</span><span></span>
              </div>
              {recent.map((o, i) => (
                <div key={o._id} role="button" tabIndex={0} onClick={() => navigate(`/compte/commandes/${o._id}`)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/compte/commandes/${o._id}`) } }}
                  aria-label={`Commande ${o.orderNumber}, ${STATUS_LABELS[o.status] ?? o.status}, ${fmt(o.total)}`}
                  style={{ display: 'grid', gridTemplateColumns: '64px 1fr 130px 120px 40px', alignItems: 'center', gap: 14, padding: '14px 22px', borderBottom: i < recent.length - 1 ? '1px solid var(--line-2)' : 'none', cursor: 'pointer' }}>
                  <div style={{ width: 56, height: 56, borderRadius: 'var(--r-sm)', overflow: 'hidden', flexShrink: 0, background: 'var(--ivory-2)' }}>
                    {o.items?.[0]?.image && <img src={o.items[0].image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>{o.orderNumber}</div>
                    <div className="serif" style={{ fontSize: 19, fontWeight: 600 }}>{o.items?.[0]?.name}{o.items?.length > 1 ? ` +${o.items.length - 1}` : ''}</div>
                  </div>
                  <span className="tag" style={{ background: 'var(--ivory-2)', color: STATUS_COLORS[o.status] ?? 'var(--muted)', fontWeight: 700, justifySelf: 'start' }}>● {STATUS_LABELS[o.status] ?? o.status}</span>
                  <div className="display" style={{ fontSize: 20, textAlign: 'right' }}>{fmt(o.total)}</div>
                  <Icon name="chevr" size={18} color="var(--muted)" />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
