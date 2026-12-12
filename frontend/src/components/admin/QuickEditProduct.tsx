import { useEffect, useRef, useState } from 'react'
import Icon from '@/components/ui/Icon'
import { productsService } from '@/services/products.service'
import { useToastStore } from '@/stores/useToastStore'
import { digitsOnly, grouped } from '@/utils/digits'
import type { Product } from '@/types'

interface Props {
  product: Product
  onClose: () => void
  /** Appelé après enregistrement (recharger la liste). */
  onSaved: () => void
  /** Ouvre la fiche complète du produit. */
  onOpenFull: () => void
}

const lbl: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 6 }

/**
 * Modification rapide (double-clic sur une ligne de la liste admin) : nom,
 * prix de vente et stock. Pour un ballon, prix et stock dépendent de la
 * taille et de la couleur : seul le nom se modifie ici, le reste passe par la
 * fiche complète. Entrée = enregistrer, Échap = fermer.
 */
export default function QuickEditProduct({ product, onClose, onSaved, onOpenFull }: Props) {
  const toast = useToastStore()
  const isBalloon = product.productType === 'BALLOON'
  const [name, setName] = useState(product.name)
  const [price, setPrice] = useState(String(product.price ?? 0))
  const [stock, setStock] = useState(String(product.stock ?? 0))
  const [saving, setSaving] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    nameRef.current?.select()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const nPrice = Number(price) || 0
  const nStock = Number(stock) || 0
  const changed =
    name.trim() !== product.name ||
    (!isBalloon && (nPrice !== (product.price ?? 0) || nStock !== (product.stock ?? 0)))
  const valid = name.trim().length >= 2 && (isBalloon || nPrice > 0)

  const save = async () => {
    if (!changed || !valid || saving) return
    setSaving(true)
    try {
      const data: Record<string, unknown> = { name: name.trim() }
      if (!isBalloon) {
        data.price = nPrice
        data.stock = nStock
      }
      await productsService.updateJson(product._id, data)
      toast.success('Produit modifié')
      onSaved()
      onClose()
    } catch (e: any) {
      toast.error('Modification impossible', e?.response?.data?.message ?? e?.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={`Modification rapide : ${product.name}`} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 999, background: 'rgba(43,20,36,.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <form onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); save() }}
        style={{ width: '100%', maxWidth: 440, background: 'var(--paper)', borderRadius: 'var(--r-lg)', border: '1px solid var(--line-2)', boxShadow: 'var(--sh-lg)', overflow: 'hidden' }}>
        <div style={{ padding: '16px 22px', borderBottom: '1px solid var(--line-2)', display: 'flex', alignItems: 'center', gap: 12 }}>
          {product.images?.[0] && <img src={product.images[0]} alt="" style={{ width: 40, height: 40, borderRadius: 'var(--r-sm)', objectFit: 'cover' }} />}
          <h2 className="serif" style={{ fontSize: 21, fontWeight: 600, margin: 0, flex: 1 }}>Modification rapide</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--muted)' }}>
            <Icon name="close" size={19} />
          </button>
        </div>

        <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <label>
            <span style={lbl}>Nom du produit</span>
            <input ref={nameRef} className="field" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {isBalloon ? (
            <p style={{ fontSize: 13, color: 'var(--muted)', margin: 0, lineHeight: 1.5 }}>
              Pour un ballon, le prix et le stock se règlent par taille et par couleur dans la fiche complète.
            </p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label>
                <span style={lbl}>Prix de vente (F)</span>
                <input className="field" inputMode="numeric" value={grouped(price)} onChange={(e) => setPrice(digitsOnly(e.target.value))} />
              </label>
              <label>
                <span style={lbl}>Stock (unités)</span>
                <input className="field" inputMode="numeric" value={stock} onChange={(e) => setStock(digitsOnly(e.target.value))} />
              </label>
            </div>
          )}
        </div>

        <div style={{ padding: '14px 22px', borderTop: '1px solid var(--line-2)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" onClick={onOpenFull} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--coral-deep)', fontWeight: 600, fontSize: 13, marginRight: 'auto', padding: 0 }}>
            Fiche complète
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Annuler</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={!changed || !valid || saving}
            style={{ opacity: !changed || !valid || saving ? 0.5 : 1 }}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </div>
  )
}
