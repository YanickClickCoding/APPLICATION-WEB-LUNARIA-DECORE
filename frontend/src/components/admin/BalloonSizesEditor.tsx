import Icon from '@/components/ui/Icon'

export interface BalloonSizeLine {
  name: string
  price: number
  stock: number
  /** Texte affiché sur la fiche quand cette taille est choisie (ex. « Ø 80 cm »). */
  description?: string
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
  const add = () => onChange([...value, { name: '', price: 0, stock: 0, description: '' }])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {value.length === 0 && (
        <div style={{ fontSize: 13, color: 'var(--muted-2)' }}>Aucune taille. Ajoutez-en au moins une (ex. Petit, Moyen, Grand).</div>
      )}
      {/* En-tête de colonnes (aligné avec les lignes ci-dessous). */}
      {value.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px 110px 32px', gap: 10, alignItems: 'center', fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em' }}>
          <span>Taille</span><span>Prix / douzaine</span><span>Stock (douzaines)</span><span />
        </div>
      )}
      {value.map((s, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 10, borderBottom: i < value.length - 1 ? '1px solid var(--line-2)' : 'none' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px 110px 32px', gap: 10, alignItems: 'center' }}>
            <input value={s.name} onChange={(e) => update(i, { name: e.target.value })} className="field" placeholder="ex. Moyen" />
            <input type="number" min={0} inputMode="numeric" value={s.price === 0 ? '' : s.price} placeholder="0"
              onChange={(e) => { const v = e.target.value; update(i, { price: v === '' ? 0 : Math.max(0, Math.trunc(Number(v) || 0)) }) }}
              className="field" />
            {/* Stock saisi/affiché EN DOUZAINES ; on stocke en ballons (×12). */}
            <input type="number" min={0} inputMode="numeric" value={s.stock === 0 ? '' : Math.floor(s.stock / 12)} placeholder="0"
              onChange={(e) => { const v = e.target.value; update(i, { stock: v === '' ? 0 : Math.max(0, Math.trunc(Number(v) || 0)) * 12 }) }}
              className="field" />
            <button type="button" onClick={() => remove(i)} aria-label="Retirer la taille" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
              <Icon name="trash" size={16} color="var(--muted-2)" />
            </button>
          </div>
          {/* Description propre à la taille — affichée sur la fiche quand choisie. */}
          <input value={s.description ?? ''} onChange={(e) => update(i, { description: e.target.value })} className="field"
            placeholder="Description de cette taille (optionnel) — ex. Ø 80 cm, effet waouh" style={{ fontSize: 13 }} />
        </div>
      ))}
      <button type="button" onClick={add} className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }}>
        <Icon name="plus" size={15} /> Ajouter une taille
      </button>
    </div>
  )
}
