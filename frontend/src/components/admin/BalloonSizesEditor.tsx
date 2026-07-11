import Icon from '@/components/ui/Icon'

export interface BalloonSizeLine {
  name: string
  price: number
  stock: number
}

interface Props {
  value: BalloonSizeLine[]
  onChange: (sizes: BalloonSizeLine[]) => void
}

/**
 * Éditeur des tailles d'un produit ballon. Le PRIX (par douzaine) et le STOCK
 * dépendent de la taille (indépendants de la couleur). Chaque ligne = nom +
 * prix + stock, alignés horizontalement. On peut ajouter/retirer des tailles.
 */
export default function BalloonSizesEditor({ value, onChange }: Props) {
  const update = (i: number, patch: Partial<BalloonSizeLine>) =>
    onChange(value.map((s, idx) => (idx === i ? { ...s, ...patch } : s)))
  const remove = (i: number) => onChange(value.filter((_, idx) => idx !== i))
  const add = () => onChange([...value, { name: '', price: 0, stock: 0 }])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {value.length === 0 && (
        <div style={{ fontSize: 13, color: 'var(--muted-2)' }}>Aucune taille. Ajoutez-en au moins une (ex. Petit, Moyen, Grand).</div>
      )}
      {value.map((s, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <input value={s.name} onChange={(e) => update(i, { name: e.target.value })} className="field" placeholder="Taille (ex. Moyen)" style={{ flex: 2, minWidth: 120 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 140 }}>
            <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>Prix/douz.</span>
            <input type="number" min={0} inputMode="numeric" value={s.price === 0 ? '' : s.price} placeholder="0"
              onChange={(e) => { const v = e.target.value; update(i, { price: v === '' ? 0 : Math.max(0, Math.trunc(Number(v) || 0)) }) }}
              className="field" style={{ width: 100 }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 120 }}>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>Stock</span>
            <input type="number" min={0} inputMode="numeric" value={s.stock === 0 ? '' : s.stock} placeholder="0"
              onChange={(e) => { const v = e.target.value; update(i, { stock: v === '' ? 0 : Math.max(0, Math.trunc(Number(v) || 0)) }) }}
              className="field" style={{ width: 90 }} />
          </div>
          <button type="button" onClick={() => remove(i)} aria-label="Retirer la taille" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexShrink: 0 }}>
            <Icon name="trash" size={16} color="var(--muted-2)" />
          </button>
        </div>
      ))}
      <button type="button" onClick={add} className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }}>
        <Icon name="plus" size={15} /> Ajouter une taille
      </button>
    </div>
  )
}
