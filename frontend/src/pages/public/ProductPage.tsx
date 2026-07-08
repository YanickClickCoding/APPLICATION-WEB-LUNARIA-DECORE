import { useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import Stars from '@/components/ui/Stars'
import { productsService } from '@/services/products.service'
import { reviewsService } from '@/services/reviews.service'
import { useCartStore } from '@/stores/useCartStore'
import { useAuthStore } from '@/stores/useAuthStore'
import { useToastStore } from '@/stores/useToastStore'
import { useFavorites } from '@/hooks/useFavorites'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import Seo from '@/components/seo/Seo'
import { cloudinaryImg } from '@/utils/cloudinaryImg'

const fmt = (n: number) => n.toLocaleString('fr-FR')

const REASSURANCE: [string, string][] = [
  ['truck', 'Livraison & pose'],
  ['shield', 'Paiement sécurisé'],
  ['chat', 'Conseil dédié'],
]

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>()
  const [activeImg, setActiveImg] = useState(0)
  const [qty, setQty] = useState(1)
  const [reviewSort, setReviewSort] = useState<'recent' | 'best'>('recent')
  const { addProduct } = useCartStore()
  const { isFavorite, toggle } = useFavorites()
  const { user } = useAuthStore()
  const isAdmin = user?.role === 'ADMIN'
  const toast = useToastStore()
  const navigate = useNavigate()

  const { data: product, isLoading } = useQuery({
    queryKey: ['product', slug],
    queryFn: () => productsService.getBySlug(slug!).then((r) => r.data),
    enabled: !!slug,
  })

  // Avis approuvés du produit (liés aux commandes qui le contiennent).
  const { data: reviews } = useQuery({
    queryKey: ['product-reviews', product?._id],
    queryFn: () => reviewsService.byProduct(product!._id).then((r) => r.data),
    enabled: !!product?._id,
  })

  if (isLoading) return <LoadingSpinner fullScreen />
  if (!product) return (
    <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <p style={{ color: 'var(--muted)' }}>Produit introuvable · <Link to="/catalogue" style={{ color: 'var(--coral)' }}>Retour</Link></p>
    </div>
  )

  const cat = typeof product.category === 'object' ? product.category?.name : ''
  const discount = product.comparePrice ? Math.round((1 - product.price / product.comparePrice) * 100) : null

  const handleAdd = () => {
    addProduct(product, qty)
    toast.success('Ajouté au panier', `${product.name} × ${qty}`)
  }

  return (
    <div className="lun-fiche">
      <Seo
        title={product.name}
        description={(product.description || `${product.name} — décoration disponible chez LUNARIA à Cotonou.`).slice(0, 160)}
        path={`/produit/${slug}`}
        image={product.images?.[0] || undefined}
        type="product"
      />
      {/* Fil d'ariane */}
      <div className="lun-fiche-bread">
        <Link to="/catalogue">Boutique</Link>
        <span className="lun-fiche-sep">/</span>
        <span>{cat}</span>
        <span className="lun-fiche-sep">/</span>
        <span className="lun-fiche-current">{product.name}</span>
      </div>

      <div className="lun-fiche-grid">
        {/* Galerie */}
        <div className="lun-fiche-gallery">
          <div className="lun-fiche-main">
            {product.images?.[activeImg] && <img src={cloudinaryImg(product.images[activeImg], 'detail')} alt={product.name} decoding="async" />}
          </div>
          {product.images?.length > 1 && (
            <div className="lun-fiche-thumbs">
              {product.images.slice(0, 4).map((img, i) => (
                <button key={i} onClick={() => setActiveImg(i)} className={`lun-fiche-thumb ${i === activeImg ? 'is-active' : ''}`}>
                  <img src={cloudinaryImg(img, 'thumb')} alt="" loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Infos */}
        <div className="lun-fiche-info">
          <div className="eyebrow">{cat}</div>
          <h1 className="display lun-fiche-title">{product.name}</h1>

          {(() => {
            const list = reviews ?? []
            const total = list.length
            const average = total ? Math.round((list.reduce((s, r) => s + r.rating, 0) / total) * 10) / 10 : 0
            const dist = [5, 4, 3, 2, 1].map((star) => ({ star, n: list.filter((r) => Math.round(r.rating) === star).length }))
            return (
              <>
                {/* Ligne compacte cliquable → défile vers les avis */}
                <a href="#avis" className="lun-fiche-rate" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <Stars value={average} size={16} />
                  <span className="lun-fiche-rate-txt">{average.toFixed(1)} · {total} avis</span>
                  {product.isFeatured && <span className="tag" style={{ background: 'var(--coral-soft)', color: 'var(--coral-deep)' }}>Best-seller</span>}
                </a>

                {/* Bloc résumé : grande note + répartition par étoiles */}
                {total > 0 && (
                  <div className="card lun-rate-box" style={{ padding: 18, display: 'flex', gap: 22, alignItems: 'center', margin: '4px 0 16px' }}>
                    <div style={{ textAlign: 'center', minWidth: 92, flexShrink: 0 }}>
                      <div className="display" style={{ fontSize: 42, lineHeight: 1, color: 'var(--ink)' }}>{average.toFixed(1)}</div>
                      <div style={{ margin: '6px 0 3px' }}><Stars value={average} size={15} /></div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{total} avis</div>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {dist.map(({ star, n }) => {
                        const pct = total ? Math.round((n / total) * 100) : 0
                        return (
                          <div key={star} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                            <span style={{ fontSize: 12, color: 'var(--muted)', width: 30, flexShrink: 0 }}>{star} ★</span>
                            <div style={{ flex: 1, height: 7, borderRadius: 999, background: 'var(--ivory-2)', overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: 'var(--gold)', borderRadius: 999 }} />
                            </div>
                            <span style={{ fontSize: 11.5, color: 'var(--muted-2)', width: 20, textAlign: 'right', flexShrink: 0 }}>{n}</span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </>
            )
          })()}

          <p className="lun-fiche-desc">{product.description}</p>

          <div className="display lun-fiche-price">
            {fmt(product.price)} <span className="cur">CFA</span>
            {product.comparePrice && (
              <>
                <span className="old">{fmt(product.comparePrice)}</span>
                <span className="tag" style={{ background: 'var(--coral-soft)', color: 'var(--coral-deep)', fontSize: 13 }}>-{discount}%</span>
              </>
            )}
          </div>
          <div className="lun-fiche-stock" style={{ color: product.stock > 0 ? 'var(--gold)' : 'var(--coral)' }}>
            ● {product.stock > 0 ? `En stock · installation sous 48h` : 'Rupture de stock'}
          </div>

          {product.stock > 0 && !isAdmin && (
            <div className="lun-fiche-buy">
              <div className="lun-fiche-qty">
                <button onClick={() => setQty(Math.max(1, qty - 1))}><Icon name="minus" size={16} /></button>
                <span>{qty}</span>
                <button onClick={() => setQty(Math.min(product.stock, qty + 1))}><Icon name="plus" size={16} /></button>
              </div>
              <button onClick={handleAdd} className="btn btn-primary btn-lg" style={{ flex: 1, minWidth: 200 }}>Ajouter au panier <Icon name="cart" size={18} color="#fff" /></button>
              <button onClick={() => toggle(product._id)} className="btn btn-ghost btn-lg" aria-label={isFavorite(product._id) ? 'Retirer des favoris' : 'Ajouter aux favoris'} style={{ padding: '0 18px' }}>
                <Icon name="heart" size={20} color={isFavorite(product._id) ? 'var(--coral)' : 'var(--ink)'} fill={isFavorite(product._id) ? 'var(--coral)' : 'none'} />
              </button>
            </div>
          )}
          {isAdmin && (
            <div style={{ marginTop: 8, padding: '12px 16px', background: 'var(--ivory-2)', borderRadius: 'var(--r-md)', fontSize: 13.5, color: 'var(--muted)' }}>
              Vue administrateur — l'achat est réservé aux comptes clients.
            </div>
          )}
          <button onClick={() => navigate('/compte/planification')} className="btn btn-ghost btn-lg" style={{ width: '100%', marginTop: 12 }}>
            Demander une décoration sur mesure
          </button>

          <div className="lun-fiche-reassure">
            {REASSURANCE.map(([ic, t]) => (
              <div key={t} className="lun-fiche-reassure-item">
                <Icon name={ic} size={18} color="var(--coral)" /> {t}
              </div>
            ))}
          </div>

          {product.tags?.length > 0 && (
            <div className="lun-fiche-tags">
              {product.tags.map((tag) => (
                <span key={tag} className="lun-fiche-tag">#{tag}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ─── Avis clients ─────────────────────────────────────────── */}
      {(() => {
        const list = reviews ?? []
        const total = list.length
        const sorted = [...list].sort((a, b) =>
          reviewSort === 'best'
            ? b.rating - a.rating
            : new Date(b.approvedAt || b.createdAt).getTime() - new Date(a.approvedAt || a.createdAt).getTime(),
        )
        return (
          <div id="avis" style={{ maxWidth: 860, margin: '56px auto 0', padding: '0 4px', scrollMarginTop: 90 }}>
            <h2 className="serif" style={{ fontSize: 27, fontWeight: 600, marginBottom: 18 }}>Avis clients</h2>

            {total === 0 ? (
              <div className="card" style={{ padding: 28, textAlign: 'center' }}>
                <Stars value={0} size={20} />
                <p style={{ color: 'var(--muted)', fontSize: 14.5, marginTop: 10 }}>
                  Aucun avis pour ce produit pour le moment.<br />
                  Les avis proviennent de clients ayant reçu leur commande.
                </p>
              </div>
            ) : (
              <>
                {/* Tri */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 14 }}>
                  {([['recent', 'Plus récents'], ['best', 'Mieux notés']] as const).map(([key, label]) => (
                    <button key={key} type="button" onClick={() => setReviewSort(key)}
                      style={{ padding: '7px 14px', borderRadius: 999, cursor: 'pointer', fontSize: 13, fontWeight: 600,
                        border: '1px solid var(--line)', background: reviewSort === key ? 'var(--ink)' : 'transparent',
                        color: reviewSort === key ? '#fff' : 'var(--muted)' }}>
                      {label}
                    </button>
                  ))}
                </div>

                {/* Liste des avis */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {sorted.map((r) => {
                    const name = `${r.client?.firstName ?? 'Client'} ${r.client?.lastName?.[0] ? r.client.lastName[0] + '.' : ''}`.trim()
                    return (
                      <div key={r._id} className="card" style={{ padding: 20 }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                          <span style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--coral-soft)', color: 'var(--coral-deep)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, flexShrink: 0 }}>
                            {name[0] ?? 'C'}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 700, fontSize: 14.5 }}>{name}</span>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 700, color: 'var(--gold-deep, #9a6b12)', background: 'var(--gold-soft, #fbf1dc)', borderRadius: 999, padding: '2px 9px' }}>
                                <Icon name="check" size={11} color="var(--gold-deep, #9a6b12)" /> Achat vérifié
                              </span>
                            </div>
                            <div style={{ marginTop: 3 }}><Stars value={r.rating} size={14} /></div>
                          </div>
                          <span style={{ fontSize: 12, color: 'var(--muted-2)', flexShrink: 0 }}>
                            {new Date(r.approvedAt || r.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                          </span>
                        </div>
                        {r.title && <div style={{ fontWeight: 700, fontSize: 15, margin: '12px 0 3px' }}>{r.title}</div>}
                        <p style={{ fontSize: 14.5, color: 'var(--ink)', lineHeight: 1.6, margin: r.title ? 0 : '12px 0 0' }}>{r.comment}</p>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </div>
        )
      })()}

      <style>{`@media (max-width: 560px) { .lun-rev-summary { gap: 20px !important; padding: 20px !important; } }`}</style>
    </div>
  )
}
