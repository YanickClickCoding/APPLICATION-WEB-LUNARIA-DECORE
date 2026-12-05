import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import { ordersService } from '@/services/orders.service'
import { reviewsService } from '@/services/reviews.service'
import { AccountSidebar } from './AccountPage'
import GuestAccountCard from '@/components/account/GuestAccountCard'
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
        {/* Commande sans compte : invitation à finaliser (rien pour un compte complet). */}
        <GuestAccountCard style={{ marginBottom: 24 }} />
        {isLoading ? <LoadingSpinner /> : orders.length === 0 ? (
          <div className="card" style={{ padding: 48, textAlign: 'center' }}>
            <p style={{ color: 'var(--muted)', marginBottom: 16 }}>Aucune commande.</p>
            <button onClick={() => navigate('/catalogue')} className="btn btn-primary">Découvrir la boutique</button>
          </div>
        ) : (
          // Liste responsive : grille à colonnes (desktop) qui bascule en cartes
          // empilées sur mobile (voir .lun-orders dans pages.css) — plus de
          // débordement horizontal ni de total tronqué.
          <div className="lun-orders" style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--sh-sm)' }}>
            <div className="lun-orders-head">
              <span></span><span>Commande</span><span>Statut</span><span style={{ textAlign: 'right' }}>Total</span><span></span><span></span>
            </div>
            {orders.map((o, i) => {
              const canReview = reviewableSet.has(o._id)
              const sd = statusDisplay(o)
              return (
                <div key={o._id} role="button" tabIndex={0} onClick={() => navigate(`/compte/commandes/${o._id}`)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/compte/commandes/${o._id}`) } }}
                  aria-label={`Commande ${o.orderNumber}, ${sd.label}, ${fmt(o.total)}`}
                  className="lun-orders-row"
                  style={{ borderBottom: i < orders.length - 1 ? '1px solid var(--line-2)' : 'none' }}>
                  <div className="lun-orders-thumb">
                    {o.items?.[0]?.image && <img src={o.items[0].image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                  </div>
                  <div className="lun-orders-info" style={{ minWidth: 0 }}>
                    <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>{o.orderNumber}</div>
                    <div className="serif" style={{ fontSize: 18, fontWeight: 600 }}>{o.items?.[0]?.name}{o.items?.length > 1 ? ` +${o.items.length - 1}` : ''}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{new Date(o.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                  </div>
                  <span className="tag lun-orders-status" style={{ background: 'var(--ivory-2)', color: sd.color, fontWeight: 700, justifySelf: 'start' }}>● {sd.label}</span>
                  <div className="display lun-orders-total">{fmt(o.total)}</div>
                  {/* Colonne « avis » : le bouton n'apparaît que si la commande est notable. */}
                  <div className="lun-orders-review">
                    {canReview && (
                      <button type="button" onClick={(e) => { e.stopPropagation(); setReviewOrder(o) }} className="lun-review-link"
                        aria-label={`Donner mon avis sur la commande ${o.orderNumber}`}>
                        <Icon name="star" size={13} color="var(--gold)" fill="var(--gold)" sw={0} /> Donner mon avis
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
