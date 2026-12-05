import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '@/services/api'
import Icon from '@/components/ui/Icon'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useToastStore } from '@/stores/useToastStore'
import Pagination from '@/components/admin/Pagination'
import type { Payment, User } from '@/types'

const fmt = (n: number) => {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace('.0', '') + ' M F'
  return (n ?? 0).toLocaleString('fr-FR') + ' F'
}

const STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: 'En attente', EN_COURS: 'En cours', CONFIRME: 'Réussi', ECHOUE: 'Échoué', REMBOURSE: 'Remboursé',
}
const STATUS_COLORS: Record<string, string> = {
  EN_ATTENTE: 'var(--gold)', EN_COURS: 'var(--gold)', CONFIRME: '#3ec47a', ECHOUE: 'var(--coral)', REMBOURSE: 'var(--muted)',
}
const TYPE_LABELS: Record<string, string> = { COMMANDE: 'Total', ACOMPTE: 'Acompte', SOLDE: 'Solde' }
const FILTERS: [string, string][] = [
  ['', 'Tous'],
  ['EN_ATTENTE', 'En attente'],
  ['CONFIRME', 'Réussis'],
  ['ECHOUE', 'Échoués'],
  ['REMBOURSE', 'Remboursés'],
]
const PAGE_SIZE = 20

interface AdminPayment extends Payment {
  client?: Pick<User, 'firstName' | 'lastName' | 'phone'>
  order?: { orderNumber: string }
  createdAt: string
}
interface PayStats { collected: number; pending: number }

function fmtDate(d?: string) {
  return d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }) : '—'
}

