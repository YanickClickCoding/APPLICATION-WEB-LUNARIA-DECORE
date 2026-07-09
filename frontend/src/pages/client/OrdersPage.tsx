import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import { ordersService } from '@/services/orders.service'
import { reviewsService } from '@/services/reviews.service'
import { AccountSidebar } from './AccountPage'
import type { Order } from '@/types'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { paginationRange } from '@/utils/pagination'
import ReviewModal from '@/components/reviews/ReviewModal'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'
const STATUS_COLORS: Record<string, string> = {
  EN_ATTENTE: 'var(--muted)', CONFIRME: '#3b82f6', EN_PREPARATION: 'var(--gold)',
  PRET: '#8b5cf6', EN_LIVRAISON: 'var(--coral)', LIVRE: '#3ec47a', ANNULE: '#ef4444',
}
const STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: 'En attente', CONFIRME: 'Confirmé', EN_PREPARATION: 'En préparation',
  PRET: 'Prête', EN_LIVRAISON: 'En route', LIVRE: 'Livré', ANNULE: 'Annulé',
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
    // Statuts toujours à jour (l'admin les fait évoluer).
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })
  const orders: Order[] = data?.data ?? []

  // Commandes livrées pouvant encore recevoir un avis → affiche « Donner mon avis ».
  const { data: reviewable, refetch: refetchReviewable } = useQuery({
    queryKey: ['reviewable-orders'],
    queryFn: () => reviewsService.reviewableOrders().then((r) => r.data),
  })
  const reviewableSet = new Set(reviewable ?? [])
  const [reviewOrder, setReviewOrder] = useState<Order | null>(null)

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
          <div className="card lun-scroll-x" style={{ overflow: 'hidden', boxShadow: 'var(--sh-sm)' }}>
            {orders.map((o) => (
              <div key={o._id} style={{ borderBottom: '1px solid var(--line-2)' }}>
                <button type="button" className="lun-row" style={{ borderBottom: 'none' }} onClick={() => navigate(`/compte/commandes/${o._id}`)}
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
                {reviewableSet.has(o._id) && (
                  <div style={{ padding: '0 18px 14px', display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="button" onClick={() => setReviewOrder(o)} className="btn btn-sm"
                      style={{ background: 'var(--coral-soft)', color: 'var(--coral-deep)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Icon name="star" size={15} color="var(--gold)" fill="var(--gold)" sw={0} /> Donner mon avis
                    </button>
                  </div>
                )}
              </div>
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

      <ReviewModal
        open={!!reviewOrder}
        orderId={reviewOrder?._id ?? ''}
        orderNumber={reviewOrder?.orderNumber}
        onClose={() => setReviewOrder(null)}
        onDone={() => refetchReviewable()}
      />
    </div>
  )
}
