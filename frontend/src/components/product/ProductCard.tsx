import { useNavigate } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import type { Product } from '@/types'
import { useCartStore } from '@/stores/useCartStore'
import { useAuthStore } from '@/stores/useAuthStore'
import FavoriteButton from '@/components/product/FavoriteButton'
import { clickable } from '@/hooks/useClickable'
import { cloudinaryImg } from '@/utils/cloudinaryImg'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'

/** Prix affiché sur la carte. Un produit « détaillé » (ballon) n'a pas de prix
 *  unique (prix par taille) → convention e-commerce : « À partir de X F » (le
 *  plus bas). Un seul prix si toutes les tailles sont au même tarif. */
function priceLabel(p: Product): string {
  if (p.productType === 'BALLOON') {
    const prices = (p.balloonSizes ?? []).map((s) => Number(s.price) || 0).filter((n) => n > 0)
    if (prices.length === 0) return '—'
    const min = Math.min(...prices), max = Math.max(...prices)
    return min === max ? fmt(min) : `À partir de ${fmt(min)}`
  }
  return fmt(p.price)
}

export default function ProductCard({ product }: { product: Product }) {
  const { addProduct } = useCartStore()
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const isAdmin = user?.role === 'ADMIN'
  const cat = typeof product.category === 'object' ? product.category?.name : ''

  return (
    <div className="card lun-prodcard" {...clickable(() => navigate(`/produit/${product.slug}`), product.name)}>
      <div className="lun-prodcard-media">
        {/* Wrapper de clip DÉDIÉ à l'image : contient le zoom au survol sans
            déborder des coins arrondis. Le cœur (en dehors) reste libre de
            s'envoler au-dessus de la carte. */}
        <div className="lun-prodcard-imgwrap">
          {product.images?.[0] && <img src={cloudinaryImg(product.images[0], 'card')} alt={product.name} loading="lazy" decoding="async" />}
        </div>
        {!isAdmin && (
          <FavoriteButton productId={product._id} className="lun-prodcard-fav" size={16} heartSize={14} stopPropagation />
        )}
        {product.comparePrice && <span className="lun-prodcard-promo">Promo</span>}
      </div>
      <div className="lun-prodcard-body">
        <div className="lun-prodcard-cat">{cat}</div>
        <div className="serif lun-prodcard-name">{product.name}</div>
        <div className="lun-prodcard-foot">
          <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 8 }}>
            <span className="lun-prodcard-price">{priceLabel(product)}</span>
            {product.productType !== 'BALLOON' && product.comparePrice != null && product.comparePrice > product.price && (
              <span style={{ fontSize: 13, color: 'var(--muted-2)', textDecoration: 'line-through' }}>{fmt(product.comparePrice)}</span>
            )}
          </span>
          {!isAdmin && (
            <button onClick={(e) => { e.stopPropagation(); addProduct(product) }} className="lun-prodcard-add" aria-label="Ajouter au panier">
              <Icon name="plus" size={17} color="#fff" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
