import { useState } from 'react'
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
  /** Paquets achetés : prix payé, nombre de ballons, répartition par couleur. */
  packs?: BalloonPack[]
}

export interface BalloonPack {
  price: number
  count: number
  /** { Rose: 100 } pour un paquet unicolore, { Rose: 50, Blanc: 50 } assorti. */
  colors: Record<string, number>
}

/** Ballons achetés par couleur (somme des paquets). */
function boughtByColor(s: BalloonSizeLine): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of s.packs ?? []) for (const [c, n] of Object.entries(p.colors)) out[c] = (out[c] ?? 0) + (Number(n) || 0)
  return out
}

/** Totaux des paquets → packPrice / packSize (coût moyen pondéré d'une douzaine). */
function packTotals(packs: BalloonPack[]) {
  return { packPrice: packs.reduce((a, p) => a + p.price, 0), packSize: packs.reduce((a, p) => a + p.count, 0) }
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
  const add = () => onChange([...value, { name: '', price: 0, stock: 0, description: '', stockByColor: {}, packPrice: 0, packSize: 0, packs: [] }])
  // Tailles dont le stock est en cours de correction manuelle.
  const [fixing, setFixing] = useState<Record<number, boolean>>({})

  // Correction manuelle du stock restant d'une couleur (en ballons) et
  // recalcul du total de la taille.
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
        const balloons = s.stock ?? 0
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

            {/* Paquets achetés : chacun relié à sa ou ses couleurs */}
            <BalloonPacks size={s} colors={colors} onChange={(patch) => update(i, patch)} />

            {/* Ballons restants par couleur : alimentés par les paquets,
                diminués par chaque vente. Correction manuelle possible
                (ballons éclatés, perdus…). */}
            {colors.length > 0 && (
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }}>
                  Ballons restants par couleur — total : {balloons.toLocaleString('fr-FR')} ballon{balloons > 1 ? 's' : ''} · {totalDozens} douzaine{totalDozens > 1 ? 's' : ''} vendable{totalDozens > 1 ? 's' : ''}
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 8px', lineHeight: 1.5 }}>
                  Chaque paquet ajouté remplit ses couleurs ; chaque douzaine vendue retire les ballons choisis par le client.
                  {cost != null && balloons > 0 && <> Valeur du stock : environ {fmtF(Math.round((balloons / 12) * cost))}.</>}
                  {' '}
                  <button type="button" onClick={() => setFixing((f) => ({ ...f, [i]: !f[i] }))}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--coral-deep)', fontWeight: 600, fontSize: 12.5 }}>
                    {fixing[i] ? 'Terminer la correction' : 'Corriger (ballons éclatés, perdus…)'}
                  </button>
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
                  {colors.map((color) => {
                    const n = Number(sbc[color]) || 0
                    const bought = boughtByColor(s)[color] ?? 0
                    return (
                      <div key={color} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500 }}>
                          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{color}</span>
                          {fixing[i] ? (
                            <input type="number" min={0} inputMode="numeric" aria-label={`Ballons ${color} restants`}
                              value={n === 0 ? '' : n} placeholder="0"
                              onChange={(e) => setColorStock(i, color, e.target.value === '' ? 0 : Number(e.target.value))}
                              className="field" style={{ width: 84, textAlign: 'center' }} />
                          ) : (
                            <strong style={{ minWidth: 84, textAlign: 'center', fontSize: 15 }}>{n}</strong>
                          )}
                        </label>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 11.5, color: 'var(--muted-2)' }}>
                          <span>{n > 0 ? `${Math.floor(n / 12)} dz${n % 12 ? ` + ${n % 12}` : ''}` : 'épuisé'}</span>
                          {bought > 0 && <span>{bought} achetés</span>}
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

/**
 * Paquets achetés pour une taille. Un paquet est relié à une couleur (paquet
 * unicolore) ou à plusieurs (paquet assorti, répartition à saisir : la somme
 * doit faire le nombre de ballons du paquet). Ajouter un paquet remplit le
 * stock de ses couleurs ; le retirer (erreur de saisie) le leur reprend.
 */
