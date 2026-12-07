import { useEffect, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import { useNotificationsStore } from '@/stores/useNotificationsStore'
import { useAuthStore } from '@/stores/useAuthStore'
import type { AppNotification } from '@/stores/useChatStore'

// Icône + couleur par type d'événement.
const TYPE_META: Record<string, { icon: string; color: string }> = {
  NOUVELLE_COMMANDE: { icon: 'cart', color: '#ff2d8e' },
  NOUVEAU_PAIEMENT: { icon: 'card', color: '#2c9c5e' },
  PAIEMENT_CASH_A_ENCAISSER: { icon: 'card', color: '#d98a00' },
  NOUVELLE_PLANIFICATION: { icon: 'cal', color: '#7b61ff' },
  NOUVEL_AVIS: { icon: 'star', color: '#f5a623' },
  NOUVEAU_CLIENT: { icon: 'user', color: '#2b9fd6' },
  PANIER_ABANDONNE: { icon: 'cart', color: '#d98a00' },
  PAIEMENT_CONFIRME: { icon: 'card', color: '#2c9c5e' },
  COMMANDE_CONFIRMEE: { icon: 'cart', color: '#2c9c5e' },
  COMMANDE_LIVREE: { icon: 'truck', color: '#2c9c5e' },
  LIVRAISON_EN_ROUTE: { icon: 'truck', color: '#7b61ff' },
  PLANNING_CONFIRME: { icon: 'cal', color: '#2c9c5e' },
  DEVIS_RECU: { icon: 'cal', color: '#7b61ff' },
  PLANIFICATION_MAJ: { icon: 'cal', color: '#7b61ff' },
  NOUVEAU_MESSAGE: { icon: 'chat', color: '#ff2d8e' },
  BENEFICE_VENTE: { icon: 'box', color: '#1a7a43' },
  COMMANDE_EXPIREE: { icon: 'cart', color: '#c0392b' },
  PAIEMENT_COMMANDE_ANNULEE: { icon: 'card', color: '#c0392b' },
}

// Destinations ADMIN par type d'événement (page de liste par défaut).
const ADMIN_DEST: Record<string, string> = {
  NOUVELLE_COMMANDE: '/admin/commandes',
  NOUVEAU_PAIEMENT: '/admin/paiements',
  PAIEMENT_CASH_A_ENCAISSER: '/admin/paiements',
  NOUVELLE_PLANIFICATION: '/admin/planification',
  PLANIFICATION_MAJ: '/admin/planification',
  NOUVEL_AVIS: '/admin/avis',
  NOUVEAU_CLIENT: '/admin/clients',
  NOUVEAU_MESSAGE: '/admin/messages',
  PANIER_ABANDONNE: '/admin/clients',
  BENEFICE_VENTE: '/admin/facturation',
  COMMANDE_EXPIREE: '/admin/commandes',
  PAIEMENT_COMMANDE_ANNULEE: '/admin/commandes',
}

/**
 * Destination ADMIN PRÉCISE : ouvre directement la ressource concernée (une
 * commande, un événement…) grâce à l'id porté par la notif (`data`), au lieu de
 * la simple page de liste. Sans ça, cliquer une notif alors qu'on est déjà sur
 * la liste ne changeait pas d'URL → « ça ne m'amène nulle part ».
 */
function adminDeepLink(n: AppNotification): string | null {
  const d = (n.data ?? {}) as Record<string, string | undefined>
  const orderId = d.orderId
  const planningId = d.planningId
  if (orderId && ['NOUVELLE_COMMANDE', 'COMMANDE_EXPIREE', 'PAIEMENT_COMMANDE_ANNULEE'].includes(n.type)) return `/admin/commandes/${orderId}`
  if (planningId && ['NOUVELLE_PLANIFICATION', 'PLANIFICATION_MAJ'].includes(n.type)) return `/admin/planification/${planningId}`
  // Paiement rattaché à une commande/événement → on ouvre la ressource (l'encaissement s'y fait).
  if (orderId && ['NOUVEAU_PAIEMENT', 'PAIEMENT_CASH_A_ENCAISSER'].includes(n.type)) return `/admin/commandes/${orderId}`
  if (planningId && ['NOUVEAU_PAIEMENT', 'PAIEMENT_CASH_A_ENCAISSER'].includes(n.type)) return `/admin/planification/${planningId}`
  // Panier abandonné / nouveau client : ouvre la liste des clients avec le
  // client concerné sélectionné (ligne surlignée + contact cliquable).
  if (d.userId && ['PANIER_ABANDONNE', 'NOUVEAU_CLIENT'].includes(n.type)) return `/admin/clients?client=${d.userId}`
  // Bénéfice d'une vente : ouvre la facturation sur la commande concernée
  // (ligne surlignée + facture ouverte).
  if (orderId && n.type === 'BENEFICE_VENTE') return `/admin/facturation?commande=${orderId}`
  // Pas d'id exploitable : on laisse `destinationFor` retomber sur le lien
  // explicite de la notif, puis sur la page de liste par type.
  return null
}
// Destinations CLIENT par type d'événement.
const CLIENT_DEST: Record<string, string> = {
  PAIEMENT_CONFIRME: '/compte/commandes',
  COMMANDE_EXPIREE: '/compte/commandes',
  PAIEMENT_ECHOUE: '/compte/commandes',
  COMMANDE_CONFIRMEE: '/compte/commandes',
  COMMANDE_LIVREE: '/compte/commandes',
  LIVRAISON_EN_ROUTE: '/compte/commandes',
  PLANNING_CONFIRME: '/compte/planification',
  DEVIS_RECU: '/compte/planification',
  PLANIFICATION_MAJ: '/compte/planification',
  NOUVEAU_MESSAGE: '/compte/messages',
}

// Corrige les anciens liens (routes anglaises) vers les routes réelles.
const LINK_FIX: Record<string, string> = {
  '/admin/orders': '/admin/commandes',
  '/admin/payments': '/admin/paiements',
  '/admin/planning': '/admin/planification',
  '/admin/reviews': '/admin/avis',
}

const timeAgo = (d: string) => {
  const diff = Date.now() - new Date(d).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return "à l'instant"
  if (m < 60) return `il y a ${m} min`
  const h = Math.floor(m / 60)
  if (h < 24) return `il y a ${h} h`
  const j = Math.floor(h / 24)
  return `il y a ${j} j`
}

interface Props {
  /** Couleur de l'icône cloche (adaptée au fond admin sombre vs clair). */
  iconColor?: string
}

export default function NotificationBell({ iconColor = 'var(--ink)' }: Props) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { items, unread, refresh, markAllRead, markRead, remove } = useNotificationsStore()
  const { user } = useAuthStore()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // Ferme le panneau dès qu'on change de page (ex. ouvrir la messagerie ou un
  // événement) : la cloche ne doit pas rester ouverte par-dessus le contenu.
  useEffect(() => { setOpen(false) }, [pathname])

  useEffect(() => {
    if (!open) return
    refresh()
    // NE PAS marquer tout lu à l'ouverture du panneau. Une notification n'est
    // lue que si on l'OUVRE vraiment (clic sur l'item) ou via « Tout marquer
    // lu ». Auparavant un `markAllRead()` différé de 1,2 s vidait la pastille
    // dès qu'on jetait un œil à la cloche : le compteur disparaissait alors que
    // les notifications n'avaient pas été consultées.
    const onClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey) }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const onItemClick = (n: AppNotification) => {
    // Ouvrir une notif = la marquer LUE (elle sort du compteur mais reste dans
    // la liste, consultable). On ne la SUPPRIME pas : l'admin perdrait
    // l'historique de ce qui s'est passé. La suppression reste possible
    // explicitement via la croix de chaque item.
    markRead(n._id)
    setOpen(false)
    const dest = destinationFor(n)
    if (dest && dest !== pathname) navigate(dest)
  }

  const destinationFor = (n: AppNotification): string | null => {
    const isAdmin = user?.role === 'ADMIN'
    // ADMIN : destination précise via l'id porté par la notif (ouvre la ressource,
    // pas la liste). Prioritaire sur un ancien lien générique.
    if (isAdmin) {
      const deep = adminDeepLink(n)
      if (deep) return deep
    }
    // Lien explicite présent → on le corrige si c'est une ancienne route anglaise.
    if (n.link) return LINK_FIX[n.link] ?? n.link
    // Sinon on déduit selon le type et le rôle.
    return (isAdmin ? ADMIN_DEST[n.type] : CLIENT_DEST[n.type]) ?? null
  }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="lun-icon-btn lun-bell-btn" onClick={() => setOpen((v) => !v)}
        aria-label={unread > 0 ? `Notifications, ${unread} non lues` : 'Notifications'}
        aria-haspopup="true" aria-expanded={open}
        style={{ position: 'relative', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', padding: 4 }}>
        <Icon name="bell" size={22} color={iconColor} />
        {unread > 0 && (
          <span style={{ position: 'absolute', top: -2, right: -2, background: 'var(--coral)', color: '#fff', fontSize: 10, fontWeight: 700, minWidth: 17, height: 17, borderRadius: 9, padding: '0 4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div role="menu" className="lun-notif-panel" style={{ position: 'absolute', top: 'calc(100% + 10px)', right: 0, zIndex: 200, width: 360, maxWidth: '90vw', maxHeight: '70vh', display: 'flex', flexDirection: 'column', background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', boxShadow: 'var(--sh-lg)', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid var(--line-2)' }}>
            <strong style={{ fontSize: 15, color: 'var(--ink)' }}>Notifications</strong>
            {unread > 0 && (
              <button type="button" onClick={() => markAllRead()} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--coral)', fontSize: 12.5, fontWeight: 600 }}>
                Tout marquer lu
              </button>
            )}
          </div>

          <div style={{ overflowY: 'auto' }}>
            {items.length === 0 && (
              <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--muted-2)', fontSize: 13.5 }}>
                Aucune notification pour le moment.
              </div>
            )}
            {items.map((n) => {
              const meta = TYPE_META[n.type] ?? { icon: 'bell', color: 'var(--muted)' }
              return (
                <div key={n._id} onClick={() => onItemClick(n)}
                  style={{ display: 'flex', gap: 12, padding: '12px 16px', borderBottom: '1px solid var(--line-2)', cursor: n.link ? 'pointer' : 'default', background: n.isRead ? 'transparent' : 'var(--coral-soft)' }}>
                  <div style={{ width: 34, height: 34, flexShrink: 0, borderRadius: '50%', background: 'var(--ivory-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={meta.icon} size={17} color={meta.color} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink)' }}>{n.title}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 1, wordBreak: 'break-word' }}>{n.body}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted-2)', marginTop: 3 }}>{timeAgo(n.createdAt)}</div>
                  </div>
                  {/* Retirer la notif de la liste. `stopPropagation` sinon le
                      clic déclencherait aussi l'ouverture de la ressource. */}
                  <button type="button" aria-label="Supprimer cette notification" title="Supprimer"
                    onClick={(e) => { e.stopPropagation(); remove(n._id) }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, alignSelf: 'flex-start', flexShrink: 0, display: 'flex', opacity: .5 }}>
                    <Icon name="close" size={14} color="var(--muted)" />
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
