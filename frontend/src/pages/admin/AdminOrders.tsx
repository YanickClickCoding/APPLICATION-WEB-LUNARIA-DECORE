import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Receipt from '@/components/receipt/Receipt'
import api from '@/services/api'
import { useToastStore } from '@/stores/useToastStore'
import type { Order, OrderStatus } from '@/types'
import { clickable } from '@/hooks/useClickable'
import { useDebounce } from '@/hooks/useDebounce'
import Pagination from '@/components/admin/Pagination'
import { adminName } from '@/utils/displayName'

const fmt = (n: number) => (n ?? 0).toLocaleString('fr-FR') + ' F'

const STATUS_FLOW: OrderStatus[] = ['EN_ATTENTE', 'CONFIRME', 'EN_PREPARATION', 'PRET', 'EN_LIVRAISON', 'LIVRE']
const STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: 'En attente', CONFIRME: 'Confirmé', EN_PREPARATION: 'En préparation',
  PRET: 'Prêt', EN_LIVRAISON: 'En route', LIVRE: 'Livré', ANNULE: 'Annulé',
}
const STATUS_COLORS: Record<string, string> = {
  EN_ATTENTE: 'var(--muted)', CONFIRME: '#3b82f6', EN_PREPARATION: 'var(--gold)',
  PRET: '#8b5cf6', EN_LIVRAISON: 'var(--coral)', LIVRE: '#3ec47a', ANNULE: '#ef4444',
}
// Tous les états d'une commande sont proposés comme filtre (dans l'ordre du flux).
const FILTERS: [string, string][] = [
  ['', 'Toutes'],
  ['EN_ATTENTE', 'En attente'],
  ['CONFIRME', 'Confirmées'],
  ['EN_PREPARATION', 'En préparation'],
  ['PRET', 'Prêtes'],
  ['EN_LIVRAISON', 'En route'],
  ['LIVRE', 'Livrées'],
  ['ANNULE', 'Annulées'],
]
const PAGE_SIZE = 20

function fmtDate(d?: string) {
  return d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
}

