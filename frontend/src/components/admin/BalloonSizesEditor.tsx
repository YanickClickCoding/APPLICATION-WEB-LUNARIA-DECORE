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
// Petit libellé visible au-dessus d'un champ (le placeholder disparaît dès
// qu'on tape : sans libellé, on ne sait plus ce que contient la case).
const lbl: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginBottom: 4 }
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

  // Met à jour le stock d'une couleur (EN BALLONS : un paquet = 100 ballons
  // d'une même couleur, pas un multiple de 12) et recalcule le total de la taille.
  const setColorStock = (i: number, color: string, balloonsCount: number) => {
    const size = value[i]
    const sbc = { ...(size.stockByColor ?? {}) }
    sbc[color] = Math.max(0, Math.trunc(balloonsCount || 0))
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
        const unitCost = cost != null ? (Number(s.packPrice) || 0) / (Number(s.packSize) || 1) : null
        const balloons = s.stock ?? 0
        const packs = (Number(s.packSize) || 0) > 0 ? balloons / (Number(s.packSize) || 1) : null
        return (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', background: 'var(--ivory)' }}>
            {/* Ligne 1 : nom + prix + suppression */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 190px 32px', gap: 10, alignItems: 'end' }}>
              <label>
                <span style={lbl}>Nom de la taille</span>
                <input value={s.name} onChange={(e) => update(i, { name: e.target.value })} className="field" placeholder="ex. Grand" />
              </label>
              <label>
                <span style={lbl}>Prix vente / douzaine</span>
                <input type="number" min={0} inputMode="numeric" value={s.price === 0 ? '' : s.price} placeholder="Prix vente / douzaine"
                  onChange={(e) => { const v = e.target.value; update(i, { price: v === '' ? 0 : Math.max(0, Math.trunc(Number(v) || 0)) }) }}
                  className="field" />
              </label>
              <button type="button" onClick={() => remove(i)} aria-label="Retirer la taille" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', justifyContent: 'center', flexShrink: 0, paddingBottom: 14 }}>
                <Icon name="trash" size={16} color="var(--muted-2)" />
              </button>
            </div>

            {/* Description propre à la taille */}
            <input value={s.description ?? ''} onChange={(e) => update(i, { description: e.target.value })} className="field"
              placeholder="Description de cette taille (optionnel) — ex. Ø 80 cm, effet waouh" style={{ fontSize: 13 }} />

            {/* Achat PAR PAQUET → coût et bénéfice d'une douzaine */}
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>
                Achat
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8 }}>
                <label>
                  <span style={lbl}>Prix payé pour le paquet entier</span>
                  <input type="number" min={0} inputMode="numeric" className="field"
                    value={(s.packPrice ?? 0) === 0 ? '' : s.packPrice} placeholder="ex. 1200"
                    onChange={(e) => update(i, { packPrice: intOrZero(e.target.value) })} />
                </label>
                <label>
                  <span style={lbl}>Nombre de ballons dans ce paquet</span>
                  <input type="number" min={0} inputMode="numeric" className="field"
                    value={(s.packSize ?? 0) === 0 ? '' : s.packSize} placeholder="ex. 100"
                    onChange={(e) => update(i, { packSize: intOrZero(e.target.value) })} />
                </label>
              </div>
              <div style={{ fontSize: 12.5, marginTop: 8, lineHeight: 1.6, color: marge != null && marge < 0 ? 'var(--coral-deep)' : 'var(--muted)' }}>
                {cost == null || unitCost == null
                  ? 'Renseignez le prix et le nombre de ballons du paquet pour calculer le bénéfice.'
                  : <>
                      Paquet de {s.packSize} ballons à {fmtF(s.packPrice ?? 0)} → 1 ballon vous coûte {fmtF(Math.round(unitCost * 100) / 100)} → 1 douzaine vous coûte <strong>{fmtF(cost)}</strong>.
                      {marge != null && <><br />Vendue {fmtF(sell)} la douzaine → {marge < 0 ? 'perte' : 'bénéfice'} de <strong>{fmtF(Math.abs(marge))}</strong> par douzaine vendue.</>}
                    </>}
              </div>
            </div>

            {/* Stock PAR COULEUR, en BALLONS restants (un paquet = une couleur) */}
            {colors.length > 0 && (
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>
                  Ballons restants par couleur — total : {balloons.toLocaleString('fr-FR')} ballon{balloons > 1 ? 's' : ''} · {totalDozens} douzaine{totalDozens > 1 ? 's' : ''} vendable{totalDozens > 1 ? 's' : ''}
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 8px', lineHeight: 1.5 }}>
                  Un paquet = une seule couleur. Saisissez les ballons de chaque couleur{(Number(s.packSize) || 0) > 0 && <> (ex. 3 paquets vert, jaune, rouge = {s.packSize} dans chaque couleur)</>}. Chaque douzaine vendue retire les ballons choisis par le client.
                  {packs != null && balloons > 0 && <> Valeur du stock : environ {fmtF(Math.round(packs * (Number(s.packPrice) || 0)))}.</>}
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
                  {colors.map((color) => {
                    const n = Number(sbc[color]) || 0
                    const pk = Number(s.packSize) || 0
                    return (
                      <div key={color} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500 }}>
                          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{color}</span>
                          <input type="number" min={0} inputMode="numeric" aria-label={`Ballons ${color} restants`}
                            value={n === 0 ? '' : n}
                            placeholder="0"
                            onChange={(e) => setColorStock(i, color, e.target.value === '' ? 0 : Number(e.target.value))}
                            className="field" style={{ width: 84, textAlign: 'center' }} />
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontSize: 11.5, color: 'var(--muted-2)' }}>
                          <span>{n > 0 ? `${Math.floor(n / 12)} dz${n % 12 ? ` + ${n % 12}` : ''}` : 'épuisé'}</span>
                          {pk > 0 && (
                            <button type="button" onClick={() => setColorStock(i, color, n + pk)}
                              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--coral-deep)', fontWeight: 600, fontSize: 11.5 }}>
                              + 1 paquet
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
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
