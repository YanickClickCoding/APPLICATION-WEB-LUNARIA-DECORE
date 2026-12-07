import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import PaymentMethods from '@/components/payment/PaymentMethods'
import { maxQuantity, useCartStore } from '@/stores/useCartStore'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'

export default function CartDrawer() {
  const { items, total, isOpen, closeCart, removeItem, updateQuantity } = useCartStore()

  // Fermeture au clavier (Échap) — règle a11y "escape-routes"
  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeCart() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, closeCart])

  // Panier ouvert : on FIGE le scroll de la page derrière. Sur mobile,
  // `overflow: hidden` seul est ignoré → on fige le body en `position: fixed` à
  // sa position de scroll courante, puis on restaure exactement cette position
  // à la fermeture (méthode fiable iOS/Android).
  useEffect(() => {
    if (!isOpen) return
    const scrollY = window.scrollY
    const body = document.body
    const prev = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
    }
    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.left = '0'
    body.style.right = '0'
    body.style.width = '100%'
    body.style.overflow = 'hidden'
    return () => {
      body.style.position = prev.position
      body.style.top = prev.top
      body.style.left = prev.left
      body.style.right = prev.right
      body.style.width = prev.width
      body.style.overflow = prev.overflow
      window.scrollTo(0, scrollY) // restaure la position exacte
    }
  }, [isOpen])

  if (!isOpen) return null

  return (
    <>
      <div onClick={closeCart} aria-hidden="true"
        style={{ position: 'fixed', inset: 0, background: 'rgba(43,20,36,.5)', backdropFilter: 'blur(3px)', zIndex: 60 }} />

      <aside role="dialog" aria-modal="true" aria-label="Votre panier" style={{
        position: 'fixed', right: 0, top: 0, height: '100%', width: '100%', maxWidth: 440,
        background: 'var(--paper)', zIndex: 70, display: 'flex', flexDirection: 'column',
        boxShadow: 'var(--sh-lg)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '22px 24px', borderBottom: '1px solid var(--line-2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="cart" size={20} color="var(--coral)" />
            <h2 className="serif" style={{ fontSize: 22, fontWeight: 600 }}>Votre panier</h2>
            <span className="tag" style={{ background: 'var(--coral-soft)', color: 'var(--coral-deep)' }}>{items.length}</span>
          </div>
          <button onClick={closeCart} aria-label="Fermer le panier" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
            <Icon name="close" size={20} color="var(--muted)" />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', padding: 16 }}>
          {items.length === 0 ? (
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, textAlign: 'center' }}>
              <Icon name="cart" size={48} color="var(--line)" />
              <p style={{ color: 'var(--muted)' }}>Votre panier est vide</p>
              <button onClick={closeCart} className="btn btn-ghost btn-sm">Continuer mes achats</button>
            </div>
          ) : items.map((item) => {
            const name = item.product?.name ?? item.service?.name ?? ''
            const image = item.product?.images?.[0] ?? item.service?.images?.[0] ?? ''
            return (
              <div key={item._id} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: 12, borderRadius: 'var(--r-md)', border: '1px solid var(--line-2)', marginBottom: 12 }}>
                <div style={{ width: 72, height: 72, borderRadius: 'var(--r-sm)', overflow: 'hidden', flexShrink: 0, background: 'var(--ivory-2)' }}>
                  {image && <img src={image} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="serif" style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.2 }}>{name}</div>
                  {item.balloonBreakdown && (
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>
                      {item.balloonSize ? `${item.balloonSize} · ` : ''}{item.quantity} douzaine{item.quantity > 1 ? 's' : ''} · {Object.entries(item.balloonBreakdown).map(([c, n]) => `${c} ×${n}`).join(' · ')}
                    </div>
                  )}
                  <div style={{ color: 'var(--coral)', fontWeight: 700, fontSize: 14, marginTop: 4 }}>{fmt(item.price)}</div>
                  {/* justify-content: space-between — la poubelle est repoussée à
                      DROITE, loin du « + », pour éviter les suppressions par
                      erreur en incrémentant la quantité. */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                    {/* Un ballon a une répartition fixe (12 × douzaine) → quantité non
                        modifiable ici ; on la change en revenant sur la fiche. */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, border: '1.5px solid var(--line)', borderRadius: 'var(--r-pill)', padding: '5px 12px', opacity: item.balloonBreakdown ? 0.5 : 1 }}>
                      {(() => { const atMin = !!item.balloonBreakdown || item.quantity <= 1; return (
                        <button disabled={atMin} aria-label="Diminuer la quantité" onClick={() => updateQuantity(item._id, item.quantity - 1)} style={{ background: 'none', border: 'none', cursor: atMin ? 'not-allowed' : 'pointer', opacity: atMin ? 0.3 : 1, display: 'flex' }}><Icon name="minus" size={13} /></button>
                      ) })()}
                      <span style={{ fontWeight: 700, fontSize: 13, minWidth: 14, textAlign: 'center' }}>{item.quantity}</span>
                      {(() => { const atMax = !!item.balloonBreakdown || item.quantity >= maxQuantity(item); return (
                        <button disabled={atMax} aria-label="Augmenter la quantité" onClick={() => updateQuantity(item._id, item.quantity + 1)} style={{ background: 'none', border: 'none', cursor: atMax ? 'not-allowed' : 'pointer', opacity: atMax ? 0.3 : 1, display: 'flex' }}><Icon name="plus" size={13} /></button>
                      ) })()}
                    </div>
                    <button onClick={() => removeItem(item._id)} aria-label="Retirer du panier"
                      style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', padding: 4, marginLeft: 16 }}>
                      <Icon name="trash" size={15} color="var(--muted-2)" />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {items.length > 0 && (
          <div style={{ padding: 24, borderTop: '1px solid var(--line-2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
              <span style={{ color: 'var(--muted)' }}>Sous-total</span>
              <span className="display" style={{ fontSize: 28 }}>{fmt(total)}</span>
            </div>
            <Link to="/commande" onClick={closeCart} className="btn btn-primary btn-lg" style={{ width: '100%' }}>
              Passer la commande <Icon name="arrow" size={18} color="#fff" />
            </Link>
            <PaymentMethods style={{ marginTop: 14 }} />
          </div>
        )}
      </aside>
    </>
  )
}
