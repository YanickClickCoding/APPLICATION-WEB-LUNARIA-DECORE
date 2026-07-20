import { useEffect, useState } from 'react'
import Icon from '@/components/ui/Icon'
import ColorPicker from '@/components/ui/ColorPicker'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { balloonColorsService, type BalloonColorRef } from '@/services/balloonColors.service'
import { useToastStore } from '@/stores/useToastStore'

interface Props {
  /** Noms des couleurs sélectionnées pour ce produit. */
  value: string[]
  onChange: (colors: string[]) => void
}

/**
 * Éditeur des couleurs d'un produit ballon. La couleur n'affecte NI le prix NI
 * le stock (gérés par la taille) : on sélectionne simplement des NOMS de
 * couleurs dans une palette partagée (catalogue en base). L'admin peut aussi
 * enregistrer une nouvelle couleur, réutilisable pour tous les produits.
 */
export default function BalloonColorsEditor({ value, onChange }: Props) {
  const toast = useToastStore()
  const [palette, setPalette] = useState<BalloonColorRef[]>([])
  const [newName, setNewName] = useState('')
  const [newHex, setNewHex] = useState('#F48FB1')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  // Couleur de la palette qu'on s'apprête à supprimer (clic droit).
  const [toDelete, setToDelete] = useState<BalloonColorRef | null>(null)

  const loadPalette = () =>
    balloonColorsService.list().then((r) => setPalette(r.data)).catch(() => {})
  useEffect(() => { loadPalette() }, [])

  const used = new Set(value)
  const hexOf = (name: string) => palette.find((p) => p.name === name)?.hex

  const toggle = (name: string) =>
    onChange(used.has(name) ? value.filter((n) => n !== name) : [...value, name])

  const saveNewColor = async () => {
    const name = newName.trim()
    if (!name) { toast.error('Nom requis', 'Donnez un nom à la couleur.'); return }
    setSaving(true)
    try {
      const { data } = await balloonColorsService.create({ name, hex: newHex })
      setPalette((p) => [...p, data].sort((a, b) => a.name.localeCompare(b.name)))
      onChange([...value, data.name])
      setNewName('')
      toast.success('Couleur enregistrée', `${data.name} est disponible pour tous les produits.`)
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      toast.error('Erreur', msg || "Impossible d'enregistrer la couleur.")
    } finally { setSaving(false) }
  }

  // Supprime une couleur de la palette partagée (retire aussi la sélection sur
  // ce produit si elle l'utilisait).
  const deleteColor = async (c: BalloonColorRef) => {
    try {
      await balloonColorsService.remove(c._id)
      setPalette((p) => p.filter((x) => x._id !== c._id))
      if (used.has(c.name)) onChange(value.filter((n) => n !== c.name))
      toast.success('Couleur supprimée', `${c.name} a été retirée de la palette.`)
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      toast.error('Erreur', msg || 'Suppression impossible.')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Couleurs sélectionnées (chips retirables). Défilement horizontal si
          nombreuses. */}
      {value.length > 0 && (
        <div className="lun-balloon-colors" style={{ display: 'flex', flexWrap: 'nowrap', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
          {value.map((name) => (
            <span key={name} style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 10px 6px 12px', borderRadius: 'var(--r-pill)', background: 'var(--coral-soft)', color: 'var(--coral-deep)', fontSize: 12.5, fontWeight: 600 }}>
              <span style={{ width: 13, height: 13, borderRadius: '50%', background: hexOf(name) ?? 'var(--line)', border: '1px solid var(--line)' }} />
              {name}
              <button type="button" onClick={() => toggle(name)} aria-label={`Retirer ${name}`} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', padding: 0 }}>
                <Icon name="close" size={13} color="var(--coral-deep)" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Palette : pastilles cliquables. Clic gauche = ajouter/retirer du produit ;
          clic droit = supprimer la couleur de la palette (avec confirmation). */}
      <div>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--muted)', marginBottom: 8 }}>Palette enregistrée <span style={{ fontWeight: 400 }}>(clic pour ajouter / retirer · clic droit pour supprimer)</span></div>
        <div className="lun-balloon-colors" style={{ display: 'flex', flexWrap: 'nowrap', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
          {palette.length === 0 && (
            <span style={{ fontSize: 12.5, color: 'var(--muted-2)' }}>Palette vide — ajoutez une couleur ci-dessous.</span>
          )}
          {palette.map((c) => {
            const on = used.has(c.name)
            return (
              <button key={c._id} type="button" onClick={() => toggle(c.name)}
                onContextMenu={(e) => { e.preventDefault(); setToDelete(c) }}
                title="Clic droit pour supprimer cette couleur"
                style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 12px', borderRadius: 'var(--r-pill)', cursor: 'pointer', font: 'inherit', fontSize: 12.5,
                  border: `1px solid ${on ? 'var(--coral)' : 'var(--line)'}`, background: on ? 'var(--coral-soft)' : 'var(--paper)' }}>
                <span style={{ width: 14, height: 14, borderRadius: '50%', background: c.hex, border: '1px solid var(--line)' }} />
                {c.name}{on ? ' ✓' : ''}
              </button>
            )
          })}
        </div>
      </div>

      {/* Ajout d'une nouvelle couleur au catalogue. Le carré d'aperçu ouvre le
          sélecteur de couleur (boîte façon Windows). */}
      <div style={{ borderTop: '1px dashed var(--line)', paddingTop: 12 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--muted)', marginBottom: 8 }}>Nouvelle couleur (enregistrée pour tous les produits)</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setPickerOpen(true)} aria-label="Choisir la teinte"
            title="Choisir la couleur"
            style={{ width: 44, height: 40, padding: 2, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', cursor: 'pointer', flexShrink: 0 }}>
            <span style={{ display: 'block', width: '100%', height: '100%', borderRadius: 3, background: newHex }} />
          </button>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} className="field" placeholder="Nom (ex : Turquoise)" style={{ flex: 1, minWidth: 140 }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveNewColor() } }} />
          <button type="button" onClick={saveNewColor} disabled={saving} className="btn btn-primary btn-sm" style={{ flexShrink: 0 }}>
            <Icon name="plus" size={15} color="#fff" /> Enregistrer
          </button>
        </div>
      </div>

      {pickerOpen && (
        <ColorPicker
          value={newHex}
          onValidate={(hx) => { setNewHex(hx); setPickerOpen(false) }}
          onCancel={() => setPickerOpen(false)}
        />
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Supprimer cette couleur ?"
        message={toDelete ? `« ${toDelete.name} » sera retirée de la palette (pour tous les produits).` : undefined}
        confirmLabel="Supprimer"
        danger
        onConfirm={() => { if (toDelete) { deleteColor(toDelete); setToDelete(null) } }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}
