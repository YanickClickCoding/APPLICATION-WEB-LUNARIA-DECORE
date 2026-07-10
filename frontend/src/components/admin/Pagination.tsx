import { useMemo } from 'react'

interface PaginationProps {
  page: number
  totalPages: number
  onChange: (page: number) => void
  /** Nombre total d'éléments (facultatif, pour le texte « x–y sur N »). */
  total?: number
  pageSize?: number
}

/**
 * Pagination compacte et réutilisable pour toutes les listes admin/client.
 * Affiche Précédent / numéros (avec … si beaucoup de pages) / Suivant.
 * Ne s'affiche pas s'il n'y a qu'une seule page.
 */
export default function Pagination({ page, totalPages, onChange, total, pageSize }: PaginationProps) {
  const pages = useMemo(() => pageWindow(page, totalPages), [page, totalPages])
  if (totalPages <= 1) return null

  const from = pageSize ? (page - 1) * pageSize + 1 : undefined
  const to = pageSize && total != null ? Math.min(page * pageSize, total) : undefined

  const go = (p: number) => { if (p !== page) onChange(Math.min(Math.max(1, p), totalPages)) }

  return (
    <div className="lun-pagination" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginTop: 18 }}>
      {total != null && from != null && to != null ? (
        <span className="lun-pagination-count" style={{ fontSize: 12.5, color: 'var(--muted)' }}>{from}–{to} sur {total}</span>
      ) : <span />}

      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button className="lun-pg-btn" onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Page précédente">‹</button>
        {pages.map((p, i) =>
          p === '…' ? (
            <span key={`gap-${i}`} style={{ padding: '0 4px', color: 'var(--muted)' }}>…</span>
          ) : (
            <button
              key={p}
              onClick={() => go(p)}
              aria-current={p === page ? 'page' : undefined}
              className={`lun-pg-btn ${p === page ? 'is-active' : ''}`}
            >
              {p}
            </button>
          ),
        )}
        <button className="lun-pg-btn" onClick={() => go(page + 1)} disabled={page >= totalPages} aria-label="Page suivante">›</button>
      </div>
    </div>
  )
}

/** Fenêtre de pages autour de la page courante : 1 … 4 5 [6] 7 8 … 20 */
function pageWindow(page: number, totalPages: number): (number | '…')[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
  const out: (number | '…')[] = [1]
  const start = Math.max(2, page - 1)
  const end = Math.min(totalPages - 1, page + 1)
  if (start > 2) out.push('…')
  for (let p = start; p <= end; p++) out.push(p)
  if (end < totalPages - 1) out.push('…')
  out.push(totalPages)
  return out
}
