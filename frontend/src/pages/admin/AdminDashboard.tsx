import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { CSSProperties, ReactNode } from 'react'
import Icon from '@/components/ui/Icon'
import api from '@/services/api'
import type { Order } from '@/types'
import { clickable } from '@/hooks/useClickable'
import RevenueTrendChart from '@/components/admin/RevenueTrendChart'
import { useChatStore } from '@/stores/useChatStore'
import '@/styles/admin-dashboard.css'
import { adminName } from '@/utils/displayName'

/** Montant complet (tableau) : « 21 000 F ». */
const fmtFull = (n: number) => (n ?? 0).toLocaleString('fr-FR') + ' F'

const fmt = (n: number) => {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace('.0', '') + ' M F'
  if (n >= 1_000) return Math.round(n / 1_000) + 'k F'
  return n.toLocaleString('fr-FR') + ' F'
}

interface AdminStats {
  orders: { total: number; today: number; pending: number }
  revenue: { today: number; total: number }
  clients: { total: number; new: number }
  planning: { pending: number; confirmed: number }
  messages: { unread: number }
  deliveries: { inProgress: number }
  /** Rentabilité des ventes encaissées (livraison exclue). */
  profit: {
    today: ProfitBucket
    total: ProfitBucket
  }
}

interface ProfitBucket {
  revenue: number
  cost: number
  profit: number
  margin: number
  orders: number
  /** Nb de commandes au coût d'achat incomplet → bénéfice surévalué. */
  incomplete: number
}

const STATUS_COLORS: Record<string, string> = {
  EN_ATTENTE: 'var(--muted)', CONFIRME: '#3b82f6', EN_PREPARATION: 'var(--gold)',
  PRET: '#8b5cf6', EN_LIVRAISON: 'var(--coral)', LIVRE: '#3ec47a', ANNULE: '#ef4444',
}
const STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: 'En attente', CONFIRME: 'Confirmé', EN_PREPARATION: 'En préparation',
  PRET: 'Prêt', EN_LIVRAISON: 'En route', LIVRE: 'Livré', ANNULE: 'Annulé',
}