// ─── Vue Détail ──────────────────────────────────────────────────────────
function OrderDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient()
  const toast = useToastStore()
  const [cancelAsk, setCancelAsk] = useState(false)
  const [cashAsk, setCashAsk] = useState(false)
  const [receiptOpen, setReceiptOpen] = useState(false)

  const { data: order, isLoading } = useQuery<Order>({
    queryKey: ['admin-order', id],
    queryFn: () => api.get<Order>(`/orders/${id}`).then((r) => r.data),
  })

  const errMsg = (e: unknown, fallback: string) =>
    (e as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback

  const updateStatus = useMutation({
    mutationFn: (status: string) => api.patch(`/orders/${id}/status`, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-order', id] })
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
      toast.success('Statut mis à jour')
    },
    onError: (e) => toast.error('Mise à jour impossible', errMsg(e, 'Réessayez.')),
  })

  // Encaissement espèces direct sur la commande (retrait boutique / livraison
  // payée en main propre) : crée + confirme le paiement, débloque « Livré ».
  const recordCash = useMutation({
    mutationFn: () => api.post(`/payments/orders/${id}/cash`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-order', id] })
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
      toast.success('Paiement espèces encaissé')
    },
    onError: (e) => toast.error('Encaissement impossible', errMsg(e, 'Réessayez.')),
  })

  if (isLoading || !order) return <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted)' }}>Chargement…</div>

  const idx = STATUS_FLOW.indexOf(order.status as OrderStatus)
  const nextStatus = idx >= 0 && idx < STATUS_FLOW.length - 1 ? STATUS_FLOW[idx + 1] : null

  return (
    <div className="lun-admin-page">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13, color: 'var(--muted)', marginBottom: 6 }}>
        <span onClick={onBack} style={{ cursor: 'pointer' }}>Commandes</span>
        <Icon name="chevr" size={14} color="var(--muted)" />
        <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{order.orderNumber}</span>
      </div>
      <div className="lun-order-head">
        <div className="lun-order-head-info">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <h1 className="display lun-order-num" style={{ fontSize: 38, margin: 0 }}>{order.orderNumber}</h1>
            <span className="tag" style={{ background: 'var(--ivory-2)', color: STATUS_COLORS[order.status], fontWeight: 700 }}>● {STATUS_LABELS[order.status]}</span>
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 4 }}>
            Passée le {fmtDate(order.createdAt)} · {order.client?.firstName} {order.client?.lastName}
          </div>
        </div>
        <div className="lun-order-head-actions">
          {(order.payment?.status === 'CONFIRME' || order.status === 'LIVRE') && order.status !== 'ANNULE' && (
            <button onClick={() => setReceiptOpen(true)} className="btn btn-ghost btn-sm">
              <Icon name="box" size={15} color="var(--ink)" /> Reçu
            </button>
          )}
          {order.status !== 'ANNULE' && order.status !== 'LIVRE' && (
            <button onClick={() => setCancelAsk(true)} className="btn btn-ghost btn-sm lun-btn-danger">Annuler</button>
          )}
          {order.payment?.status !== 'CONFIRME' && order.status !== 'ANNULE' && order.status !== 'LIVRE' && (
            <button onClick={() => setCashAsk(true)} disabled={recordCash.isPending} className="btn btn-ghost btn-sm">
              <Icon name="card" size={15} color="var(--ink)" /> Encaisser espèces
            </button>
          )}
          {nextStatus && (
            <button onClick={() => updateStatus.mutate(nextStatus)} disabled={updateStatus.isPending} className="btn btn-dark btn-sm">
              Passer à « {STATUS_LABELS[nextStatus]} »
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: '1.6 1 320px' }}>
          <div style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', overflow: 'hidden', marginBottom: 20 }}>
            <div style={{ padding: '16px 22px', borderBottom: '1px solid var(--line-2)', fontSize: 15, fontWeight: 700, fontFamily: 'var(--serif)' }}>Articles</div>
            {order.items.map((it, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 22px', borderBottom: i < order.items.length - 1 ? '1px solid var(--line-2)' : 'none' }}>
                <div style={{ width: 48, height: 48, borderRadius: 'var(--r-sm)', overflow: 'hidden', background: 'var(--ivory-2)', flexShrink: 0 }}>
                  {it.image && <img src={it.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                </div>
                <div style={{ flex: 1 }}>
                  <div className="serif" style={{ fontSize: 18, fontWeight: 600 }}>{it.name}</div>
                  {it.selectedOptions?.length ? <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{it.selectedOptions.join(' · ')}</div> : null}
                  {it.balloonBreakdown && (
                    <div style={{ fontSize: 12.5, color: 'var(--coral-deep)', fontWeight: 600, marginTop: 2 }}>
                      {it.balloonSize ? `${it.balloonSize} · ` : ''}{Object.entries(it.balloonBreakdown).map(([c, n]) => `${c} ×${n}`).join(' · ')}
                    </div>
                  )}
                </div>
                <span style={{ fontSize: 13.5, color: 'var(--muted)' }}>×{it.quantity}</span>
                <span style={{ fontWeight: 700, width: 100, textAlign: 'right' }}>{fmt(it.price * it.quantity)}</span>
              </div>
            ))}
          </div>
          <div style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', padding: 22 }}>
            <div style={{ fontSize: 15, fontWeight: 700, fontFamily: 'var(--serif)', marginBottom: 18 }}>Livraison</div>
            <div style={{ fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.7 }}>
              <div><strong style={{ color: 'var(--ink)' }}>Type :</strong> {order.deliveryType === 'DOMICILE' ? 'Livraison à domicile' : order.deliveryType === 'RETRAIT_BOUTIQUE' ? 'Retrait en boutique' : 'Installation sur site'}</div>
              {order.deliveryAddress && (
                <div><strong style={{ color: 'var(--ink)' }}>Adresse :</strong> {order.deliveryAddress.quartier}, {order.deliveryAddress.ville} {order.deliveryAddress.indications ? `(${order.deliveryAddress.indications})` : ''}</div>
              )}
              {order.notes && <div><strong style={{ color: 'var(--ink)' }}>Notes :</strong> {order.notes}</div>}
            </div>
          </div>
        </div>

        <div style={{ flex: '1 1 280px' }}>
          <div style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', padding: 22, marginBottom: 20 }}>
            <div style={{ fontSize: 15, fontWeight: 700, fontFamily: 'var(--serif)', marginBottom: 14 }}>Client</div>
            <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 10 }}>{order.client?.firstName} {order.client?.lastName}</div>
            {order.client?.phone && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, color: 'var(--muted)', marginBottom: 8 }}>
                <Icon name="phone" size={16} color="var(--coral)" /> {order.client.phone}
              </div>
            )}
            {order.deliveryAddress?.phone && order.deliveryAddress.phone !== order.client?.phone && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, color: 'var(--muted)' }}>
                <Icon name="pin" size={16} color="var(--coral)" /> {order.deliveryAddress.phone}
              </div>
            )}
          </div>

          <div style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', padding: 22 }}>
            <div style={{ fontSize: 15, fontWeight: 700, fontFamily: 'var(--serif)', marginBottom: 14 }}>Paiement</div>
            {[['Sous-total', fmt(order.subtotal)], ['Livraison', fmt(order.deliveryFee)], ...(order.discount ? [['Réduction', '−' + fmt(order.discount)]] : [])].map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 9, color: k === 'Réduction' ? 'var(--coral)' : 'var(--ink)' }}>
                <span style={{ color: 'var(--muted)' }}>{k}</span><span style={{ fontWeight: 600 }}>{v}</span>
              </div>
            ))}
            <hr className="divider" style={{ margin: '8px 0 12px' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: order.payment ? 14 : 0 }}>
              <span style={{ fontWeight: 700 }}>Total</span><span className="display" style={{ fontSize: 26 }}>{fmt(order.total)}</span>
            </div>
            {order.payment && (
              <div style={{ background: 'var(--ivory)', borderRadius: 'var(--r-sm)', padding: '12px 14px', fontSize: 13, display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>{order.payment.method === 'MTN_MOMO' ? 'MTN MoMo' : order.payment.method === 'MOOV_MONEY' ? 'Moov Money' : order.payment.method === 'CASH' ? 'Espèces' : 'KKiaPay'}</span>
                <span style={{ fontWeight: 700, color: order.payment.status === 'CONFIRME' ? '#3ec47a' : 'var(--gold)' }}>
                  {order.payment.status === 'CONFIRME' ? 'Payé' : 'En attente'} · {fmt(order.payment.amount)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {receiptOpen && <Receipt order={order} onClose={() => setReceiptOpen(false)} />}

      <ConfirmDialog
        open={cashAsk}
        title="Encaisser en espèces ?"
        message={`Confirmez avoir reçu ${fmt(order.total)} en espèces pour la commande ${order.orderNumber}. Le paiement sera marqué comme réglé.`}
        confirmLabel="Oui, encaissé"
        cancelLabel="Retour"
        icon="card"
        onConfirm={() => { recordCash.mutate(); setCashAsk(false) }}
        onCancel={() => setCashAsk(false)}
      />

      <ConfirmDialog
        open={cancelAsk}
        title="Annuler cette commande ?"
        message={`La commande ${order.orderNumber} sera annulée.`}
        confirmLabel="Annuler la commande"
        cancelLabel="Retour"
        danger
        icon="close"
        onConfirm={() => { updateStatus.mutate('ANNULE'); setCancelAsk(false) }}
        onCancel={() => setCancelAsk(false)}
      />
    </div>
  )
}

// ─── Vue Liste ───────────────────────────────────────────────────────────
export default function AdminOrders() {
  const navigate = useNavigate()
  // L'id sélectionné vient de l'URL (/admin/commandes/:id) : permet l'accès
  // direct depuis le dashboard et le bon fonctionnement du bouton « retour ».
  const { id: selectedId } = useParams<{ id: string }>()
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  // Recherche « au fur et à mesure » : on interroge le serveur 300 ms après la
  // dernière frappe (évite une requête par caractère).
  const debouncedSearch = useDebounce(search, 300)

  const { data, isLoading } = useQuery({
    queryKey: ['admin-orders', statusFilter, debouncedSearch, page],
    queryFn: () => api.get('/orders/admin/all', { params: { page, limit: PAGE_SIZE, status: statusFilter || undefined, search: debouncedSearch || undefined } }).then((r) => r.data),
  })

  if (selectedId) return <OrderDetail id={selectedId} onBack={() => navigate('/admin/commandes')} />

  const orders: Order[] = data?.data ?? []
  const total: number = data?.total ?? 0
  const totalPages: number = data?.totalPages ?? 1

  // Change de filtre ou de recherche : on revient à la page 1.
  const applyFilter = (v: string) => { setStatusFilter(v); setPage(1) }
  const onSearch = (v: string) => { setSearch(v); setPage(1) }

  return (
    <div className="lun-admin-page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, gap: 14, flexWrap: 'wrap' }}>
        <div>
          <h1 className="display" style={{ fontSize: 36, margin: 0 }}>Commandes</h1>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{total} commande{total > 1 ? 's' : ''}</div>
        </div>
        <div style={{ position: 'relative', minWidth: 260, flex: '0 1 320px' }}>
          <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', display: 'flex' }}><Icon name="search" size={16} color="var(--muted-2)" /></span>
          <input className="field" style={{ paddingLeft: 40 }} value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Rechercher par n° de commande…" />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {FILTERS.map(([v, l]) => (
          <span key={v} onClick={() => applyFilter(v)} className={`chip ${statusFilter === v ? 'chip-active' : ''}`} style={{ fontSize: 12.5, padding: '7px 14px', cursor: 'pointer' }}>{l}</span>
        ))}
      </div>

      <div className="lun-table" style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '140px 130px 160px minmax(200px, 1fr) 120px 130px', padding: '14px 24px', fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', borderBottom: '1px solid var(--line-2)' }}>
          <span>Réf.</span><span>Date</span><span>Client</span><span>Articles</span><span>Total</span><span>Statut</span>
        </div>
        {isLoading ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--muted)' }}>Chargement…</div>
        ) : orders.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--muted)' }}>Aucune commande {search ? 'pour cette recherche' : statusFilter ? 'pour ce filtre' : ''}.</div>
        ) : orders.map((o, i) => (
          <div key={o._id} {...clickable(() => navigate(`/admin/commandes/${o._id}`), `Commande ${o.orderNumber}`)} style={{ display: 'grid', gridTemplateColumns: '140px 130px 160px minmax(200px, 1fr) 120px 130px', alignItems: 'center', padding: '14px 24px', borderBottom: i < orders.length - 1 ? '1px solid var(--line-2)' : 'none', fontSize: 14, cursor: 'pointer' }}>
            <span className="mono" style={{ fontSize: 12.5, color: 'var(--muted)' }}>{o.orderNumber}</span>
            <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>{fmtDate(o.createdAt)}</span>
            <span style={{ fontWeight: 600 }}>{adminName(o.client)}</span>
            <span style={{ color: 'var(--muted)' }}>{o.items?.[0]?.name}{o.items?.length > 1 ? ` +${o.items.length - 1}` : ''}</span>
            <span style={{ fontWeight: 700 }}>{fmt(o.total)}</span>
            <span className="tag" style={{ background: 'var(--ivory-2)', color: STATUS_COLORS[o.status] ?? 'var(--muted)', fontWeight: 700, justifySelf: 'start' }}>● {STATUS_LABELS[o.status] ?? o.status}</span>
          </div>
        ))}
      </div>

      <Pagination page={page} totalPages={totalPages} onChange={setPage} total={total} pageSize={PAGE_SIZE} />
    </div>
  )
}
