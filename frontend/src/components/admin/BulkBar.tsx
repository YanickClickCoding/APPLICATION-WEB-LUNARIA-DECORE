import Icon from '@/components/ui/Icon'

export interface BulkBarAction<A extends string> {
  action: A
  label: string
  danger?: boolean
}

interface Props<A extends string> {
  count: number
  /** Nom au singulier / pluriel : « produit » / « produits ». */
  noun: [string, string]
  /** Accord au féminin (« catégorie sélectionnée »). */
  feminine?: boolean
  actions: BulkBarAction<A>[]
  busy?: boolean
  onAction: (action: A) => void
  onClear: () => void
}

/**
 * Barre d'actions groupées des listes admin : apparaît dès qu'un élément est
 * coché, reste visible au défilement (sticky). Les actions « danger » doivent
 * être confirmées par l'appelant (ConfirmDialog) avant d'agir.
 */
export default function BulkBar<A extends string>({ count, noun, feminine, actions, busy, onAction, onClear }: Props<A>) {
  if (count === 0) return null
  const plural = count > 1
  return (
    <div role="toolbar" aria-label="Actions sur la sélection"
      style={{ position: 'sticky', top: 8, zIndex: 20, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: '12px 16px', marginBottom: 12, background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', boxShadow: 'var(--sh-md, 0 6px 20px rgba(43,20,36,.08))' }}>
      <strong style={{ fontSize: 14, marginRight: 6 }}>
        {count} {plural ? noun[1] : noun[0]} sélectionné{feminine ? 'e' : ''}{plural ? 's' : ''}
      </strong>
      {actions.map((a) => (
        <button key={a.action} type="button" disabled={busy} onClick={() => onAction(a.action)}
          className="btn btn-ghost btn-sm"
          style={a.danger ? { color: 'var(--coral-deep)', borderColor: 'rgba(255,45,142,.35)' } : undefined}>
          {a.danger && <Icon name="trash" size={14} />} {a.label}
        </button>
      ))}
      <button type="button" onClick={onClear} disabled={busy}
        style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', fontSize: 13, fontWeight: 600 }}>
        Annuler la sélection
      </button>
    </div>
  )
}

/** Case à cocher homogène des listes admin. */
export const checkboxStyle = { width: 17, height: 17, accentColor: 'var(--coral)', cursor: 'pointer' } as const