export default function AdminDashboard() {
  const navigate = useNavigate()
  // Messages non lus EN DIRECT : même compteur que la pastille « Messages » du
  // menu (chargé par AdminLayout, incrémenté par le socket, remis à jour à la
  // lecture) — les stats ne sont qu'un instantané au chargement de la page.
  const unreadMessages = useChatStore((s) => s.unreadTotal)

  const { data: stats } = useQuery<AdminStats>({
    queryKey: ['admin-stats'],
    queryFn: () => api.get<AdminStats>('/admin/stats').then((r) => r.data),
  })
  const { data: ordersResp } = useQuery({
    queryKey: ['admin-orders', 'recent'],
    queryFn: () => api.get('/orders/admin/all', { params: { page: 1, limit: 5 } }).then((r) => r.data),
  })

  const recentOrders: Order[] = ordersResp?.data ?? []

  const profitTotal = stats?.profit?.total
  const perte = (profitTotal?.profit ?? 0) < 0

  type Kpi = { label: string; value: string; sub: ReactNode; icon: string; color: string; soft: string; to: string; negative?: boolean }
  const kpis: Kpi[] = [
    { label: "Chiffre d'affaires", value: fmt(stats?.revenue.total ?? 0), sub: <><b>{fmt(stats?.revenue.today ?? 0)}</b> aujourd'hui</>, icon: 'card', color: 'var(--coral)', soft: 'var(--coral-soft)', to: '/admin/paiements' },
    // Bénéfice réel : marge des ventes ENCAISSÉES, livraison exclue.
    {
      label: perte ? 'Perte' : 'Bénéfice',
      value: fmt(profitTotal?.profit ?? 0),
      sub: <><span className={perte ? 'is-down' : 'is-up'}>marge {profitTotal?.margin ?? 0} %</span> · {fmt(stats?.profit?.today?.profit ?? 0)} aujourd'hui</>,
      icon: 'spark', color: perte ? 'var(--coral-deep)' : '#1a7a43', soft: perte ? 'var(--coral-soft)' : '#e7f5ec', to: '/admin/facturation',
      negative: (profitTotal?.profit ?? 0) < 0,
    },
    { label: 'Commandes', value: String(stats?.orders.total ?? 0), sub: <><b>{stats?.orders.today ?? 0}</b> aujourd'hui</>, icon: 'box', color: 'var(--gold)', soft: 'var(--gold-soft)', to: '/admin/commandes' },
    { label: 'Devis en attente', value: String(stats?.planning.pending ?? 0), sub: <><b>{stats?.planning.confirmed ?? 0}</b> confirmés</>, icon: 'cal', color: 'var(--surface-dark)', soft: 'var(--blush)', to: '/admin/planification' },
    { label: 'Clients', value: String(stats?.clients.total ?? 0), sub: <><span className="is-up">+{stats?.clients.new ?? 0}</span> cette semaine</>, icon: 'user', color: '#2f6fb0', soft: '#e6eff8', to: '/admin/clients' },
  ]

  const activity: { label: string; value: number; icon: string; color: string; to: string }[] = [
    { label: 'Commandes à traiter', value: stats?.orders.pending ?? 0, icon: 'box', color: 'var(--coral-deep)', to: '/admin/commandes' },
    { label: 'Livraisons en route', value: stats?.deliveries.inProgress ?? 0, icon: 'truck', color: 'var(--gold)', to: '/admin/livraisons' },
    { label: 'Messages non lus', value: unreadMessages, icon: 'chat', color: 'var(--night)', to: '/admin/messages' },
  ]
  const activityTotal = activity.reduce((n, a) => n + a.value, 0)

  const summary: { label: string; value: number; icon: string }[] = [
    { label: 'Total commandes', value: stats?.orders.total ?? 0, icon: 'box' },
    { label: 'Clients inscrits', value: stats?.clients.total ?? 0, icon: 'user' },
    { label: 'Devis confirmés', value: stats?.planning.confirmed ?? 0, icon: 'check' },
  ]

  return (
    <div className="lun-admin-page">
      <div className="lun-dash-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 24 }}>
        <div style={{ minWidth: 0 }}>
          <h1 className="display lun-dash-title" style={{ fontSize: 36, margin: 0, whiteSpace: 'nowrap' }}>Tableau de bord</h1>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>Vue d'ensemble en temps réel</div>
        </div>
        <button onClick={() => navigate('/admin/produits')} className="btn btn-primary" style={{ whiteSpace: 'nowrap' }}>
          <Icon name="plus" size={17} color="#fff" /> Nouveau produit
        </button>
      </div>

      {/* Chiffres clés : un clic ouvre la page détaillée correspondante. */}
      <div className="db-kpis lun-dash-kpis">
        {kpis.map((k) => (
          <div key={k.label} {...clickable(() => navigate(k.to), `${k.label} : ${k.value}`)} className="db-card db-kpi"
            style={{ '--kpi': k.color, '--kpi-soft': k.soft } as CSSProperties}>
            <div className="db-kpi-top">
              <span className="db-kpi-label">{k.label}</span>
              <span className="db-kpi-icon"><Icon name={k.icon} size={17} /></span>
            </div>
            {/* Une PERTE est en rouge : un chiffre négatif doit sauter aux yeux. */}
            <div className={k.negative ? 'db-kpi-value is-negative' : 'db-kpi-value'}>{k.value}</div>
            <div className="db-kpi-sub">{k.sub}</div>
          </div>
        ))}
      </div>

      <RevenueTrendChart />

      <div className="db-row">
        {/* Activité en cours : ce qui attend une action */}
        <section className="db-card db-activity">
          <div className="db-card-head">
            <h3 className="db-card-title">Activité en cours</h3>
            <span className="db-card-note">{activityTotal > 0 ? `${activityTotal} élément${activityTotal > 1 ? 's' : ''} à suivre` : 'Rien en attente'}</span>
          </div>
          <div className="db-tiles">
            {activity.map((a) => (
              <div key={a.label} {...clickable(() => navigate(a.to), `${a.label} : ${a.value}`)}
                className={a.value > 0 ? 'db-tile is-active' : 'db-tile'} style={{ '--tile': a.color } as CSSProperties}>
                <div className="db-tile-top">
                  <span className="db-tile-icon"><Icon name={a.icon} size={16} /></span>
                </div>
                <div className="db-tile-value">{a.value}</div>
                <div className="db-tile-label">{a.label}<Icon name="chevr" size={14} /></div>
              </div>
            ))}
          </div>
        </section>

        {/* Synthèse */}
        <section className="db-card db-summary">
          <div className="db-card-head">
            <h3 className="db-card-title">Synthèse</h3>
            <span className="db-card-note">depuis l’ouverture</span>
          </div>
          <ul className="db-summary-list">
            {summary.map((s) => (
              <li key={s.label} className="db-summary-item">
                <span className="db-summary-icon"><Icon name={s.icon} size={15} /></span>
                <span className="db-summary-label">{s.label}</span>
                <span className="db-summary-value">{s.value}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Commandes récentes */}
      <section className="db-card db-orders">
        <div className="db-card-head db-orders-head">
          <h3 className="db-card-title">Commandes récentes</h3>
          <span className="db-link" {...clickable(() => navigate('/admin/commandes'), 'Voir toutes les commandes')}>Tout voir <Icon name="chevr" size={14} /></span>
        </div>
        <div className="db-orders-cols">
          <span>Réf.</span><span>Client</span><span>Articles</span><span className="db-num">Total</span><span>Statut</span>
        </div>
        {recentOrders.length === 0 ? (
          <div className="db-orders-empty">Aucune commande pour le moment.</div>
        ) : recentOrders.map((o) => {
          const color = STATUS_COLORS[o.status] ?? 'var(--muted)'
          return (
            <div key={o._id} {...clickable(() => navigate(`/admin/commandes/${o._id}`), `Commande ${o.orderNumber}`)} className="db-order">
              <span className="db-ref">{o.orderNumber}</span>
              <span className="db-client">
                <span className="db-avatar" aria-hidden="true">{(o.client?.firstName?.[0] ?? '?').toUpperCase()}</span>
                <span className="db-ellipsis">{adminName(o.client)}</span>
              </span>
              <span className="db-ellipsis" style={{ color: 'var(--muted)' }}>{o.items?.[0]?.name}{o.items?.length > 1 ? ` +${o.items.length - 1}` : ''}</span>
              <span className="db-num" style={{ fontWeight: 700 }}>{fmtFull(o.total)}</span>
              <span className="db-status" style={{ color, background: `color-mix(in srgb, ${color} 12%, transparent)` }}>{STATUS_LABELS[o.status] ?? o.status}</span>
            </div>
          )
        })}
      </section>
    </div>
  )
}
