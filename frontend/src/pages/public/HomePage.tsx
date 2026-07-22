import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useQuery } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import Stars from '@/components/ui/Stars'
import WhatsAppFab from '@/components/ui/WhatsAppFab'
import ImageCarousel from '@/components/ui/ImageCarousel'
import PlanCTA from '@/components/ui/PlanCTA'
import ProductCard from '@/components/product/ProductCard'
import { productsService } from '@/services/products.service'
import { reviewsService, type PublicReview } from '@/services/reviews.service'
import { blogService } from '@/services/blog.service'
import { deliveryZonesService } from '@/services/deliveryZones.service'
import api from '@/services/api'
import { useAuthStore } from '@/stores/useAuthStore'
import { useFavorites } from '@/hooks/useFavorites'
import { CATEGORIES, GALLERY } from '@/utils/images'
import type { Product, Category, DecorationService, BlogPost } from '@/types'
import Seo from '@/components/seo/Seo'

gsap.registerPlugin(ScrollTrigger)

// Image d'illustration par catégorie (slug). Fallback générique si absent.
const CAT_IMAGE: Record<string, string> = {
  romantique: CATEGORIES.romantique,
  evenement: CATEGORIES.mariage,
  anniversaire: CATEGORIES.anniversaire,
  'baby-shower': CATEGORIES.bapteme,
  'bridal-shower': CATEGORIES.ceremonie,
  noel: CATEGORIES.valentine,
  'deco-chambre': CATEGORIES.romantique,
  'coffrets-et-surprises': CATEGORIES.anniversaire,
  'gonflage-helium-bouquets': CATEGORIES.anniversaire,
  'party-plates': CATEGORIES.anniversaire,
  'sac-cadeaux': CATEGORIES.anniversaire,
  accessoires: CATEGORIES.romantique,
  location: CATEGORIES.ceremonie,
  'fleurs-synthetiques': CATEGORIES.ceremonie,
  'fete-des-meres': CATEGORIES.valentine,
  'fete-des-peres': CATEGORIES.mariage,
}
const catImage = (slug: string) => CAT_IMAGE[slug] ?? CATEGORIES.romantique

const STEPS: [string, string, string][] = [
  ['send', 'Décrivez votre projet', 'Date, lieu, budget, inspirations — en 2 minutes via notre formulaire de planification.'],
  ['edit', 'Recevez votre offre', 'Notre équipe revient sous 48h avec une proposition sur mesure et un devis clair.'],
  ['spark', 'On installe, vous profitez', 'Livraison et mise en scène complète par nos soins le jour J. Vous n’avez rien à porter.'],
]

// Repli : images de stock si aucun produit n'a encore de photo en base.
const BAND_GALLERY_FALLBACK = GALLERY.slice(0, 6).map((g) => g.src)

/** Prénom + initiale du nom, pour signer un avis sans exposer le nom complet. */
const reviewerName = (r: PublicReview) => {
  const f = r.client?.firstName?.trim() || 'Client'
  const l = r.client?.lastName?.trim()
  return l ? `${f} ${l[0].toUpperCase()}.` : f
}

