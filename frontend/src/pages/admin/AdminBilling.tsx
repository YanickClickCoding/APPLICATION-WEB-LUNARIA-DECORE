import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import Pagination from '@/components/admin/Pagination'
import Receipt from '@/components/receipt/Receipt'
import { billingService } from '@/services/billing.service'
import type { Order } from '@/types'

const fmt = (n: number) => (Math.round(n) || 0).toLocaleString('fr-FR') + ' F'
const fmtDate = (d?: string) =>
  d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: '2-digit' }) : '—'

const PAGE_SIZE = 25

// Périodes proposées. `days: null` = tout l'historique.
const PERIODS: [string, number | null][] = [
  ['7 jours', 7],
  ['30 jours', 30],
  ['90 jours', 90],
  ['Tout', null],
]

/** Date ISO d'il y a N jours (début de journée), ou undefined pour « tout ». */
function since(days: number | null) {
  if (days === null) return undefined
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

export default function AdminBilling() {
  const [params, setParams] = useSearchParams()
  const [periodIdx, setPeriodIdx] = useState(1) // 30 jours par défaut
  const [page, setPage] = useState(1)
  // Commande dont on affiche la facture imprimable.
  const [invoice, setInvoice] = useState<Order | null>(null)

  const from = useMemo(() => since(PERIODS[periodIdx][1]), [periodIdx])

  const { data, isLoading } = useQuery({
    queryKey: ['admin-billing', from, page],
    queryFn: () => billingService.getBilling({ from, page, limit: PAGE_SIZE }).then((r) => r.data),
  })

  const { data: products } = useQuery({
    queryKey: ['admin-billing-products', from],
    queryFn: () => billingService.getProductProfitability({ from, limit: 10 }).then((r) => r.data),
  })

  const rows = data?.data ?? []
  const s = data?.summary

  // Arrivée depuis une notification « Bénéfice sur LUN-… » : on ouvre
  // directement la facture de la commande concernée.
  const focusId = params.get('commande')
  const focused = focusId ? rows.find((o) => o._id === focusId) : undefined

  const kpis: [string, string, string][] = [
    ['Chiffre d’affaires', fmt(s?.revenue ?? 0), 'var(--ink)'],
    ['Coût des marchandises', fmt(s?.cost ?? 0), 'var(--muted)'],
    [
      (s?.profit ?? 0) < 0 ? 'Perte' : 'Bénéfice',
      fmt(s?.profit ?? 0),
      (s?.profit ?? 0) < 0 ? 'var(--coral-deep)' : '#1a7a43',
    ],
    ['Marge moyenne', `${s?.margin ?? 0} %`, 'var(--gold)'],
  ]

  return (
    <div className="lun-admin-page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 22, gap: 14, flexWrap: 'wrap' }}>
        <div>
          <h1 className="display" style={{ fontSize: 36, margin: '0 0 6px' }}>Facturation</h1>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>
            Bénéfices et pertes sur les ventes encaissées · livraison exclue
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {PERIODS.map(([label], i) => (
            <button key={label} type="button" onClick={() => { setPeriodIdx(i); setPage(1) }}
              aria-pressed={periodIdx === i}
              className={`chip ${periodIdx === i ? 'chip-active' : ''}`}
              style={{ fontSize: 12.5, padding: '7px 14px', cursor: 'pointer', font: 'inherit' }}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Totaux de période */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, marginBottom: 18 }}>
        {kpis.map(([l, v, c]) => (
          <div key={l} style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', padding: '18px 22px' }}>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>{l}</div>
            <div className="display" style={{ fontSize: 30, marginTop: 4, color: c }}>{v}</div>
          </div>
        ))}
      </div>

      {/* Avertissement honnête : sans prix d'achat, le bénéfice est surévalué. */}
      {!!s?.incomplete && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderRadius: 'var(--r-md)', background: '#fff4e0', border: '1px solid #f0d9a8', marginBottom: 18, fontSize: 13 }}>
          <Icon name="box" size={16} color="#8a5a10" />
          <span style={{ color: '#8a5a10' }}>
            {s.incomplete} commande{s.incomplete > 1 ? 's' : ''} contien{s.incomplete > 1 ? 'nent' : 't'} un article sans prix d'achat :
            le bénéfice affiché est <strong>surévalué</strong>. Renseignez le prix d'achat dans la fiche produit.
          </span>
        </div>
      )}

      {/* Tableau des ventes */}
      <div className="lun-table" style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', overflow: 'hidden', marginBottom: 26 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '90px 150px 160px 120px 120px 120px 90px 110px', padding: '14px 24px', fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', borderBottom: '1px solid var(--line-2)' }}>
          <span>Date</span><span>Commande</span><span>Client</span><span>Vendu</span><span>Coût</span><span>Bénéfice</span><span>Marge</span><span>Actions</span>
        </div>
        {isLoading ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--muted)' }}>Chargement…</div>
        ) : rows.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--muted)' }}>
            Aucune vente encaissée sur cette période.
          </div>
        ) : rows.map((o, i) => {
          const revenue = o.subtotal - (o.discount ?? 0)
          const profit = o.profit ?? 0
          const margin = revenue > 0 ? Math.round((profit / revenue) * 100) : 0
          const perte = profit < 0
          return (
            <div key={o._id}
              style={{ display: 'grid', gridTemplateColumns: '90px 150px 160px 120px 120px 120px 90px 110px', alignItems: 'center', padding: '14px 24px', borderBottom: i < rows.length - 1 ? '1px solid var(--line-2)' : 'none', fontSize: 13.5, background: o._id === focusId ? 'var(--coral-soft)' : undefined }}>
              <span style={{ color: 'var(--muted)' }}>{fmtDate(o.createdAt)}</span>
              <span className="mono" style={{ fontSize: 12.5, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.orderNumber}</span>
              <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {o.client ? `${o.client.firstName} ${o.client.lastName?.[0] ?? ''}.` : '—'}
              </span>
              <span style={{ whiteSpace: 'nowrap' }}>{fmt(revenue)}</span>
              <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{fmt(o.totalCost ?? 0)}</span>
              <span style={{ fontWeight: 700, whiteSpace: 'nowrap', color: perte ? 'var(--coral-deep)' : '#1a7a43' }}>
                {perte ? '−' : '+'}{fmt(Math.abs(profit))}
                {o.profitIncomplete && (
                  <span title="Prix d'achat manquant sur un article : chiffre partiel" style={{ color: 'var(--gold)', marginLeft: 4 }}>*</span>
                )}
              </span>
              <span style={{ color: perte ? 'var(--coral-deep)' : 'var(--muted)' }}>{margin} %</span>
              <span>
                <button type="button" onClick={() => setInvoice(o)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12.5, fontWeight: 600, color: 'var(--coral)', padding: 0, whiteSpace: 'nowrap' }}>
                  Facture
                </button>
              </span>
            </div>
          )
        })}
      </div>

      <Pagination page={page} totalPages={data?.totalPages ?? 1} onChange={setPage} total={data?.total ?? 0} pageSize={PAGE_SIZE} />

      {/* Rentabilité par produit */}
      <h2 className="serif" style={{ fontSize: 24, fontWeight: 600, margin: '30px 0 14px' }}>Produits les plus rentables</h2>
      <div className="lun-table" style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px 130px 130px 130px 90px', padding: '14px 24px', fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', borderBottom: '1px solid var(--line-2)' }}>
          <span>Produit</span><span>Vendus</span><span>Chiffre d'affaires</span><span>Coût</span><span>Bénéfice</span><span>Marge</span>
        </div>
        {!products?.length ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--muted)' }}>
            Aucun produit vendu sur cette période.
          </div>
        ) : products.map((p, i) => {
          const perte = p.profit < 0
          return (
            <div key={p._id} style={{ display: 'grid', gridTemplateColumns: '1fr 90px 130px 130px 130px 90px', alignItems: 'center', padding: '14px 24px', borderBottom: i < products.length - 1 ? '1px solid var(--line-2)' : 'none', fontSize: 13.5 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                {p.image && <img src={p.image} alt="" style={{ width: 34, height: 34, borderRadius: 'var(--r-sm)', objectFit: 'cover', flexShrink: 0 }} />}
                <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                {p.missingCost > 0 && (
                  <span title="Vendu sans prix d'achat renseigné" style={{ color: 'var(--gold)', flexShrink: 0 }}>*</span>
                )}
              </span>
              <span>{p.quantity}</span>
              <span style={{ whiteSpace: 'nowrap' }}>{fmt(p.revenue)}</span>
              <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{fmt(p.cost)}</span>
              <span style={{ fontWeight: 700, whiteSpace: 'nowrap', color: perte ? 'var(--coral-deep)' : '#1a7a43' }}>
                {perte ? '−' : '+'}{fmt(Math.abs(p.profit))}
              </span>
              <span style={{ color: 'var(--muted)' }}>{p.margin} %</span>
            </div>
          )
        })}
      </div>

      {/* Facture imprimable — réutilise le reçu existant (document CLIENT : la
          marge n'y figure pas, volontairement). `focused` ouvre directement
          celle ciblée par une notification de bénéfice. */}
      {(invoice ?? focused) && (
        <Receipt
          order={invoice ?? focused}
          onClose={() => {
            setInvoice(null)
            if (focusId) { params.delete('commande'); setParams(params, { replace: true }) }
          }}
        />
      )}
    </div>
  )
}
