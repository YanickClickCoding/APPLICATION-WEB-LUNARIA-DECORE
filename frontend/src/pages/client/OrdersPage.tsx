import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import { ordersService } from '@/services/orders.service'
import { AccountSidebar } from './AccountPage'
import type { Order } from '@/types'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { paginationRange } from '@/utils/pagination'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'
const STATUS_COLORS: Record<string, string> = {
  EN_ATTENTE: 'var(--muted)', CONFIRME: '#3b82f6', EN_PREPARATION: 'var(--gold)',
  PRET: '#8b5cf6', EN_LIVRAISON: 'var(--coral)', LIVRE: '#3ec47a', ANNULE: '#ef4444',
}
const STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: 'En attente', CONFIRME: 'Confirmé', EN_PREPARATION: 'En préparation',
  PRET: 'Prêt', EN_LIVRAISON: 'En route', LIVRE: 'Livré', ANNULE: 'Annulé',
}

// Une commande EN_ATTENTE sans paiement confirmé attend en réalité le règlement :
// on le dit explicitement plutôt qu'un « En attente » ambigu.
function statusDisplay(o: Order): { label: string; color: string } {
  if (o.status === 'EN_ATTENTE' && o.payment?.status !== 'CONFIRME') {
    return { label: 'À payer', color: 'var(--gold)' }
  }
  return { label: STATUS_LABELS[o.status] ?? o.status, color: STATUS_COLORS[o.status] ?? 'var(--muted)' }
}

export default function OrdersPage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const { data, isLoading } = useQuery({
    queryKey: ['my-orders', page],
    queryFn: () => ordersService.getMyOrders({ page }).then((r) => r.data),
  })
  const orders: Order[] = data?.data ?? []

  return (
    <div className="lun-acc">
      <AccountSidebar />
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1 className="display" style={{ fontSize: 40, margin: '0 0 24px' }}>Mes commandes</h1>
        {isLoading ? <LoadingSpinner /> : orders.length === 0 ? (
          <div className="card" style={{ padding: 48, textAlign: 'center' }}>
            <p style={{ color: 'var(--muted)', marginBottom: 16 }}>Aucune commande.</p>
            <button onClick={() => navigate('/catalogue')} className="btn btn-primary">Découvrir la boutique</button>
          </div>
        ) : (
          <div className="card" style={{ overflow: 'hidden', boxShadow: 'var(--sh-sm)' }}>
            {orders.map((o) => (
              <button key={o._id} type="button" className="lun-row" onClick={() => navigate(`/compte/commandes/${o._id}`)}
                aria-label={`Commande ${o.orderNumber}, ${statusDisplay(o).label}, ${fmt(o.total)}`}>
                <div style={{ width: 56, height: 56, borderRadius: 'var(--r-sm)', overflow: 'hidden', flexShrink: 0, background: 'var(--ivory-2)' }}>
                  {o.items?.[0]?.image && <img src={o.items[0].image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>{o.orderNumber}</div>
                  <div className="serif" style={{ fontSize: 18, fontWeight: 600 }}>{o.items?.[0]?.name}{o.items?.length > 1 ? ` +${o.items.length - 1}` : ''}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{new Date(o.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                </div>
                <span className="tag" style={{ background: 'var(--ivory-2)', color: statusDisplay(o).color, fontWeight: 700 }}>● {statusDisplay(o).label}</span>
                <div className="display" style={{ fontSize: 22, width: 110, textAlign: 'right' }}>{fmt(o.total)}</div>
                <Icon name="chevr" size={18} color="var(--muted)" />
              </button>
            ))}
          </div>
        )}
        {(data?.totalPages ?? 1) > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 24, flexWrap: 'wrap' }}>
            {paginationRange(page, data!.totalPages).map((n, i) =>
              n === '…'
                ? <span key={`e${i}`} className="lun-pager-ellipsis">…</span>
                : <button key={n} onClick={() => setPage(n)} className={`chip ${n === page ? 'chip-active' : ''}`} style={{ minWidth: 40, justifyContent: 'center' }}>{n}</button>,
            )}
          </div>
        )}
      </div>
    </div>
  )
}
