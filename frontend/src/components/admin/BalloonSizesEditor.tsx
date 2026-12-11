import Icon from '@/components/ui/Icon'

export interface BalloonSizeLine {
  name: string
  price: number
  /** Stock TOTAL (en ballons) — recalculé = somme des stockByColor. */
  stock: number
  /** Texte affiché sur la fiche quand cette taille est choisie (ex. « Ø 80 cm »). */
  description?: string
  /** Stock par couleur (en ballons) : { Or: 36, Bleu: 120 }. Source de vérité. */
  stockByColor?: Record<string, number>
  /** Prix d'achat du paquet (FCFA) — la boutique achète par paquet. */
  packPrice?: number
  /** Nombre de ballons dans ce paquet. */
  packSize?: number
}

/** Coût d'UNE douzaine : prix du paquet ÷ ballons du paquet × 12 (null si inconnu). */
export function dozenCost(s: Pick<BalloonSizeLine, 'packPrice' | 'packSize'>): number | null {
  const price = Number(s.packPrice) || 0
  const count = Number(s.packSize) || 0
  if (price <= 0 || count <= 0) return null
  return Math.round((price / count) * 12)
}

const fmtF = (n: number) => n.toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0') + '\u00a0F'
const intOrZero = (v: string) => (v === '' ? 0 : Math.max(0, Math.trunc(Number(v) || 0)))

interface Props {
  value: BalloonSizeLine[]
  onChange: (sizes: BalloonSizeLine[]) => void
  /** Couleurs proposées du produit — le stock se saisit couleur par couleur. */
  colors: string[]
}

/**
 * Éditeur des tailles d'un produit ballon. Le PRIX (par douzaine) dépend de la
 * taille. Le STOCK est détaillé PAR COULEUR (en douzaines dans l'UI, stocké en
 * ballons), pour que le client sache quelle couleur est disponible. Le stock
 * total d'une taille est la somme des stocks de ses couleurs.
 */
export default function BalloonSizesEditor({ value, onChange, colors }: Props) {
  const update = (i: number, patch: Partial<BalloonSizeLine>) =>
    onChange(value.map((s, idx) => (idx === i ? { ...s, ...patch } : s)))
  const remove = (i: number) => onChange(value.filter((_, idx) => idx !== i))
  const add = () => onChange([...value, { name: '', price: 0, stock: 0, description: '', stockByColor: {}, packPrice: 0, packSize: 0 }])

  // Met à jour le stock (douzaines → ballons) d'une couleur pour une taille, et
  // recalcule le stock total de la taille.
  const setColorStock = (i: number, color: string, dozens: number) => {
    const size = value[i]
    const sbc = { ...(size.stockByColor ?? {}) }
    sbc[color] = Math.max(0, Math.trunc(dozens || 0)) * 12
    const total = Object.values(sbc).reduce((a, b) => a + (Number(b) || 0), 0)
    update(i, { stockByColor: sbc, stock: total })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {value.length === 0 && (
        <div style={{ fontSize: 13, color: 'var(--muted-2)' }}>Aucune taille. Ajoutez-en au moins une (ex. Petit, Moyen, Grand).</div>
      )}
      {colors.length === 0 && value.length > 0 && (
        <div style={{ fontSize: 12.5, color: 'var(--coral)' }}>
          Ajoutez d'abord des couleurs ci-dessus pour pouvoir saisir le stock par couleur.
        </div>
      )}

      {value.map((s, i) => {
        const sbc = s.stockByColor ?? {}
        const totalDozens = Math.floor((s.stock ?? 0) / 12)
        const cost = dozenCost(s)
        const sell = Number(s.price) || 0
        const marge = cost != null && sell > 0 ? sell - cost : null
        return (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', background: 'var(--ivory)' }}>
            {/* Ligne 1 : nom + prix + suppression */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 150px 32px', gap: 10, alignItems: 'center' }}>
              <input value={s.name} onChange={(e) => update(i, { name: e.target.value })} className="field" placeholder="Taille — ex. Grand" />
              <input type="number" min={0} inputMode="numeric" value={s.price === 0 ? '' : s.price} placeholder="Prix / douzaine"
                onChange={(e) => { const v = e.target.value; update(i, { price: v === '' ? 0 : Math.max(0, Math.trunc(Number(v) || 0)) }) }}
                className="field" />
              <button type="button" onClick={() => remove(i)} aria-label="Retirer la taille" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
                <Icon name="trash" size={16} color="var(--muted-2)" />
              </button>
            </div>

            {/* Description propre à la taille */}
            <input value={s.description ?? ''} onChange={(e) => update(i, { description: e.target.value })} className="field"
              placeholder="Description de cette taille (optionnel) — ex. Ø 80 cm, effet waouh" style={{ fontSize: 13 }} />

            {/* Achat PAR PAQUET → coût et bénéfice d'une douzaine */}
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>
                Achat (jamais affiché au client)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8 }}>
                <input type="number" min={0} inputMode="numeric" className="field" aria-label="Prix du paquet"
                  value={(s.packPrice ?? 0) === 0 ? '' : s.packPrice} placeholder="Prix du paquet (ex. 1200)"
                  onChange={(e) => update(i, { packPrice: intOrZero(e.target.value) })} />
                <input type="number" min={0} inputMode="numeric" className="field" aria-label="Ballons par paquet"
                  value={(s.packSize ?? 0) === 0 ? '' : s.packSize} placeholder="Ballons par paquet (ex. 100)"
                  onChange={(e) => update(i, { packSize: intOrZero(e.target.value) })} />
              </div>
              <div style={{ fontSize: 12.5, marginTop: 6, color: marge != null && marge < 0 ? 'var(--coral-deep)' : 'var(--muted)' }}>
                {cost == null
                  ? 'Renseignez le prix et le nombre de ballons du paquet pour calculer le bénéfice.'
                  : <>Coût : <strong>{fmtF(cost)}</strong> / douzaine{marge != null && <> · {marge < 0 ? 'Perte' : 'Bénéfice'} : <strong>{fmtF(Math.abs(marge))}</strong> / douzaine</>}</>}
              </div>
            </div>

            {/* Stock PAR COULEUR (en douzaines) */}
            {colors.length > 0 && (
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>
                  Stock par couleur (douzaines) — total : {totalDozens} douzaine{totalDozens > 1 ? 's' : ''}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
                  {colors.map((color) => (
                    <label key={color} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500 }}>
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{color}</span>
                      <input type="number" min={0} inputMode="numeric"
                        value={(Number(sbc[color]) || 0) === 0 ? '' : Math.floor((Number(sbc[color]) || 0) / 12)}
                        placeholder="0"
                        onChange={(e) => setColorStock(i, color, e.target.value === '' ? 0 : Number(e.target.value))}
                        className="field" style={{ width: 70, textAlign: 'center' }} />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      })}

      <button type="button" onClick={add} className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }}>
        <Icon name="plus" size={15} /> Ajouter une taille
      </button>
    </div>
  )
}