export default function AdminPayments() {
  const qc = useQueryClient()
  const toast = useToastStore()
  const [statusFilter, setStatusFilter] = useState('')
  const [methodFilter, setMethodFilter] = useState('') // '' | 'CASH' | 'ONLINE'
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  // Confirmation stylée LUNARIA (jamais de confirm() natif du navigateur).
  const [ask, setAsk] = useState<{ kind: 'refund' | 'confirm'; payment: AdminPayment } | null>(null)

  const { data: stats } = useQuery<PayStats>({
    queryKey: ['admin-pay-stats'],
    queryFn: () => api.get<PayStats>('/payments/admin/stats').then((r) => r.data),
  })
  const { data, isLoading } = useQuery({
    queryKey: ['admin-payments', statusFilter, methodFilter, page],
    queryFn: () => api.get('/payments/admin/all', { params: { page, limit: PAGE_SIZE, status: statusFilter || undefined, method: methodFilter || undefined } }).then((r) => r.data),
  })

  const applyFilter = (v: string) => { setStatusFilter(v); setPage(1) }

  const confirm = useMutation({
    mutationFn: (id: string) => api.patch(`/payments/${id}/confirm`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-payments'] }); qc.invalidateQueries({ queryKey: ['admin-pay-stats'] }); toast.success('Paiement confirmé') },
    onError: () => toast.error('Erreur', 'Confirmation impossible'),
  })
  const refund = useMutation({
    mutationFn: (id: string) => api.patch(`/payments/${id}/refund`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-payments'] }); qc.invalidateQueries({ queryKey: ['admin-pay-stats'] }); toast.success('Paiement remboursé') },
    onError: () => toast.error('Erreur', 'Remboursement impossible'),
  })

  const allRows: AdminPayment[] = data?.data ?? []
  const total: number = data?.total ?? 0
  const totalPages: number = data?.totalPages ?? 1
  // Recherche live (filtre les lignes de la page courante par n° commande / client).
  const q = search.trim().toLowerCase()
  const rows = !q ? allRows : allRows.filter((p) => {
    const who = `${p.client?.firstName ?? ''} ${p.client?.lastName ?? ''}`.toLowerCase()
    return (p.order?.orderNumber ?? '').toLowerCase().includes(q) || who.includes(q)
  })

  const kpis: [string, string, string][] = [
    ['Encaissé', fmt(stats?.collected ?? 0), 'var(--coral)'],
    ['En attente', `${stats?.pending ?? 0} paiement${(stats?.pending ?? 0) > 1 ? 's' : ''}`, 'var(--gold)'],
  ]

  return (
    <div className="lun-admin-page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 22, gap: 14, flexWrap: 'wrap' }}>
        <div>
          <h1 className="display" style={{ fontSize: 36, margin: '0 0 6px' }}>Paiements</h1>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>Via KKiaPay · MTN MoMo, Moov Money & Celtiis Cash</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {FILTERS.map(([v, l]) => (
              <button key={v} type="button" onClick={() => applyFilter(v)} aria-pressed={statusFilter === v} className={`chip ${statusFilter === v ? 'chip-active' : ''}`} style={{ fontSize: 12.5, padding: '7px 14px', cursor: 'pointer', font: 'inherit' }}>{l}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {([['', 'Tous modes'], ['ONLINE', 'En ligne'], ['CASH', 'Espèces']] as const).map(([v, l]) => (
              <button key={v} type="button" onClick={() => { setMethodFilter(v); setPage(1) }} aria-pressed={methodFilter === v} className={`chip ${methodFilter === v ? 'chip-active' : ''}`} style={{ fontSize: 12.5, padding: '7px 14px', cursor: 'pointer', font: 'inherit' }}>{l}</button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ position: 'relative', maxWidth: 360, marginBottom: 18 }}>
        <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', display: 'flex' }}><Icon name="search" size={16} color="var(--muted-2)" /></span>
        <input className="field" style={{ paddingLeft: 40 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher (n° commande, client)…" />
      </div>

      <div className="lun-pay-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, marginBottom: 22 }}>
        {kpis.map(([l, v, c]) => (
          <div key={l} style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', padding: '18px 22px' }}>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>{l}</div>
            <div className="display" style={{ fontSize: 30, marginTop: 4, color: c }}>{v}</div>
          </div>
        ))}
      </div>

      <div className="lun-table" style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '90px 150px 160px 110px 90px 130px 120px 150px', padding: '14px 24px', fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', borderBottom: '1px solid var(--line-2)' }}>
          <span>Date</span><span>Commande</span><span>Client</span><span>Moyen</span><span>Type</span><span>Montant</span><span>Statut</span><span>Action</span>
        </div>
        {isLoading ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--muted)' }}>Chargement…</div>
        ) : rows.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--muted)' }}>Aucun paiement {search ? 'pour cette recherche' : statusFilter ? 'pour ce filtre' : ''}.</div>
        ) : rows.map((p, i) => (
          <div key={p._id} style={{ display: 'grid', gridTemplateColumns: '90px 150px 160px 110px 90px 130px 120px 150px', alignItems: 'center', padding: '14px 24px', borderBottom: i < rows.length - 1 ? '1px solid var(--line-2)' : 'none', fontSize: 13.5 }}>
            <span style={{ color: 'var(--muted)' }}>{fmtDate(p.createdAt)}</span>
            <span className="mono" style={{ fontSize: 12.5, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.order?.orderNumber ?? '—'}</span>
            <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.client ? `${p.client.firstName} ${p.client.lastName?.[0] ?? ''}.` : '—'}</span>
            <span>
              {p.method === 'CASH' ? (
                <span className="tag" style={{ background: '#fff4e0', color: '#8a5a10', fontWeight: 700 }}>Espèces</span>
              ) : (
                <span className="tag" style={{ background: '#eef4ff', color: '#3a5bbf', fontWeight: 700 }}>
                  {p.method === 'MTN_MOMO' ? 'MTN MoMo' : p.method === 'MOOV_MONEY' ? 'Moov Money' : 'En ligne'}
                </span>
              )}
            </span>
            <span style={{ color: 'var(--muted)' }}>{TYPE_LABELS[p.type] ?? p.type}</span>
            <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{fmt(p.amount)}</span>
            <span className="tag" style={{ background: 'var(--ivory-2)', color: STATUS_COLORS[p.status] ?? 'var(--muted)', fontWeight: 700, justifySelf: 'start' }}>● {STATUS_LABELS[p.status] ?? p.status}</span>
            <span>
              {['EN_ATTENTE', 'EN_COURS'].includes(p.status) && (
                <button onClick={() => setAsk({ kind: 'confirm', payment: p })} disabled={confirm.isPending} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12.5, fontWeight: 600, color: '#3ec47a', whiteSpace: 'nowrap', padding: 0 }}>
                  {p.method === 'CASH' ? 'Marquer encaissé' : 'Confirmer'}
                </button>
              )}
              {p.status === 'CONFIRME' && (
                <button onClick={() => setAsk({ kind: 'refund', payment: p })} disabled={refund.isPending} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12.5, fontWeight: 600, color: 'var(--muted)' }}>Rembourser</button>
              )}
            </span>
          </div>
        ))}
      </div>

      <Pagination page={page} totalPages={totalPages} onChange={setPage} total={total} pageSize={PAGE_SIZE} />

      <ConfirmDialog
        open={!!ask}
        title={ask?.kind === 'refund' ? 'Rembourser ce paiement ?' : ask?.payment.method === 'CASH' ? 'Marquer ce paiement encaissé ?' : 'Confirmer ce paiement ?'}
        message={ask ? `${fmt(ask.payment.amount)} · ${ask.payment.client ? `${ask.payment.client.firstName} ${ask.payment.client.lastName ?? ''}` : 'Client'}${ask.payment.order?.orderNumber ? ` · ${ask.payment.order.orderNumber}` : ''}` : undefined}
        confirmLabel={ask?.kind === 'refund' ? 'Rembourser' : ask?.payment.method === 'CASH' ? 'Marquer encaissé' : 'Confirmer'}
        danger={ask?.kind === 'refund'}
        icon={ask?.kind === 'refund' ? 'card' : 'check'}
        onConfirm={() => { if (ask) { (ask.kind === 'refund' ? refund : confirm).mutate(ask.payment._id); setAsk(null) } }}
        onCancel={() => setAsk(null)}
      />
    </div>
  )
}