function BalloonPacks({ size, colors, onChange }: {
  size: BalloonSizeLine
  colors: string[]
  onChange: (patch: Partial<BalloonSizeLine>) => void
}) {
  const packs = size.packs ?? []
  const [price, setPrice] = useState('')
  const [count, setCount] = useState('')
  const [mixed, setMixed] = useState(false)
  const [color, setColor] = useState('')
  const [split, setSplit] = useState<Record<string, string>>({})

  const nCount = intOrZero(count)
  const nPrice = intOrZero(price)
  const splitTotal = Object.values(split).reduce((a, v) => a + intOrZero(v), 0)
  const rest = nCount - splitTotal
  const singleColor = colors.includes(color) ? color : ''
  const valid = nCount > 0 && nPrice > 0 && (mixed ? rest === 0 && splitTotal > 0 : !!singleColor)

  const applyStock = (delta: Record<string, number>, sign: 1 | -1, nextPacks: BalloonPack[]) => {
    const sbc = { ...(size.stockByColor ?? {}) }
    for (const [c, n] of Object.entries(delta)) sbc[c] = Math.max(0, (Number(sbc[c]) || 0) + sign * n)
    const stock = Object.values(sbc).reduce((a, b) => a + (Number(b) || 0), 0)
    onChange({ packs: nextPacks, stockByColor: sbc, stock, ...packTotals(nextPacks) })
  }

  const addPack = () => {
    if (!valid) return
    const pc: Record<string, number> = {}
    if (mixed) for (const [c, v] of Object.entries(split)) { const n = intOrZero(v); if (n > 0 && colors.includes(c)) pc[c] = n }
    else pc[singleColor] = nCount
    const pack: BalloonPack = { price: nPrice, count: nCount, colors: pc }
    applyStock(pc, 1, [...packs, pack])
    setCount(''); setSplit({}); setColor('')
  }

  const removePack = (idx: number) => applyStock(packs[idx].colors, -1, packs.filter((_, k) => k !== idx))

  const cost = dozenCost(size)
  const sell = Number(size.price) || 0
  const marge = cost != null && sell > 0 ? sell - cost : null
  const totals = packTotals(packs)
  const sectionTitle: React.CSSProperties = { fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 8 }

  return (
    <div>
      <div style={sectionTitle}>Paquets achetés{packs.length > 0 && ` — ${packs.length} paquet${packs.length > 1 ? 's' : ''} · ${totals.packSize.toLocaleString('fr-FR')} ballons · ${fmtF(totals.packPrice)}`}</div>

      {packs.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
          {packs.map((p, k) => (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)', fontSize: 13 }}>
              <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>Paquet {k + 1}</span>
              <span style={{ flex: 1, minWidth: 0, color: 'var(--muted)' }}>
                {Object.entries(p.colors).map(([c, n]) => (Object.keys(p.colors).length > 1 ? `${c} ${n}` : c)).join(' · ')}
                {' — '}{p.count} ballons · {fmtF(p.price)}
              </span>
              <button type="button" onClick={() => removePack(k)} aria-label={`Retirer le paquet ${k + 1}`}
                title="Retirer ce paquet (erreur de saisie) : ses ballons sont repris du stock"
                style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--coral-deep)' }}>
                <Icon name="trash" size={15} />
              </button>
            </div>
          ))}
        </div>
      )}

      {colors.length === 0 ? (
        <div style={{ fontSize: 12.5, color: 'var(--coral)' }}>Ajoutez d'abord des couleurs ci-dessus pour enregistrer un paquet.</div>
      ) : (
        <div style={{ padding: 12, border: '1px dashed var(--line)', borderRadius: 'var(--r-sm)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 8 }}>
            <label>
              <span style={lbl}>Prix payé pour ce paquet</span>
              <input type="number" min={0} inputMode="numeric" className="field" value={price} placeholder="ex. 2000" onChange={(e) => setPrice(e.target.value)} />
            </label>
            <label>
              <span style={lbl}>Nombre de ballons dedans</span>
              <input type="number" min={0} inputMode="numeric" className="field" value={count} placeholder="ex. 100" onChange={(e) => setCount(e.target.value)} />
            </label>
            {!mixed && (
              <label>
                <span style={lbl}>Couleur du paquet</span>
                <select className="field" value={singleColor} onChange={(e) => setColor(e.target.value)} style={{ cursor: 'pointer' }}>
                  <option value="">Choisir…</option>
                  {colors.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            )}
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={mixed} onChange={(e) => setMixed(e.target.checked)} style={{ accentColor: 'var(--coral)' }} />
            Paquet assorti (plusieurs couleurs dans le même paquet)
          </label>

          {mixed && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8 }}>
                {colors.map((c) => (
                  <label key={c} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c}</span>
                    <input type="number" min={0} inputMode="numeric" className="field" aria-label={`Ballons ${c} dans le paquet`}
                      value={split[c] ?? ''} placeholder="0" style={{ width: 76, textAlign: 'center' }}
                      onChange={(e) => setSplit((sp) => ({ ...sp, [c]: e.target.value }))} />
                  </label>
                ))}
              </div>
              <div style={{ fontSize: 12.5, marginTop: 6, color: nCount > 0 && rest !== 0 ? 'var(--coral-deep)' : 'var(--muted)' }}>
                {nCount === 0
                  ? 'Indiquez d’abord le nombre de ballons du paquet.'
                  : rest === 0
                    ? `Répartition complète : ${splitTotal} / ${nCount} ballons.`
                    : rest > 0
                      ? `Encore ${rest} ballon${rest > 1 ? 's' : ''} à répartir (${splitTotal} / ${nCount}).`
                      : `${-rest} ballon${-rest > 1 ? 's' : ''} de trop (${splitTotal} / ${nCount}).`}
              </div>
            </div>
          )}

          <button type="button" className="btn btn-ghost btn-sm" disabled={!valid} onClick={addPack}
            style={{ alignSelf: 'flex-start', opacity: valid ? 1 : 0.5, cursor: valid ? 'pointer' : 'not-allowed' }}>
            <Icon name="plus" size={15} /> Ajouter ce paquet au stock
          </button>
        </div>
      )}

      <div style={{ fontSize: 12.5, marginTop: 8, lineHeight: 1.6, color: marge != null && marge < 0 ? 'var(--coral-deep)' : 'var(--muted)' }}>
        {cost == null
          ? 'Ajoutez un paquet pour calculer le coût et le bénéfice d’une douzaine.'
          : <>
              {fmtF(size.packPrice ?? 0)} pour {size.packSize} ballons → 1 ballon vous coûte {fmtF(Math.round(((size.packPrice ?? 0) / (size.packSize || 1)) * 100) / 100)} → 1 douzaine vous coûte <strong>{fmtF(cost)}</strong>{packs.length > 1 && ' (moyenne de vos paquets)'}.
              {marge != null && <><br />Vendue {fmtF(sell)} la douzaine → {marge < 0 ? 'perte' : 'bénéfice'} de <strong>{fmtF(Math.abs(marge))}</strong> par douzaine vendue.</>}
            </>}
      </div>
    </div>
  )
}
