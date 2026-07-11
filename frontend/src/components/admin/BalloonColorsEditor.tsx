import { useEffect, useState } from 'react'
import Icon from '@/components/ui/Icon'
import { balloonColorsService, type BalloonColorRef } from '@/services/balloonColors.service'
import { useToastStore } from '@/stores/useToastStore'

export interface BalloonColorLine {
  name: string
  stock: number
  hex?: string
}

interface Props {
  value: BalloonColorLine[]
  onChange: (colors: BalloonColorLine[]) => void
}

/**
 * Éditeur dynamique des couleurs d'un produit ballon. L'admin pioche dans une
 * PALETTE partagée (catalogue en base) et fixe un stock par couleur. Il peut
 * aussi enregistrer une nouvelle couleur dans le catalogue (réutilisable
 * ensuite pour tous les produits). Chaque ligne = nom + pastille + stock.
 */
export default function BalloonColorsEditor({ value, onChange }: Props) {
  const toast = useToastStore()
  const [palette, setPalette] = useState<BalloonColorRef[]>([])
  // Formulaire d'ajout d'une nouvelle couleur au catalogue.
  const [newName, setNewName] = useState('')
  const [newHex, setNewHex] = useState('#F48FB1')
  const [saving, setSaving] = useState(false)

  const loadPalette = () =>
    balloonColorsService.list().then((r) => setPalette(r.data)).catch(() => {})
  useEffect(() => { loadPalette() }, [])

  const usedNames = new Set(value.map((c) => c.name))
  const hexOf = (name: string) => palette.find((p) => p.name === name)?.hex

  const addFromPalette = (c: BalloonColorRef) => {
    if (usedNames.has(c.name)) return
    onChange([...value, { name: c.name, stock: 0, hex: c.hex }])
  }
  const removeLine = (name: string) => onChange(value.filter((c) => c.name !== name))
  const setStock = (name: string, stock: number) =>
    onChange(value.map((c) => (c.name === name ? { ...c, stock: Math.max(0, stock) } : c)))

  // Enregistre une nouvelle couleur dans le catalogue (partagé) puis l'ajoute.
  const saveNewColor = async () => {
    const name = newName.trim()
    if (!name) { toast.error('Nom requis', 'Donnez un nom à la couleur.'); return }
    setSaving(true)
    try {
      const { data } = await balloonColorsService.create({ name, hex: newHex })
      setPalette((p) => [...p, data].sort((a, b) => a.name.localeCompare(b.name)))
      onChange([...value, { name: data.name, stock: 0, hex: data.hex }])
      setNewName('')
      toast.success('Couleur enregistrée', `${data.name} est disponible pour tous les produits.`)
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      toast.error('Erreur', msg || "Impossible d'enregistrer la couleur.")
    } finally { setSaving(false) }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Lignes sélectionnées : pastille + nom + stock, sur une même ligne. */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {value.length === 0 && (
          <div style={{ fontSize: 13, color: 'var(--muted-2)' }}>Aucune couleur. Choisissez-en dans la palette ci-dessous.</div>
        )}
        {value.map((c) => (
          <div key={c.name} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 20, height: 20, borderRadius: '50%', flexShrink: 0, background: c.hex ?? hexOf(c.name) ?? 'var(--line)', border: '1px solid var(--line)' }} />
            <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{c.name}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>Stock</span>
              <input type="number" min={0} value={c.stock} onChange={(e) => setStock(c.name, Math.trunc(Number(e.target.value) || 0))} className="field" style={{ width: 90 }} />
            </div>
            <button type="button" onClick={() => removeLine(c.name)} aria-label={`Retirer ${c.name}`} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexShrink: 0 }}>
              <Icon name="trash" size={16} color="var(--muted-2)" />
            </button>
          </div>
        ))}
      </div>

      {/* Palette : pastilles cliquables pour ajouter une couleur existante. */}
      <div>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--muted)', marginBottom: 8 }}>Palette enregistrée</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {palette.length === 0 && (
            <span style={{ fontSize: 12.5, color: 'var(--muted-2)' }}>Palette vide — ajoutez une couleur ci-dessous.</span>
          )}
          {palette.map((c) => {
            const used = usedNames.has(c.name)
            return (
              <button key={c._id} type="button" disabled={used} onClick={() => addFromPalette(c)}
                title={used ? 'Déjà ajoutée' : `Ajouter ${c.name}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 12px', borderRadius: 'var(--r-pill)', cursor: used ? 'default' : 'pointer', font: 'inherit', fontSize: 12.5,
                  border: `1px solid ${used ? 'var(--line)' : 'var(--coral)'}`, background: used ? 'var(--ivory-2)' : 'var(--paper)', opacity: used ? 0.55 : 1 }}>
                <span style={{ width: 14, height: 14, borderRadius: '50%', background: c.hex, border: '1px solid var(--line)' }} />
                {c.name}{used ? ' ✓' : ''}
              </button>
            )
          })}
        </div>
      </div>

      {/* Ajout d'une nouvelle couleur au catalogue (nom + sélecteur + bouton). */}
      <div style={{ borderTop: '1px dashed var(--line)', paddingTop: 12 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--muted)', marginBottom: 8 }}>Nouvelle couleur (enregistrée pour tous les produits)</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <input type="color" value={newHex} onChange={(e) => setNewHex(e.target.value)} aria-label="Choisir la teinte" style={{ width: 44, height: 40, padding: 2, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', cursor: 'pointer', flexShrink: 0 }} />
          <input value={newName} onChange={(e) => setNewName(e.target.value)} className="field" placeholder="Nom (ex : Turquoise)" style={{ flex: 1, minWidth: 140 }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveNewColor() } }} />
          <button type="button" onClick={saveNewColor} disabled={saving} className="btn btn-primary btn-sm" style={{ flexShrink: 0 }}>
            <Icon name="plus" size={15} color="#fff" /> Enregistrer
          </button>
        </div>
      </div>
    </div>
  )
}
