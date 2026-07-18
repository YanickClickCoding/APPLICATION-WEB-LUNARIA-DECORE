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
  // Rechargé à chaque ouverture/retour : le bouton doit être présent dès l'arrivée
  // sur la page (sinon il « apparaît » après coup et décale le rendu).
  const { data: reviewable, refetch: refetchReviewable } = useQuery({
    queryKey: ['reviewable-orders'],
    queryFn: () => reviewsService.reviewableOrders().then((r) => r.data),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })
  const reviewableSet = new Set(reviewable ?? [])
  const [reviewOrder, setReviewOrder] = useState<Order | null>(null)

  return (
    <div className="lun-acc">
      <AccountSidebar />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
          <h1 className="display" style={{ fontSize: 40, margin: 0 }}>Mes commandes</h1>
          <button onClick={() => navigate('/catalogue')} className="btn btn-primary">
            <Icon name="cart" size={16} color="#fff" /> Aller en boutique
          </button>
        </div>
        {isLoading ? <LoadingSpinner /> : orders.length === 0 ? (
          <div className="card" style={{ padding: 48, textAlign: 'center' }}>
            <p style={{ color: 'var(--muted)', marginBottom: 16 }}>Aucune commande.</p>
            <button onClick={() => navigate('/catalogue')} className="btn btn-primary">Découvrir la boutique</button>
          </div>
        ) : (
          // Modèle « tableau » identique à l'admin : lignes en grille à colonnes
          // fixes → le conteneur .lun-table défile latéralement sur mobile au lieu
          // de déborder/tronquer (voir règle .lun-table dans pages.css).
          <div className="lun-table" style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--sh-sm)' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr 130px 120px 150px 40px', alignItems: 'center', gap: 14, padding: '13px 22px', fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', borderBottom: '1px solid var(--line-2)' }}>
              <span></span><span>Commande</span><span>Statut</span><span style={{ textAlign: 'right' }}>Total</span><span></span><span></span>
            </div>
            {orders.map((o, i) => {
              const canReview = reviewableSet.has(o._id)
              return (
                <div key={o._id} role="button" tabIndex={0} onClick={() => navigate(`/compte/commandes/${o._id}`)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/compte/commandes/${o._id}`) } }}
                  aria-label={`Commande ${o.orderNumber}, ${statusDisplay(o).label}, ${fmt(o.total)}`}
                  style={{ display: 'grid', gridTemplateColumns: '64px 1fr 130px 120px 150px 40px', alignItems: 'center', gap: 14, padding: '14px 22px', cursor: 'pointer', borderBottom: i < orders.length - 1 ? '1px solid var(--line-2)' : 'none' }}>
                  <div style={{ width: 56, height: 56, borderRadius: 'var(--r-sm)', overflow: 'hidden', flexShrink: 0, background: 'var(--ivory-2)' }}>
                    {o.items?.[0]?.image && <img src={o.items[0].image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>{o.orderNumber}</div>
                    <div className="serif" style={{ fontSize: 18, fontWeight: 600 }}>{o.items?.[0]?.name}{o.items?.length > 1 ? ` +${o.items.length - 1}` : ''}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{new Date(o.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                  </div>
                  <span className="tag" style={{ background: 'var(--ivory-2)', color: statusDisplay(o).color, fontWeight: 700, justifySelf: 'start' }}>● {statusDisplay(o).label}</span>
                  <div className="display" style={{ fontSize: 20, textAlign: 'right' }}>{fmt(o.total)}</div>
                  {/* Colonne dédiée « avis » : toujours réservée (hauteur de ligne
                      constante), le bouton n'apparaît que si la commande est notable. */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    {canReview && (
                      <button type="button" onClick={(e) => { e.stopPropagation(); setReviewOrder(o) }} className="btn btn-sm"
                        style={{ background: 'var(--coral-soft)', color: 'var(--coral-deep)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap' }}>
                        <Icon name="star" size={14} color="var(--gold)" fill="var(--gold)" sw={0} /> Donner mon avis
                      </button>
                    )}
                  </div>
                  <Icon name="chevr" size={18} color="var(--muted)" />
                </div>
              )
            })}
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