export default function HomePage() {
  const navigate = useNavigate()
  const { isAuthenticated } = useAuthStore()
  // Appelé pour purger les favoris orphelins au montage (badge cohérent)
  useFavorites()

  const { data: featured } = useQuery({
    queryKey: ['products', 'featured'],
    queryFn: () => productsService.getFeatured().then((r) => r.data),
  })

  // Carrousel « sur mesure » : les images de NOS DÉCORATIONS (services de
  // décoration en base ayant une photo). Repli sur les photos des produits, puis
  // sur les images de stock, tant qu'aucun service n'a encore de photo.
  const { data: bandServices } = useQuery<DecorationService[]>({
    queryKey: ['services', 'band-gallery'],
    queryFn: () => api.get<DecorationService[]>('/services').then((r) => r.data),
  })
  const { data: galleryProducts } = useQuery({
    queryKey: ['products', 'band-gallery'],
    queryFn: () => productsService.getAll({ limit: 60 }).then((r) => r.data),
  })
  const bandGallery = useMemo(() => {
    // 1) images des services de décoration
    const services: DecorationService[] = Array.isArray(bandServices) ? bandServices : []
    const svcImgs = services
      .map((s) => s.images?.[0])
      .filter((src): src is string => Boolean(src))
      .slice(0, 8)
    if (svcImgs.length >= 2) return svcImgs
    // 2) repli : images des produits en boutique
    const list: Product[] = Array.isArray(galleryProducts?.data) ? galleryProducts.data : []
    const prodImgs = list
      .map((p) => p.images?.[0])
      .filter((src): src is string => Boolean(src))
      .slice(0, 8)
    if (prodImgs.length >= 2) return prodImgs
    // 3) repli final : images de stock
    return BAND_GALLERY_FALLBACK
  }, [bandServices, galleryProducts])

  // VRAIS avis clients approuvés (modérés par l'admin). On n'invente rien : si
  // aucun avis n'est encore approuvé, la section ne s'affiche tout simplement pas.
  const { data: reviewsData } = useQuery<PublicReview[]>({
    queryKey: ['reviews', 'public', 'home'],
    queryFn: () => reviewsService.publicApproved(6).then((r) => r.data),
  })
  const reviews = (Array.isArray(reviewsData) ? reviewsData : []).slice(0, 3)

  // Derniers articles de blog publiés (aperçu accueil).
  const { data: blogData } = useQuery({
    queryKey: ['blog', 'home'],
    queryFn: () => blogService.getAll({ page: 1, limit: 3 }).then((r) => r.data),
  })
  const posts: BlogPost[] = Array.isArray(blogData?.data) ? blogData.data : []

  // Zones de livraison (aperçu « où livrons-nous »). Le visiteur voit qu'il est
  // couvert AVANT même de créer un compte. On récupère TOUTES les zones actives
  // (limite haute) et le tarif est calculé serveur selon le prix de l'essence.
  const { data: zonesData } = useQuery({
    queryKey: ['delivery-zones', 'home'],
    // staleTime court : reflète rapidement un changement du prix de l'essence.
    staleTime: 60_000,
    queryFn: () => deliveryZonesService.search('', 300).then((r) => r.data).catch(() => []),
  })
  const zones = Array.isArray(zonesData) ? zonesData : []
  // Réparties sur 2 pistes qui défilent en sens opposés (marquee).
  const zonesRow1 = zones.filter((_, i) => i % 2 === 0)
  const zonesRow2 = zones.filter((_, i) => i % 2 === 1)

  // Catégories réelles (familles) pour la section « Par occasion »
  const { data: categories } = useQuery<Category[]>({
    queryKey: ['categories'],
    queryFn: () => api.get<Category[]>('/categories').then((r) => r.data),
  })
  // Array.isArray protège contre une réponse d'API non-tableau (erreur, HTML,
  // objet) : sinon .slice/.map planterait toute la page (site sans backend).
  const allCategories = useMemo(
    () => (Array.isArray(categories) ? categories : []),
    [categories],
  )

  // « Par occasion » : on montre 6 catégories qui changent DOUCEMENT toutes les
  // 15 s, tirées AU HASARD parmi toutes — pour que l'ensemble des catégories
  // finisse par être vu, sans ordre figé. On évite de rejouer exactement la même
  // sélection deux fois de suite. Fondu géré via une clé qui force le remount.
  const [occasions, setOccasions] = useState<Category[]>([])
  const [occKey, setOccKey] = useState(0)
  useEffect(() => {
    if (allCategories.length === 0) { setOccasions([]); return }
    const pick = () => {
      // Mélange (Fisher-Yates) puis prend 6.
      const arr = [...allCategories]
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[arr[i], arr[j]] = [arr[j], arr[i]]
      }
      return arr.slice(0, 6)
    }
    setOccasions(pick())
    setOccKey((k) => k + 1)
    // Si 6 catégories ou moins : rien ne « tourne », tout est déjà visible.
    if (allCategories.length <= 6) return
    const id = setInterval(() => {
      setOccasions((prev) => {
        // Nouvelle sélection différente de l'actuelle (au moins une tuile change).
        let next = pick()
        const same = (a: Category[], b: Category[]) =>
          a.length === b.length && a.every((c, i) => c._id === b[i]?._id)
        let guard = 0
        while (same(next, prev) && guard++ < 5) next = pick()
        return next
      })
      setOccKey((k) => k + 1)
    }, 15000)
    return () => clearInterval(id)
  }, [allCategories])

  // Animations d'entrée + reveal au scroll
  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.hero-anim', { y: 40, opacity: 0, duration: 1, stagger: 0.12, ease: 'power3.out', delay: 0.2 })

      gsap.utils.toArray<HTMLElement>('.reveal-sec').forEach((el) => {
        gsap.from(el, {
          y: 40, opacity: 0, duration: 0.8, ease: 'power3.out',
          scrollTrigger: { trigger: el, start: 'top 85%' },
        })
      })
    })
    return () => ctx.revert()
  }, [featured])

  // Défilement AUTOMATIQUE et en boucle de la timeline « Comment ça marche » sur
  // mobile (scroll horizontal, sans barre visible). Si l'utilisateur touche pour
  // faire défiler lui-même, on met en pause puis on REPREND après quelques
  // secondes d'inactivité (le carrousel ne reste jamais figé).
  const timelineRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = timelineRef.current
    if (!el) return
    const isMobile = () => window.matchMedia('(max-width: 760px)').matches
    if (!isMobile()) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let paused = false
    let resumeTimer: ReturnType<typeof setTimeout> | undefined
    // Toute interaction (toucher / scroll manuel) suspend l'auto-défilement, qui
    // repart tout seul 4 s après la dernière interaction.
    const pause = () => {
      paused = true
      if (resumeTimer) clearTimeout(resumeTimer)
      resumeTimer = setTimeout(() => { paused = false }, 4000)
    }
    el.addEventListener('touchstart', pause, { passive: true })
    el.addEventListener('pointerdown', pause)
    el.addEventListener('wheel', pause, { passive: true })

    const id = setInterval(() => {
      if (paused || !isMobile()) return
      const step = el.querySelector<HTMLElement>('.lun-tl-step')
      if (!step) return
      const cardW = step.offsetWidth + 20 // largeur carte + gap
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 10
      // En fin de piste on revient au début → boucle continue.
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + cardW, behavior: 'smooth' })
    }, 3000)

    return () => {
      clearInterval(id)
      if (resumeTimer) clearTimeout(resumeTimer)
      el.removeEventListener('touchstart', pause)
      el.removeEventListener('pointerdown', pause)
      el.removeEventListener('wheel', pause)
    }
  }, [])

  const feats: Product[] = (Array.isArray(featured) ? featured : []).slice(0, 4)

  // Prestations de décoration à mettre en avant (vitrine services) : on privilégie
  // celles marquées « en vedette », sinon on prend les premières disponibles.
  const allServices: DecorationService[] = Array.isArray(bandServices) ? bandServices : []
  const featuredServices = (allServices.filter((s) => s.isFeatured).length
    ? allServices.filter((s) => s.isFeatured)
    : allServices
  ).slice(0, 3)

  return (
    <div className="lun-home">
      <Seo path="/" />
      {/* ═══ HERO dégradé framboise → rose clair ═══ */}
      <div className="lun-hero">
        <div className="glow" style={{ top: -120, right: -80, width: 520, height: 520, background: 'radial-gradient(circle, rgba(239,168,56,.20), transparent 62%)' }} />
        <div className="glow" style={{ bottom: -160, left: -120, width: 540, height: 540, background: 'radial-gradient(circle, rgba(255,45,142,.20), transparent 62%)' }} />

        <div className="container lun-hero-grid">
          <div className="lun-hero-copy">
            <div className="eyebrow hero-anim" style={{ color: 'var(--gold-bright)' }}>Décoration · Cotonou, Bénin</div>
            <h1 className="display hero-anim lun-hero-title">
              Chaque moment<br />mérite sa<br /><em className="it" style={{ color: 'var(--gold-bright)' }}>mise en scène</em>.
            </h1>
            <p className="hero-anim lead lead-light" style={{ marginTop: 28 }}>
              Mariages, anniversaires, chambres romantiques. Nous imaginons, livrons et installons des décorations qui laissent un souvenir.
            </p>
            <div className="hero-anim lun-hero-cta">
              <button onClick={() => navigate('/catalogue')} className="btn btn-primary btn-lg">Explorer la boutique <Icon name="arrow" size={18} color="#fff" /></button>
              <PlanCTA className="btn btn-lg btn-glass">Demander un devis</PlanCTA>
            </div>
            <div className="hero-anim lun-hero-stats">
              {[['48h', 'devis personnalisé'], ['Pose', 'incluse à Cotonou'], ['4 moyens', 'MoMo · Moov · carte · espèces']].map(([a, b]) => (
                <div key={b}>
                  <div className="display lun-stat-num">{a}</div>
                  <div className="lun-stat-lbl">{b}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ═══ BANDEAU RÉASSURANCE ═══ */}
      <div className="lun-trust-wrap reveal-sec">
        <div className="bg-paper lun-trust">
          <div className="lun-trust-row">
            {[['truck', 'Livraison & pose incluses'], ['cal', 'Devis sous 48h'], ['shield', 'Paiement Mobile Money sécurisé'], ['heart', 'Décoration 100% sur mesure']].map(([ic, t]) => (
              <div key={t} className="lun-trust-item">
                <Icon name={ic} size={22} color="var(--gold)" /> <span>{t}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ═══ CATÉGORIES ═══ */}
      <div className="bg-ivory section reveal-sec">
        <div className="container">
          <div className="sec-head">
            <div>
              <div className="eyebrow">Par occasion</div>
              <h2 className="display sec-title">Trouvez votre ambiance</h2>
            </div>
            <Link to="/catalogue" className="link-inline">Tout voir <Icon name="arrowsm" size={16} color="var(--coral)" /></Link>
          </div>
          <div key={occKey} className="grid grid-3 lun-cat-grid lun-cat-fade">
            {occasions.map((c) => (
              <Link key={c._id} to={`/catalogue?category=${c._id}`} className="tile lun-cat-tile">
                <img src={c.image || catImage(c.slug)} alt={c.name} loading="lazy" />
                <div className="tile-overlay"><span className="tile-label">{c.name}</span></div>
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* ═══ CRÉATIONS PHARES ═══ */}
      {feats.length > 0 && (
        <div className="bg-ivory section-sm reveal-sec" style={{ paddingTop: 0 }}>
          <div className="container">
            <div className="eyebrow" style={{ marginBottom: 28 }}>Nos créations phares</div>
            <div className="grid grid-4" style={{ gap: 22 }}>
              {feats.map((p) => (
                <ProductCard key={p._id} product={p} />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ═══ NOS PRESTATIONS (SERVICES) ═══ */}
      {featuredServices.length > 0 && (
        <div className="bg-ivory section reveal-sec">
          <div className="container">
            <div className="sec-head">
              <div>
                <div className="eyebrow">Décoration sur mesure</div>
                <h2 className="display sec-title">Nos prestations</h2>
              </div>
              <Link to="/services" className="link-inline">Toutes les prestations <Icon name="arrowsm" size={16} color="var(--coral)" /></Link>
            </div>
            <div className="grid grid-3" style={{ gap: 22 }}>
              {featuredServices.map((s) => (
                <Link key={s._id} to={`/service/${s.slug}`} className="card lun-svc-card" style={{ overflow: 'hidden', padding: 0, display: 'flex', flexDirection: 'column' }}>
                  <div style={{ aspectRatio: '16 / 10', background: 'var(--ivory-2)', overflow: 'hidden' }}>
                    {s.images?.[0]
                      ? <img src={s.images[0]} alt={s.name} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <div className="ph gold" style={{ width: '100%', height: '100%' }} />}
                  </div>
                  <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                    <div className="serif" style={{ fontSize: 18, fontWeight: 700, color: 'var(--ink)' }}>{s.name}</div>
                    {s.shortDescription && <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: 0, lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{s.shortDescription}</p>}
                    <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6 }}>
                      {s.basePrice > 0 && <span style={{ fontWeight: 700, color: 'var(--coral)' }}>À partir de {Number(s.basePrice).toLocaleString('fr-FR')} F</span>}
                      <span className="link-inline" style={{ fontSize: 13.5 }}>Découvrir <Icon name="arrowsm" size={15} color="var(--coral)" /></span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ═══ COMMENT ÇA MARCHE ═══ */}
      <div className="bg-ivory-2 section reveal-sec">
        <div className="container">
          <div className="sec-head-center">
            <div className="eyebrow">Simple, du devis au jour J</div>
            <h2 className="display sec-title">Comment ça marche</h2>
          </div>
          <div className="lun-timeline" ref={timelineRef}>
            <div className="lun-timeline-line" aria-hidden="true" />
            {STEPS.map(([ic, t, d], i) => (
              <div key={t} className="lun-tl-step">
                <div className="lun-tl-node">
                  <span className="lun-tl-ico"><Icon name={ic} size={22} color="#fff" /></span>
                  <span className="lun-tl-num">{i + 1}</span>
                </div>
                <div className="serif lun-tl-title">{t}</div>
                <p className="lun-tl-desc">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ═══ BANDE SERVICE SUR MESURE ═══ */}
      <div className="bg-ivory section reveal-sec">
        <div className="container lun-band-inner">
          <ImageCarousel className="lun-band-img" alt="Réalisation LUNARIA" images={bandGallery} />
          <div className="lun-band-copy">
            <div className="eyebrow" style={{ color: 'var(--gold)' }}>Décoration clé-en-main</div>
            <h2 className="display lun-band-title">Un projet sur mesure&nbsp;? <em className="it" style={{ color: 'var(--gold)' }}>Parlons-en.</em></h2>
            <p className="lead" style={{ marginTop: 18 }}>
              Décrivez votre événement — date, lieu, budget, inspirations. Notre équipe revient vers vous avec une offre personnalisée sous 48h.
            </p>
            <PlanCTA className="btn btn-gold btn-lg" style={{ marginTop: 30 }}>
              Lancer ma planification <Icon name="arrow" size={18} color="var(--night)" />
            </PlanCTA>
          </div>
        </div>
      </div>

      {/* ═══ ZONES DE LIVRAISON ═══ */}
      {zones.length > 0 && (
        <div className="bg-ivory-2 section-sm reveal-sec">
          <div className="container">
            <div className="sec-head-center">
              <div className="eyebrow">Livraison & installation</div>
              <h2 className="display sec-title">Où nous vous livrons</h2>
              <p className="lead" style={{ maxWidth: 640, margin: '10px auto 0' }}>
                Livraison et pose partout à Cotonou et alentours, à partir de 1000&nbsp;F selon votre quartier.
              </p>
            </div>
            {/* Deux pistes qui défilent en sens opposés (marquee infini). Le
                contenu est dupliqué (×2) pour une boucle sans couture ; on met en
                pause au survol pour laisser lire. Vitesse modérée. */}
            <div className="lun-zone-marquee" aria-label="Zones de livraison desservies">
              {[{ items: zonesRow1, dir: 'left' as const }, { items: zonesRow2, dir: 'right' as const }].map(
                ({ items, dir }, ri) =>
                  items.length > 0 && (
                    <div key={ri} className="lun-zone-track-wrap">
                      <div className={`lun-zone-track ${dir === 'right' ? 'is-reverse' : ''}`}>
                        {[...items, ...items].map((z, i) => (
                          <span key={`${z._id}-${i}`} className="tag lun-zone-chip" aria-hidden={i >= items.length}>
                            <Icon name="truck" size={14} color="var(--gold)" /> {z.name}
                            <span style={{ color: 'var(--muted)', fontWeight: 500 }}> · {Number(z.fee).toLocaleString('fr-FR')} F</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  ),
              )}
            </div>
            <div style={{ textAlign: 'center', marginTop: 18 }}>
              <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                Votre quartier n'est pas listé&nbsp;? Le tarif exact s'affiche au moment de la commande.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ═══ TÉMOIGNAGES (VRAIS AVIS) ═══ */}
      {reviews.length > 0 && (
        <div className="bg-ivory section reveal-sec">
          <div className="container">
            <div className="sec-head-center">
              <div className="eyebrow">Elles & ils nous ont fait confiance</div>
              <h2 className="display sec-title">Des souvenirs, pas seulement des décors</h2>
            </div>
            <div className="grid grid-3 lun-testi-grid">
              {reviews.map((r) => {
                const who = reviewerName(r)
                return (
                  <div key={r._id} className="card lun-testi">
                    <Stars value={r.rating} size={15} />
                    {r.title && <div className="serif" style={{ fontWeight: 700, marginTop: 10, color: 'var(--ink)' }}>{r.title}</div>}
                    <p className="serif lun-testi-q">« {r.comment} »</p>
                    <div className="lun-testi-who">
                      {r.client?.avatar
                        ? <img src={r.client.avatar} alt={who} className="lun-testi-av" />
                        : <span className="lun-testi-av" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--coral-soft)', color: 'var(--coral-deep)', fontWeight: 700 }}>{who[0]}</span>}
                      <div>
                        <div className="lun-testi-name">{who}</div>
                        <div className="lun-testi-ev">Avis vérifié</div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* ═══ APERÇU BLOG ═══ */}
      {posts.length > 0 && (
        <div className="bg-ivory section reveal-sec">
          <div className="container">
            <div className="sec-head">
              <div>
                <div className="eyebrow">Le journal</div>
                <h2 className="display sec-title">Inspirations & conseils déco</h2>
              </div>
              <Link to="/blog" className="link-inline">Tous les articles <Icon name="arrowsm" size={16} color="var(--coral)" /></Link>
            </div>
            <div className="grid grid-3" style={{ gap: 22 }}>
              {posts.map((p) => (
                <Link key={p._id} to={`/blog/${p.slug}`} className="card lun-blog-card" style={{ overflow: 'hidden', padding: 0, display: 'flex', flexDirection: 'column' }}>
                  <div style={{ aspectRatio: '16 / 10', background: 'var(--ivory-2)', overflow: 'hidden' }}>
                    {p.coverImage
                      ? <img src={p.coverImage} alt={p.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <div className="ph warm" style={{ width: '100%', height: '100%' }} />}
                  </div>
                  <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                    <div className="serif" style={{ fontSize: 17, fontWeight: 700, color: 'var(--ink)', lineHeight: 1.3 }}>{p.title}</div>
                    {p.excerpt && <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: 0, lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.excerpt}</p>}
                    <span className="link-inline" style={{ marginTop: 'auto', fontSize: 13.5 }}>Lire l'article <Icon name="arrowsm" size={15} color="var(--coral)" /></span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ═══ CTA bandeau ═══ */}
      <div className="bg-coral lun-cta reveal-sec">
        <h2 className="display lun-cta-title">Prêt(e) à faire briller votre événement&nbsp;?</h2>
        <div className="lun-cta-actions">
          {isAuthenticated ? (
            <PlanCTA className="btn btn-lg" style={{ background: '#fff', color: 'var(--coral)' }}>Planifier un événement</PlanCTA>
          ) : (
            <button onClick={() => navigate('/inscription')} className="btn btn-lg" style={{ background: '#fff', color: 'var(--coral)' }}>Créer mon compte</button>
          )}
          <button onClick={() => navigate('/catalogue')} className="btn btn-lg btn-glass">Parcourir la boutique</button>
        </div>
      </div>

      {/* Bouton WhatsApp flottant */}
      <WhatsAppFab />
    </div>
  )
}
