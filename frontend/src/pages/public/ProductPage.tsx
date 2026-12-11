import { useState, useRef, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import ZoomableImage from '@/components/ui/ZoomableImage'
import PlanCTA from '@/components/ui/PlanCTA'
import { productsService } from '@/services/products.service'
import { reviewsService } from '@/services/reviews.service'
import Stars from '@/components/ui/Stars'
import { useCartStore } from '@/stores/useCartStore'
import { useAuthStore } from '@/stores/useAuthStore'
import { useToastStore } from '@/stores/useToastStore'
import FavoriteButton from '@/components/product/FavoriteButton'
import { clickable } from '@/hooks/useClickable'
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
  // Visionneuse plein écran (clic sur l'image) : montre l'image EN ENTIER,
  // comme la lightbox de la page Galerie.
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [qty, setQty] = useState(1)
  // Produit ballon : taille choisie + répartition des ballons par couleur.
  const [sizeName, setSizeName] = useState<string>('')
  const [balloons, setBalloons] = useState<Record<string, number>>({})
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  // Carte « Composez votre douzaine » pliable (ouverte par défaut).
  const [composerOpen, setComposerOpen] = useState(true)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Visionneuse : Échap pour fermer, flèches clavier pour naviguer (a11y,
  // même comportement que la lightbox de la Galerie).
  const imgCountRef = useRef(0)
  useEffect(() => {
    if (!lightboxOpen) return
    const onKey = (e: KeyboardEvent) => {
      const count = imgCountRef.current
      if (e.key === 'Escape') setLightboxOpen(false)
      else if (e.key === 'ArrowLeft' && count > 1) setActiveImg((i) => (i - 1 + count) % count)
      else if (e.key === 'ArrowRight' && count > 1) setActiveImg((i) => (i + 1) % count)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightboxOpen])

  // Miniatures : défilement « cliquer-maintenir puis glisser » à la souris
  // (le tactile garde le scroll natif au doigt). Un glissement > 5px est
  // considéré comme un drag : le clic qui suit ne change PAS d'image.
  const thumbsRef = useRef<HTMLDivElement>(null)
  const thumbsDrag = useRef({ down: false, startX: 0, startScroll: 0, moved: false })
  const onThumbsPointerDown = (e: React.PointerEvent) => {
    const el = thumbsRef.current
    if (!el || e.pointerType !== 'mouse') return
    thumbsDrag.current = { down: true, startX: e.clientX, startScroll: el.scrollLeft, moved: false }
  }
  const onThumbsPointerMove = (e: React.PointerEvent) => {
    const el = thumbsRef.current
    const d = thumbsDrag.current
    if (!el || !d.down) return
    const dx = e.clientX - d.startX
    if (Math.abs(dx) > 5) d.moved = true
    if (d.moved) el.scrollLeft = d.startScroll - dx
  }
  const onThumbsPointerUp = () => { thumbsDrag.current.down = false }
  const onThumbsClickCapture = (e: React.MouseEvent) => {
    if (thumbsDrag.current.moved) {
      e.preventDefault()
      e.stopPropagation()
      thumbsDrag.current.moved = false
    }
  }

  // Liste des couleurs scrollable (au-delà de ~2-3) + flèche « remonter ».
  const colorsRef = useRef<HTMLDivElement>(null)
  const [showScrollTop, setShowScrollTop] = useState(false)
  const { addProduct } = useCartStore()
  const cartItems = useCartStore((st) => st.items)
  const { user } = useAuthStore()
  const isAdmin = user?.role === 'ADMIN'
  const toast = useToastStore()

  const { data: product, isLoading } = useQuery({
    queryKey: ['product', slug],
    queryFn: () => productsService.getBySlug(slug!).then((r) => r.data),
    enabled: !!slug,
  })

  // Avis approuvés du produit → note moyenne + nombre d'avis (ligne compacte).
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
  imgCountRef.current = product.images?.length ?? 0
  const discount = product.comparePrice ? Math.round((1 - product.price / product.comparePrice) * 100) : null
  const reviewList = reviews ?? []
  const reviewCount = reviewList.length
  const avgRating = reviewCount
    ? Math.round((reviewList.reduce((s, r) => s + r.rating, 0) / reviewCount) * 10) / 10
    : 0

  const isBalloon = product.productType === 'BALLOON'
  const balloonColors = product.balloonColors ?? []
  const balloonSizes = product.balloonSizes ?? []
  // Un ballon SANS tailles configurées (ancien produit) : on ne l'affiche pas
  // comme « en rupture » à tort, mais comme non encore configuré.
  const balloonNotConfigured = isBalloon && balloonSizes.length === 0
  // Taille sélectionnée (prix + stock). Le prix des ballons dépend de la taille.
  const size = balloonSizes.find((s) => s.name === sizeName)
  const maxDozens = size ? Math.floor((Number(size.stock) || 0) / 12) : 0
  const needed = 12 * qty // ballons requis = 12 par douzaine
  const chosen = Object.values(balloons).reduce((s, n) => s + (n || 0), 0)
  // Disponibilité : stock standard, OU (ballon) au moins une taille avec ≥ 1 douzaine.
  const anyBalloonStock = balloonSizes.some((s) => (Number(s.stock) || 0) >= 12)
  const inStock = isBalloon ? anyBalloonStock : product.stock > 0
  // Prix affiché : celui de la taille choisie pour un ballon, sinon prix produit.
  const displayPrice = isBalloon ? (size?.price ?? balloonSizes[0]?.price ?? product.price) : product.price
  // Prix ballon le plus bas (pour « À partir de » tant qu'aucune taille choisie).
  const minBalloonPrice = isBalloon
    ? Math.min(...balloonSizes.map((s) => Number(s.price) || 0).filter((n) => n > 0).concat(displayPrice))
    : displayPrice

  // Borne la quantité d'une couleur entre 0 et le stock disponible de cette
  // couleur pour la taille choisie (anti-dépassement côté client).
  const setColor = (name: string, value: number) => {
    const colorStock = Number(size?.stockByColor?.[name]) || 0
    setBalloons((b) => ({ ...b, [name]: Math.max(0, Math.min(value, colorStock)) }))
  }

  // Produit standard : ce qui reste ajoutable compte tenu du panier.
  const inCart = isBalloon ? 0 : cartItems
    .filter((i) => i.product?._id === product._id && !i.balloonBreakdown)
    .reduce((n, i) => n + i.quantity, 0)
  const remaining = isBalloon ? Infinity : Math.max(0, (Number(product.stock) || 0) - inCart)
  const cartFull = !isBalloon && inStock && remaining === 0

  const handleAdd = () => {
    if (isBalloon) {
      if (!size) {
        toast.error('Taille requise', 'Choisissez une taille de ballon.')
        return
      }
      if (chosen !== needed) {
        toast.error('Répartition incomplète', `Choisissez exactement ${needed} ballon(s) (${qty} douzaine${qty > 1 ? 's' : ''}).`)
        return
      }
      const breakdown = Object.fromEntries(Object.entries(balloons).filter(([, n]) => n > 0))
      addProduct(product, qty, { size: size.name, breakdown, price: size.price })
      toast.success('Ajouté au panier', `${product.name} · ${size.name} · ${qty} douzaine${qty > 1 ? 's' : ''}`)
      return
    }
    if (cartFull) return
    const added = Math.min(qty, remaining)
    addProduct(product, added)
    toast.success('Ajouté au panier', `${product.name} × ${added}`)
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
          <div className="lun-fiche-main" style={{ position: 'relative' }}>
            {product.images?.[activeImg] && (
              <img
                src={cloudinaryImg(product.images[activeImg], 'detail')}
                alt={product.name}
                decoding="async"
                {...clickable(() => setLightboxOpen(true), "Voir l'image en entier")}
                style={{ cursor: 'zoom-in' }}
              />
            )}
            {product.images?.length > 1 && (
              <>
                <button type="button" aria-label="Image précédente"
                  onClick={() => setActiveImg((i) => (i - 1 + product.images.length) % product.images.length)}
                  className="lun-fiche-nav" style={{ left: 12 }}>
                  <Icon name="chevl" size={20} color="var(--ink)" />
                </button>
                <button type="button" aria-label="Image suivante"
                  onClick={() => setActiveImg((i) => (i + 1) % product.images.length)}
                  className="lun-fiche-nav" style={{ right: 12 }}>
                  <Icon name="chevr" size={20} color="var(--ink)" />
                </button>
                <div style={{ position: 'absolute', bottom: 12, left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,.55)', color: '#fff', fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 999 }}>
                  {activeImg + 1} / {product.images.length}
                </div>
              </>
            )}
          </div>
          {product.images?.length > 1 && (
            <div
              className="lun-fiche-thumbs"
              ref={thumbsRef}
              onPointerDown={onThumbsPointerDown}
              onPointerMove={onThumbsPointerMove}
              onPointerUp={onThumbsPointerUp}
              onPointerLeave={onThumbsPointerUp}
              onClickCapture={onThumbsClickCapture}
            >
              {product.images.map((img, i) => (
                <button key={i} onClick={() => setActiveImg(i)} className={`lun-fiche-thumb ${i === activeImg ? 'is-active' : ''}`}>
                  <img src={cloudinaryImg(img, 'thumb')} alt="" loading="lazy" decoding="async" draggable={false} />
                </button>
              ))}
            </div>
          )}

          {/* Bloc résumé des avis, sous la photo : grande note + répartition. */}
          <div className="lun-fiche-rate-box">
            <div className="lun-fiche-rate-score">
              <div className="display lun-fiche-rate-num">{avgRating.toFixed(1)}</div>
              <div style={{ margin: '6px 0 3px' }}><Stars value={avgRating} size={15} /></div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{reviewCount} avis</div>
            </div>
            <div className="lun-fiche-rate-bars">
              {[5, 4, 3, 2, 1].map((star) => {
                const n = reviewList.filter((r) => Math.round(r.rating) === star).length
                const pct = reviewCount ? Math.round((n / reviewCount) * 100) : 0
                return (
                  <div key={star} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                    <span style={{ fontSize: 12, color: 'var(--muted)', width: 30, flexShrink: 0 }}>{star} ★</span>
                    <div className="lun-fiche-rate-track">
                      <div className="lun-fiche-rate-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--muted)', width: 18, textAlign: 'right', flexShrink: 0 }}>{n}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Infos */}
        <div className="lun-fiche-info">
          <div className="eyebrow">{cat}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <h1 className="display lun-fiche-title" style={{ margin: 0 }}>{product.name}</h1>
            {product.isFeatured && (
              <span className="tag" style={{ background: 'var(--coral-soft)', color: 'var(--coral-deep)', fontWeight: 700 }}>Best-seller</span>
            )}
          </div>

          {/* Ligne compacte : note + nombre d'avis (toujours affichée). */}
          <div className="lun-fiche-rate">
            <Stars value={avgRating} size={16} />
            <span className="lun-fiche-rate-txt">{avgRating.toFixed(1)} · {reviewCount} avis</span>
          </div>

          <p className="lun-fiche-desc">{product.description}</p>
          {/* Description propre à la taille de ballon choisie (si renseignée). */}
          {isBalloon && size?.description && (
            <p className="lun-fiche-desc" style={{ marginTop: -6, color: 'var(--coral-deep)', fontWeight: 600 }}>
              {size.name} — {size.description}
            </p>
          )}

          <div className="display lun-fiche-price">
            {/* Ballon sans taille choisie : « À partir de » (prix mini). Une fois
                la taille choisie, le prix exact de cette taille. */}
            {isBalloon && !size && <span style={{ fontSize: 16, fontWeight: 400, color: 'var(--muted)', marginRight: 8 }}>À partir de</span>}
            {fmt(isBalloon && !size ? minBalloonPrice : displayPrice)} <span className="cur">CFA{isBalloon ? ' / douzaine' : ''}</span>
            {!isBalloon && product.comparePrice && (
              <>
                <span className="old">{fmt(product.comparePrice)}</span>
                <span className="tag" style={{ background: 'var(--coral-soft)', color: 'var(--coral-deep)', fontSize: 13 }}>-{discount}%</span>
              </>
            )}
          </div>
          <div className="lun-fiche-stock" style={{ color: (inStock || balloonNotConfigured) ? 'var(--gold)' : 'var(--coral)' }}>
            ● {balloonNotConfigured
              ? 'Bientôt disponible'
              : inStock
                ? (isBalloon ? (size ? `${size.name} · ${maxDozens} douzaine${maxDozens > 1 ? 's' : ''} disponible${maxDozens > 1 ? 's' : ''}` : 'Vendu par douzaine · choisissez une taille') : `En stock · installation sous 48h`)
                : 'Rupture de stock'}
          </div>

          {/* Choix de la taille (le prix varie selon la taille). */}
          {isBalloon && inStock && !isAdmin && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>Choisissez la taille</div>
              <div ref={dropdownRef} style={{ position: 'relative', width: '100%' }}>
                <button
                  type="button"
                  onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                  style={{
                    width: '100%',
                    padding: '14px 20px',
                    borderRadius: '999px',
                    border: '1px solid var(--line)',
                    background: 'var(--paper)',
                    fontSize: '15px',
                    fontWeight: 600,
                    color: 'var(--ink)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    boxShadow: 'var(--sh-sm)'
                  }}
                >
                  <span>
                    {sizeName 
                      ? `${sizeName} — ${fmt(balloonSizes.find(s => s.name === sizeName)?.price || 0)} CFA / dz`
                      : 'Sélectionner une taille...'}
                  </span>
                  <div style={{ transform: isDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', display: 'flex' }}>
                    <Icon name="chevd" size={16} color="var(--ink)" />
                  </div>
                </button>
                
                {isDropdownOpen && (
                  <div style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    marginTop: 8,
                    background: 'var(--paper)',
                    border: '1px solid var(--line)',
                    borderRadius: 'var(--r-md)',
                    boxShadow: 'var(--sh-md)',
                    zIndex: 10,
                    overflow: 'hidden'
                  }}>
                    {balloonSizes.map((s, index) => {
                      const soldOut = (Number(s.stock) || 0) < 12
                      const isSelected = s.name === sizeName
                      return (
                        <button
                          key={s.name}
                          type="button"
                          disabled={soldOut}
                          onClick={() => {
                            if (!soldOut) {
                              setSizeName(s.name)
                              setBalloons({})
                              setQty(1)
                              setIsDropdownOpen(false)
                              setComposerOpen(true)
                            }
                          }}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '14px 20px',
                            background: isSelected ? 'var(--coral-soft)' : 'transparent',
                            border: 'none',
                            borderBottom: index < balloonSizes.length - 1 ? '1px solid var(--line-2)' : 'none',
                            fontSize: '15px',
                            fontWeight: isSelected ? 700 : 500,
                            color: soldOut ? 'var(--muted)' : (isSelected ? 'var(--coral-deep)' : 'var(--ink)'),
                            cursor: soldOut ? 'not-allowed' : 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            transition: 'background 0.2s'
                          }}
                          onMouseEnter={(e) => {
                            if (!soldOut && !isSelected) e.currentTarget.style.background = 'var(--ivory-2)'
                          }}
                          onMouseLeave={(e) => {
                            if (!soldOut && !isSelected) e.currentTarget.style.background = 'transparent'
                          }}
                        >
                          <span>{s.name}</span>
                          <span style={{ fontSize: '14px', color: isSelected ? 'var(--coral-deep)' : 'var(--muted)' }}>
                            {fmt(s.price)} CFA {soldOut ? '(Épuisé)' : ''}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Composition des couleurs pour un produit ballon (après le choix de taille). */}
          {isBalloon && inStock && !isAdmin && size && (
            <div style={{ marginTop: 16, padding: 16, border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', background: 'var(--paper)' }}>
              {/* En-tête cliquable : plie/déplie la carte. */}
              <button type="button" onClick={() => setComposerOpen((o) => !o)}
                aria-expanded={composerOpen}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', background: 'none', border: 'none', padding: 0, cursor: 'pointer', marginBottom: composerOpen ? 12 : 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
                  <Icon name="chevd" size={16} color="var(--muted)" style={{ transform: composerOpen ? 'none' : 'rotate(-90deg)', transition: 'transform .2s' }} />
                  Composez votre douzaine
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: chosen === needed ? 'var(--gold)' : 'var(--coral)' }}>{chosen} / {needed}</span>
              </button>
              {composerOpen && (<>
              <div style={{ position: 'relative' }}>
                <div
                  ref={colorsRef}
                  onScroll={(e) => setShowScrollTop(e.currentTarget.scrollTop > 8)}
                  className="lun-balloon-colors"
                  style={{ display: 'grid', gap: 10, maxHeight: 148, overflowY: 'auto', paddingRight: 4 }}
                >
                  {balloonColors.map((color) => {
                    const val = balloons[color] ?? 0
                    const remaining = needed - chosen
                    // Stock disponible de CETTE couleur pour la taille choisie
                    // (en ballons). Le client ne peut pas dépasser ce stock.
                    const colorStock = Number(size?.stockByColor?.[color]) || 0
                    const soldOut = colorStock <= 0
                    // On peut ajouter tant qu'il reste à placer ET qu'il reste du
                    // stock de cette couleur.
                    const canPlus = remaining > 0 && val < colorStock
                    // « +12 » / « −12 » : une douzaine de cette couleur, bornée par
                    // ce qu'il reste à placer / par ce qui est déjà posé.
                    const addDozen = () => setColor(color, val + Math.min(12, remaining, colorStock - val))
                    const removeDozen = () => setColor(color, val - Math.min(12, val))
                    return (
                      <div key={color} className="lun-balloon-row" style={{ opacity: soldOut ? 0.5 : 1 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 500 }}>{color}</div>
                          <div style={{ fontSize: 11.5, color: soldOut ? 'var(--coral)' : 'var(--muted)' }}>
                            {soldOut ? 'Épuisée' : colorStock < 12 ? `${colorStock} ballon${colorStock > 1 ? 's' : ''} dispo` : `${Math.floor(colorStock / 12)} dz dispo`}
                          </div>
                        </div>
                        {/* Contrôles alignés, tous à la même hauteur : −12 · [− val +] · +12 */}
                        <div className="lun-balloon-ctrls">
                          <button type="button" onClick={removeDozen} disabled={val < 12}
                            className="lun-dozen-btn" aria-label={`Retirer une douzaine de ${color}`} title="Retirer une douzaine">−12</button>
                          <div className="lun-fiche-qty" style={{ margin: 0 }}>
                            <button type="button" onClick={() => setColor(color, val - 1)} disabled={val <= 0} aria-label={`Retirer un ballon ${color}`}><Icon name="minus" size={15} /></button>
                            <span>{val}</span>
                            <button type="button" onClick={() => setColor(color, val + 1)} disabled={!canPlus} aria-label={`Ajouter un ballon ${color}`}><Icon name="plus" size={15} /></button>
                          </div>
                          <button type="button" onClick={addDozen} disabled={remaining <= 0 || soldOut || val >= colorStock}
                            className="lun-dozen-btn" aria-label={`Ajouter une douzaine de ${color}`} title="Ajouter une douzaine">+12</button>
                        </div>
                      </div>
                    )
                  })}
                </div>
                {/* Flèche « remonter » : apparaît dès qu'on a scrollé la liste. */}
                {showScrollTop && (
                  <button type="button" aria-label="Revenir en haut de la liste"
                    onClick={() => colorsRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                    style={{ position: 'absolute', top: -6, right: 6, width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--line)', background: 'var(--paper)', boxShadow: 'var(--sh-sm)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="chevl" size={16} color="var(--ink)" style={{ transform: 'rotate(90deg)' }} />
                  </button>
                )}
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10 }}>
                Chaque douzaine = 12 ballons à répartir librement entre les couleurs.
              </div>
              </>)}
            </div>
          )}

          {inStock && !isAdmin && (
            <>
              {/* Un ballon exige d'abord le choix d'une taille : tant qu'aucune
                  n'est choisie, la quantité et l'ajout au panier sont bloqués
                  (sinon « + » butait sur maxDozens=0 → affichait 0). */}
              {isBalloon && !size ? (
                <div className="lun-fiche-buy">
                  <button type="button" disabled className="btn btn-primary btn-lg" style={{ flex: 1, minWidth: 200, opacity: .5, cursor: 'not-allowed' }}>
                    Choisissez une taille d'abord
                  </button>
                  <FavoriteButton productId={product._id} className="btn btn-ghost btn-lg" size={20} heartSize={18} />
                </div>
              ) : (
                <>
                <div className="lun-fiche-buy">
                  <div className="lun-fiche-qty">
                    <button disabled={qty <= 1} aria-label="Diminuer la quantité" style={qty <= 1 ? { opacity: 0.3, cursor: 'not-allowed' } : undefined} onClick={() => setQty(Math.max(1, qty - 1))}><Icon name="minus" size={16} /></button>
                    <span>{qty}</span>
                    {(() => { const max = isBalloon ? maxDozens : Math.max(1, remaining); const atMax = qty >= max; return (
                      <button disabled={atMax} aria-label="Augmenter la quantité" style={atMax ? { opacity: 0.3, cursor: 'not-allowed' } : undefined} onClick={() => setQty(Math.min(max, qty + 1))}><Icon name="plus" size={16} /></button>
                    ) })()}
                  </div>
                  <button onClick={handleAdd} disabled={cartFull} className="btn btn-primary btn-lg" style={{ flex: 1, minWidth: 200, ...(cartFull ? { opacity: 0.45, cursor: 'not-allowed' } : {}) }}>Ajouter au panier <Icon name="cart" size={18} color="#fff" /></button>
                  <FavoriteButton productId={product._id} className="btn btn-ghost btn-lg" size={20} heartSize={18} />
                </div>
                {cartFull && (
                  <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--muted)' }}>
                    Vous avez déjà tout le stock disponible ({inCart}) dans votre panier.
                  </p>
                )}
                </>
              )}
            </>
          )}
          {isAdmin && (
            <div style={{ marginTop: 8, padding: '12px 16px', background: 'var(--ivory-2)', borderRadius: 'var(--r-md)', fontSize: 13.5, color: 'var(--muted)' }}>
              Vue administrateur — l'achat est réservé aux comptes clients.
            </div>
          )}

          {/* Depuis la fiche produit : on ouvre le formulaire de planification
              VIDE (pas de pré-remplissage du nom du produit). */}
          <PlanCTA className="btn btn-ghost btn-lg" style={{ width: '100%', marginTop: 12, marginBottom: 16 }}>
            Demander une décoration sur mesure
          </PlanCTA>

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

      {/* Visionneuse plein écran : l'image EN ENTIER, même style que la Galerie
          (fond sombre, fermer en cliquant à côté ou avec Échap, flèches). */}
      {lightboxOpen && product.images?.[activeImg] && (
        <div onClick={() => setLightboxOpen(false)} className="lun-lightbox" role="dialog" aria-modal="true" aria-label={`Aperçu de ${product.name}`}>
          <button onClick={() => setLightboxOpen(false)} className="lun-lb-btn lun-lb-close" aria-label="Fermer l'aperçu">
            <Icon name="close" size={18} color="#fff" />
          </button>
          {product.images.length > 1 && (
            <button onClick={(e) => { e.stopPropagation(); setActiveImg((i) => (i - 1 + product.images.length) % product.images.length) }}
              className="lun-lb-btn lun-lb-prev" aria-label="Image précédente">
              <Icon name="chevl" size={20} color="#fff" />
            </button>
          )}
          <ZoomableImage src={cloudinaryImg(product.images[activeImg], 'full')} alt={product.name} />
          {product.images.length > 1 && (
            <>
              <button onClick={(e) => { e.stopPropagation(); setActiveImg((i) => (i + 1) % product.images.length) }}
                className="lun-lb-btn lun-lb-next" aria-label="Image suivante">
                <Icon name="chevr" size={20} color="#fff" />
              </button>
              <div style={{ position: 'absolute', bottom: 20, left: '50%', transform: 'translateX(-50%)', background: 'rgba(255,255,255,.12)', color: '#fff', fontSize: 13, fontWeight: 600, padding: '4px 12px', borderRadius: 999 }}>
                {activeImg + 1} / {product.images.length}
              </div>
            </>
          )}
        </div>
      )}

      <style>{`
        .lun-fiche-nav {
          position: absolute; top: 50%;
          width: 40px; height: 40px; border-radius: 50%;
          background: rgba(255,255,255,.92); border: 1px solid var(--line);
          display: flex; align-items: center; justify-content: center;
          cursor: pointer; box-shadow: var(--sh-sm); z-index: 2;
          /* Masquées par défaut, révélées au survol de l'image (desktop) */
          opacity: 0; transform: translateY(-50%) scale(.9);
          transition: opacity .18s ease, transform .18s ease, background .15s;
          pointer-events: none;
        }
        .lun-fiche-main:hover .lun-fiche-nav { opacity: 1; transform: translateY(-50%) scale(1); pointer-events: auto; }
        .lun-fiche-nav:hover { background: #fff; }
        .lun-fiche-nav:focus-visible { opacity: 1; transform: translateY(-50%) scale(1); pointer-events: auto; }
        /* Sur écrans tactiles (pas de survol) : flèches toujours cliquables
           mais ADOUCIES (semi-transparentes, sans ombre) pour ne pas masquer
           la photo ; elles restent parfaitement visibles au doigt. */
        @media (hover: none) {
          .lun-fiche-nav {
            opacity: .55; transform: translateY(-50%) scale(1); pointer-events: auto;
            background: rgba(255,255,255,.55); border-color: transparent; box-shadow: none;
          }
        }
      `}</style>
    </div>
  )
}
