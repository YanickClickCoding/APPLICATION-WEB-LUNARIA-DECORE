import { useState, useEffect, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import { ordersService } from '@/services/orders.service'
import { productsService } from '@/services/products.service'
import { useCartStore } from '@/stores/useCartStore'
import { reviewsService } from '@/services/reviews.service'
import { useToastStore } from '@/stores/useToastStore'
import type { Order, OrderStatus } from '@/types'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import ReviewModal from '@/components/reviews/ReviewModal'
import Receipt from '@/components/receipt/Receipt'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'

const STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'EN_ATTENTE', label: 'Commande reçue' },
  { key: 'CONFIRME', label: 'Confirmée' },
  { key: 'EN_PREPARATION', label: 'En préparation' },
  { key: 'PRET', label: 'Prête' },
  { key: 'EN_LIVRAISON', label: 'En route' },
  { key: 'LIVRE', label: 'Livrée' },
]

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const toast = useToastStore()
  const navigate = useNavigate()

  const { data: order, isLoading } = useQuery<Order>({
    queryKey: ['order', id],
    queryFn: () => ordersService.getById(id!).then((r) => r.data),
    enabled: !!id,
    // Suivi de commande : on veut TOUJOURS le statut à jour. Sans ça, le cache
    // pouvait afficher un vieux statut (ex. tout « gris ») alors que l'admin
    // avait fait évoluer la commande. On refetch à l'ouverture et au retour.
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })

  const cancel = useMutation({
    mutationFn: () => ordersService.cancel(id!),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['order', id] }); toast.success('Commande annulée') },
    onError: () => toast.error('Erreur', 'Annulation impossible.'),
  })

  // Peut-on encore laisser un avis sur cette commande (livrée + pas déjà notée) ?
  const { data: reviewableIds, refetch: refetchReviewable } = useQuery({
    queryKey: ['reviewable-orders'],
    queryFn: () => reviewsService.reviewableOrders().then((r) => r.data),
  })
  const [reviewOpen, setReviewOpen] = useState(false)
  const [cancelAsk, setCancelAsk] = useState(false)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [reordering, setReordering] = useState(false)
  const addProduct = useCartStore((st) => st.addProduct)

  // Statut précédent connu, pour détecter la transition « → Livrée » en direct.
  const prevStatus = useRef<OrderStatus | null>(null)
  // Garde-fou pour ne pas rouvrir le modal en boucle une fois qu'on l'a proposé.
  const autoPrompted = useRef(false)

  // Ouvre automatiquement le modal « Merci pour votre commande » (avis) quand
  // la commande PASSE à « Livrée » alors que le client est encore sur la page
  // (mise à jour temps réel via le socket → le statut du cache change).
  //
  // • Transition live (le statut passait de ≠LIVRE à LIVRE pendant qu'on est là)
  //   → ouverture immédiate.
  // • Page ouverte directement sur une commande DÉJÀ livrée et non notée
  //   → ouverture une seule fois (sessionStorage), pour ne pas harceler.
  // Si le client n'est PAS sur cette page au moment de la livraison, rien ne
  // s'ouvre : à sa prochaine visite, le sessionStorage n'existe pas encore donc
  // il verra le modal une fois — mais jamais d'ouverture « à distance ».
  useEffect(() => {
    if (!order || !id) { return }
    const prev = prevStatus.current
    prevStatus.current = order.status

    if (autoPrompted.current) return
    if (order.status !== 'LIVRE') return

    // Vraie transition temps réel : on avait déjà chargé un statut ≠ LIVRE.
    const liveTransition = prev != null && prev !== 'LIVRE'

    // À la livraison en direct, la liste des commandes « notables » a été
    // chargée AVANT que la commande soit livrée : elle ne contient pas encore
    // cet id. On la rafraîchit, l'effet se relancera quand la donnée arrive.
    if (!(reviewableIds ?? []).includes(id)) {
      if (liveTransition) refetchReviewable()
      return
    }

    if (!liveTransition) {
      // Cas « page ouverte sur commande déjà livrée » : une seule fois.
      let alreadyPrompted = false
      try { alreadyPrompted = sessionStorage.getItem(`lun-review-prompt-${id}`) === '1' } catch { /* noop */ }
      if (alreadyPrompted) return
    }

    autoPrompted.current = true
    try { sessionStorage.setItem(`lun-review-prompt-${id}`, '1') } catch { /* noop */ }
    setReviewOpen(true)
  }, [order, id, reviewableIds])

  /**
   * « Commander à nouveau » : remet les produits de la commande dans le panier
   * au PRIX et au STOCK actuels (relus sur le serveur), puis ouvre le panier.
   * Un produit retiré de la vente ou en rupture est ignoré et signalé ; les
   * prestations, sur devis, ne sont pas reprises.
   */
  const reorder = async () => {
    if (!order || reordering) return
    setReordering(true)
    let added = 0
    const missing: string[] = []
    try {
      for (const it of order.items) {
        if (!it.product) continue
        const productId = typeof it.product === 'string' ? it.product : it.product._id
        let product
        try {
          product = (await productsService.getById(String(productId))).data
        } catch {
          missing.push(it.name)
          continue
        }
        if (!product || product.isAvailable === false) { missing.push(it.name); continue }
        if (product.productType === 'BALLOON') {
          const size = product.balloonSizes?.find((sz) => sz.name === it.balloonSize)
          const enough = size && it.balloonBreakdown && Object.entries(it.balloonBreakdown)
            .every(([color, n]) => (Number(size.stockByColor?.[color]) || 0) >= n)
          if (!size || !it.balloonBreakdown || !enough) { missing.push(it.name); continue }
          addProduct(product, it.quantity, { size: size.name, breakdown: it.balloonBreakdown, price: size.price })
        } else {
          if ((Number(product.stock) || 0) <= 0) { missing.push(it.name); continue }
          addProduct(product, it.quantity)
        }
        added++
      }
    } finally {
      setReordering(false)
    }
    if (added > 0) toast.success('Ajouté au panier', `${added} article${added > 1 ? 's' : ''} de la commande ${order.orderNumber}`)
    if (missing.length) toast.error(added > 0 ? 'Certains articles ne sont plus disponibles' : 'Articles indisponibles', missing.join(', '))
  }

  if (isLoading) return <LoadingSpinner fullScreen />
  if (!order) return <div style={{ minHeight: '50vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><p style={{ color: 'var(--muted)' }}>Commande introuvable · <Link to="/compte/commandes" style={{ color: 'var(--coral)' }}>Retour</Link></p></div>

  const cancelled = order.status === 'ANNULE'
  const currentStep = STEPS.findIndex((s) => s.key === order.status)
  const canCancel = ['EN_ATTENTE', 'CONFIRME'].includes(order.status)
  // Une commande créée mais dont le paiement n'a pas encore été confirmé
  // (demande non validée sur le téléphone, échec…) reste EN_ATTENTE sans paiement CONFIRME.
  const paymentPending = !cancelled && order.status === 'EN_ATTENTE' && order.payment?.status !== 'CONFIRME'
  // Reçu disponible dès que la commande est réglée (paiement confirmé) ou livrée.
  const canReceipt = !cancelled && (order.payment?.status === 'CONFIRME' || order.status === 'LIVRE')

  return (
    <div style={{ maxWidth: 860, margin: '0 auto', padding: '40px 24px 64px' }}>
      <Link to="/compte/commandes" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--muted)', fontSize: 14, textDecoration: 'none', marginBottom: 20 }}>
        <Icon name="chevl" size={15} /> Mes commandes
      </Link>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="eyebrow">Suivi de commande</div>
          <h1 className="display" style={{ fontSize: 40, margin: '8px 0 0' }}>{order.orderNumber}</h1>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
          <div className="display" style={{ fontSize: 32, color: 'var(--coral)' }}>{fmt(order.total)}</div>
          {canReceipt && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {order.items.some((it) => it.product) && (
                <button onClick={reorder} disabled={reordering} className="btn btn-primary btn-sm">
                  <Icon name="cart" size={15} color="#fff" /> {reordering ? 'Un instant…' : 'Commander à nouveau'}
                </button>
              )}
              <button onClick={() => setReceiptOpen(true)} className="btn btn-ghost btn-sm">
                <Icon name="box" size={15} color="var(--ink)" /> Reçu
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Paiement en attente : la commande existe mais n'est pas encore réglée */}
      {paymentPending && (
        <div style={{ background: 'var(--gold-soft)', border: '1px solid var(--gold)', borderRadius: 'var(--r-md)', padding: 18, marginTop: 24, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <Icon name="shield" size={22} color="var(--gold)" />
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Paiement en attente</div>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>Cette commande n'est pas encore réglée. Finalisez le paiement pour qu'elle soit prise en charge.</div>
          </div>
          <button onClick={() => navigate(`/paiement/new?orderId=${order._id}&amount=${order.total}`)} className="btn btn-primary">
            Payer {fmt(order.total)}
          </button>
        </div>
      )}

      {/* Progression */}
      {!cancelled ? (
        <div className="card" style={{ padding: 28, marginTop: 24, boxShadow: 'var(--sh-sm)' }}>
          {STEPS.map((s, i) => {
            // Tant que le paiement n'est pas confirmé, aucune étape n'est validée
            // (on ne coche pas « Commande reçue » sur une commande non payée).
            const done = !paymentPending && i <= currentStep
            return (
              <div key={s.key} style={{ display: 'flex', gap: 16, paddingBottom: i < STEPS.length - 1 ? 24 : 0, position: 'relative' }}>
                {i < STEPS.length - 1 && <div style={{ position: 'absolute', left: 13, top: 28, bottom: 0, width: 2, background: done ? 'var(--coral)' : 'var(--line)' }} />}
                <div style={{ width: 28, height: 28, borderRadius: '50%', flexShrink: 0, zIndex: 1, background: done ? 'var(--coral)' : 'var(--ivory-2)', border: done ? 'none' : '2px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {done ? <Icon name="check" size={15} color="#fff" /> : <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--muted-2)' }} />}
                </div>
                <div style={{ fontSize: 15, fontWeight: done ? 700 : 600, color: done ? 'var(--ink)' : 'var(--muted-2)', paddingTop: 3 }}>{s.label}</div>
              </div>
            )
          })}
        </div>
      ) : (
        <div style={{ background: 'var(--coral-soft)', borderRadius: 'var(--r-md)', padding: 18, marginTop: 24, display: 'flex', alignItems: 'center', gap: 12, color: 'var(--coral-deep)' }}>
          <Icon name="close" size={20} color="var(--coral-deep)" /> Cette commande a été annulée.
        </div>
      )}

      {/* Articles */}
      <div className="card" style={{ overflow: 'hidden', marginTop: 24 }}>
        <div style={{ padding: '16px 22px', borderBottom: '1px solid var(--line-2)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icon name="box" size={16} color="var(--coral)" />
          <h2 className="serif" style={{ fontSize: 20, fontWeight: 600 }}>Articles ({order.items.length})</h2>
        </div>
        {order.items.map((it, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px 22px', borderBottom: i < order.items.length - 1 ? '1px solid var(--line-2)' : 'none' }}>
            <div style={{ width: 56, height: 56, borderRadius: 'var(--r-sm)', overflow: 'hidden', flexShrink: 0, background: 'var(--ivory-2)' }}>
              {it.image && <img src={it.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
            </div>
            <div style={{ flex: 1 }}>
              <div className="serif" style={{ fontSize: 17, fontWeight: 600 }}>{it.name}</div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Quantité : {it.quantity}</div>
              {it.balloonBreakdown && (
                <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>
                  {it.balloonSize ? `${it.balloonSize} · ` : ''}{Object.entries(it.balloonBreakdown).map(([c, n]) => `${c} ×${n}`).join(' · ')}
                </div>
              )}
            </div>
            <div style={{ fontWeight: 700 }}>{fmt(it.price * it.quantity)}</div>
          </div>
        ))}
        <div style={{ padding: '16px 22px', background: 'var(--ivory)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: 'var(--muted)', marginBottom: 8 }}><span>Sous-total</span><span>{fmt(order.subtotal)}</span></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: 'var(--muted)', marginBottom: 8 }}><span>Livraison</span><span>{order.deliveryFee === 0 ? 'Gratuit' : fmt(order.deliveryFee)}</span></div>
          {/* Remise : sans cette ligne, le total paraissait inférieur à
              « sous-total + livraison » sans explication. */}
          {order.discount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: '#1a7a43', fontWeight: 600, marginBottom: 8 }}>
              <span>Remise{order.promoCode ? ` (${order.promoCode})` : ''}</span><span>−{fmt(order.discount)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, paddingTop: 8, borderTop: '1px solid var(--line)' }}><span>Total</span><span className="display" style={{ fontSize: 22 }}>{fmt(order.total)}</span></div>
        </div>
      </div>

      {/* Avis : proposé quand la commande est livrée et pas encore notée. */}
      {order.status === 'LIVRE' && (reviewableIds ?? []).includes(order._id) && (
        <div className="card" style={{ marginTop: 24, padding: 22, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ width: 46, height: 46, borderRadius: '50%', background: 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Icon name="star" size={22} color="var(--gold)" fill="var(--gold)" sw={0} />
          </div>
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Content(e) de votre commande&nbsp;?</div>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>Partagez votre expérience — votre avis aide les autres clients.</div>
          </div>
          <button onClick={() => setReviewOpen(true)} className="btn btn-primary">Donner mon avis</button>
        </div>
      )}

      {canCancel && (
        <button onClick={() => setCancelAsk(true)} disabled={cancel.isPending}
          className="btn btn-ghost lun-btn-danger" style={{ width: '100%', marginTop: 20, borderColor: 'var(--coral)' }}>
          Annuler la commande
        </button>
      )}

      <ConfirmDialog
        open={cancelAsk}
        title="Annuler cette commande ?"
        message={`La commande ${order.orderNumber} sera annulée. Cette action est définitive.`}
        confirmLabel="Annuler la commande"
        cancelLabel="Garder ma commande"
        danger
        icon="close"
        onConfirm={() => { cancel.mutate(); setCancelAsk(false) }}
        onCancel={() => setCancelAsk(false)}
      />

      <ReviewModal
        open={reviewOpen}
        orderId={order._id}
        orderNumber={order.orderNumber}
        onClose={() => setReviewOpen(false)}
        onDone={() => refetchReviewable()}
      />

      {receiptOpen && <Receipt order={order} onClose={() => setReceiptOpen(false)} />}
    </div>
  )
}
