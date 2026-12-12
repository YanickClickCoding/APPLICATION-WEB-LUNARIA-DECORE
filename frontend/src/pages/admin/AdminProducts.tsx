import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { productsService, type BulkAction } from '@/services/products.service'
import { useToastStore } from '@/stores/useToastStore'
import api from '@/services/api'
import { isBadImageUrl } from '@/utils/isImageUrl'
import { useDebounce } from '@/hooks/useDebounce'
import Pagination from '@/components/admin/Pagination'
import QuickEditProduct from '@/components/admin/QuickEditProduct'
import BalloonColorsEditor from '@/components/admin/BalloonColorsEditor'
import BalloonSizesEditor, { dozenCost, type BalloonSizeLine } from '@/components/admin/BalloonSizesEditor'
import { Champ, CheckRow, FormAlert, ReadOnly, Section, StatusPanel } from '@/components/admin/FormKit'
import { digitsOnly, grouped } from '@/utils/digits'
import type { Category, Product } from '@/types'

// Statut lisible : un produit disponible est EN VENTE (« EN AVANT » s'il est
// aussi mis en avant sur l'accueil). L'ancien libellé « BROUILLON » désignait
// à tort un produit en vente mais simplement pas mis en avant.
type ProductStatus = 'EN AVANT' | 'EN VENTE' | 'RUPTURE' | 'MASQUÉ'

type SortKey = 'recent' | 'price-asc' | 'price-desc' | 'popular'

/** Nombre maximal de photos par produit (case d'ajout masquée au-delà). */
const MAX_PHOTOS = 10

type PreviewRow = { label: string; value: string; tone?: 'warn' | 'good'; total?: boolean }
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'recent', label: 'Plus récents' },
  { key: 'popular', label: 'Populaires' },
  { key: 'price-asc', label: 'Prix croissant' },
  { key: 'price-desc', label: 'Prix décroissant' },
]

function getStatus(p: Product): ProductStatus {
  if (!p.isAvailable) return 'MASQUÉ'
  if ((p.stock ?? 0) <= 0) return 'RUPTURE'
  return p.isFeatured ? 'EN AVANT' : 'EN VENTE'
}

function statusColor(st: ProductStatus) {
  if (st === 'EN AVANT') return 'var(--gold-deep, #b8862b)'
  if (st === 'EN VENTE') return '#1a7a43'
  if (st === 'RUPTURE') return 'var(--coral)'
  return 'var(--muted)'
}

// Actions groupées proposées sur la sélection (libellé, action serveur, toast).
const BULK_ACTIONS: { action: BulkAction; label: string; done: string; danger?: boolean }[] = [
  { action: 'available', label: 'Mettre en vente', done: 'mis en vente' },
  { action: 'unavailable', label: 'Masquer', done: 'masqué(s) de la boutique' },
  { action: 'feature', label: 'Mettre en avant', done: 'mis en avant' },
  { action: 'unfeature', label: 'Retirer la mise en avant', done: 'retiré(s) de la mise en avant' },
  { action: 'archive', label: 'Supprimer', done: 'supprimé(s)', danger: true },
]

function fmtMoneyF(n: number) {
  // backend stocke price en number, on affiche FCFA
  const s = n.toLocaleString('fr-FR')
  return `${s} F`
}

/**
 * Affichage du prix dans la liste. Un ballon n'a pas de prix unique (prix par
 * taille) → on montre la fourchette « min – max F » (ou un seul prix si toutes
 * les tailles sont au même tarif). Sinon, le prix simple du produit.
 */
function priceLabel(p: Product): string {
  if (p.productType === 'BALLOON') {
    const prices = (p.balloonSizes ?? []).map((s) => Number(s.price) || 0).filter((n) => n > 0)
    if (prices.length === 0) return '—'
    const min = Math.min(...prices), max = Math.max(...prices)
    return min === max ? fmtMoneyF(min) : `À partir de ${fmtMoneyF(min)}`
  }
  return fmtMoneyF(p.price ?? 0)
}

export default function AdminProducts() {
  const [searchParams, setSearchParams] = useSearchParams()
  // Produit à mettre en évidence (arrivée depuis le modal d'alerte de stock).
  const [highlightId, setHighlightId] = useState<string | null>(searchParams.get('highlight'))
  // Refs des lignes, pour scroller vers la ligne surlignée.
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)

  const [categories, setCategories] = useState<Category[]>([])
  // Filtre par id de catégorie ('' = Tous), pour correspondre à ce qu'attend le backend
  const [categoryFilter, setCategoryFilter] = useState<string>('')
  // Filtre par type de produit (client) : '' = tous, 'STANDARD', 'BALLOON'.
  const [typeFilter, setTypeFilter] = useState<'' | 'STANDARD' | 'BALLOON'>('')
  // Arrivée depuis la recherche globale admin (?q=...) : pré-remplit le filtre texte.
  const [search, setSearch] = useState(searchParams.get('q') ?? '')
  const [toDelete, setToDelete] = useState<Product | null>(null)
  // Sélection pour les actions groupées (ids des lignes cochées).
  const [selected, setSelected] = useState<Set<string>>(new Set())
  // Modification rapide (double-clic sur une ligne).
  const [quickEdit, setQuickEdit] = useState<Product | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkConfirm, setBulkConfirm] = useState(false)
  const toast = useToastStore()
  // Recherche « au fur et à mesure » : requête serveur 300 ms après la frappe.
  const debouncedSearch = useDebounce(search, 300)

  // Tri (aligné sur le catalogue public)
  const [sort, setSort] = useState<SortKey>('recent')
  const [sortOpen, setSortOpen] = useState(false)
  const sortRef = useRef<HTMLDivElement>(null)

  // Pagination simple (MVP UI)
  const [page, setPage] = useState(1)
  const limit = 12

  // Modal CRUD (création / édition)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  // Étape « choix du type » à la création : true tant qu'aucun type n'a été
  // choisi (affiche les cartes Standard / Ballon). Passe à false une fois le
  // type sélectionné (ou d'emblée à l'édition, où le type est déjà connu).
  const [choosingType, setChoosingType] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  // Aperçus locaux des fichiers en cours de téléversement (avant retour des URLs Cloudinary)
  const [pendingPreviews, setPendingPreviews] = useState<{ id: string; url: string; status: 'uploading' | 'error' }[]>([])

  const [form, setForm] = useState<{
    name: string
    description: string
    price: string
    comparePrice: string
    costPrice: string
    stock: string
    category: string
    categories: string[]
    isAvailable: boolean
    isFeatured: boolean
    tags: string
    images: string
    productType: 'STANDARD' | 'BALLOON'
    balloonColors: string[]
    balloonSizes: BalloonSizeLine[]
  }>({
    name: '',
    description: '',
    price: '45000',
    comparePrice: '',
    costPrice: '',
    stock: '10',
    category: '',
    categories: [],
    isAvailable: true,
    isFeatured: true,
    tags: '',
    images: '',
    productType: 'STANDARD',
    balloonColors: [],
    balloonSizes: [],
  })

  const resetForm = () => {
    setPendingPreviews((prev) => { prev.forEach((p) => URL.revokeObjectURL(p.url)); return [] })
    setUploadError(null)
    setForm({
      name: '',
      description: '',
      price: '45000',
      comparePrice: '',
      costPrice: '',
      stock: '10',
      category: '',
      categories: [],
      isAvailable: true,
      isFeatured: true,
      tags: '',
      images: '',
      productType: 'STANDARD',
      balloonColors: [],
      balloonSizes: [],
    })
  }

  // Coche/décoche une famille additionnelle
  const toggleCategory = (id: string) =>
    setForm((f) => ({
      ...f,
      categories: f.categories.includes(id)
        ? f.categories.filter((x) => x !== id)
        : [...f.categories, id],
    }))

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const categoryParam = categoryFilter || undefined
      // Route ADMIN : inclut `costPrice` et les produits en rupture/archivés.
      const res = await productsService.getAllAdmin({ category: categoryParam, search: debouncedSearch || undefined, page, limit, sort })
      // productsService renvoie { data, total, page, limit, totalPages }
      // Axios: res.data est déjà le payload
      const payload = res.data as any
      setProducts(payload?.data ?? [])
      // Nouvelle page / filtre / recherche : la sélection ne vaut plus.
      setSelected(new Set())
      setTotal(payload?.total ?? (payload?.data?.length ?? 0))
      setTotalPages(Math.max(1, payload?.totalPages ?? 1))
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? 'Erreur chargement produits')
    } finally {
      setLoading(false)
    }
  }


  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, categoryFilter, sort, debouncedSearch])

  // Un changement de recherche/filtre/tri renvoie à la page 1.
  useEffect(() => { setPage(1) }, [debouncedSearch, categoryFilter, sort])

  // Ferme le menu de tri au clic extérieur ou à Échap
  useEffect(() => {
    if (!sortOpen) return
    const onClick = (e: MouseEvent) => { if (sortRef.current && !sortRef.current.contains(e.target as Node)) setSortOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSortOpen(false) }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey) }
  }, [sortOpen])

  const changeCategory = (id: string) => { setCategoryFilter(id); setPage(1) }
  const changeSort = (key: SortKey) => { setSort(key); setPage(1); setSortOpen(false) }

  // Charge la liste des catégories (pour le menu déroulant du formulaire)
  useEffect(() => {
    api.get<Category[]>('/categories')
      .then((r) => setCategories(r.data ?? []))
      .catch(() => setCategories([]))
  }, [])

  // Synchronise le surlignage avec le param d'URL À CHAQUE changement (pas
  // seulement au montage) : on peut déjà être sur /admin/produits quand le modal
  // d'alerte relance un ?highlight=<id> — l'état initial ne suffirait pas.
  const highlightParam = searchParams.get('highlight')
  useEffect(() => {
    if (highlightParam) setHighlightId(highlightParam)
  }, [highlightParam])

  // Arrivée depuis « Gérer par couleur » (page Stock) : ?edit=<id> ouvre
  // directement le produit en édition. On le récupère (liste chargée ou API),
  // puis on nettoie l'URL.
  const editParam = searchParams.get('edit')
  useEffect(() => {
    if (!editParam) return
    const inList = products.find((p) => p._id === editParam)
    const open = (p: Product) => {
      openEdit(p)
      setSearchParams((prev) => { prev.delete('edit'); return prev }, { replace: true })
    }
    if (inList) open(inList)
    else productsService.getByIdAdmin(editParam).then((r) => open(r.data)).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editParam, products])

  // Arrivée depuis le modal d'alerte de stock (?highlight=<id>) : on scrolle vers
  // la ligne du produit et on la met en évidence quelques secondes, puis on
  // nettoie l'URL (pas de re-surlignage au refresh).
  // On attend que le produit soit présent dans la liste chargée (la ligne existe
  // alors dans le DOM), et on scrolle au tick suivant (après peinture).
  useEffect(() => {
    if (!highlightId || loading) return
    const inList = products.some((p) => p._id === highlightId)
    if (!inList) return // produit sur une autre page/filtre : on n'insiste pas
    // rAF : la ligne (et son ref) est montée après la peinture du rendu courant.
    const raf = requestAnimationFrame(() => {
      rowRefs.current[highlightId]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
    setSearchParams((prev) => { prev.delete('highlight'); return prev }, { replace: true })
    const t = setTimeout(() => setHighlightId(null), 4000)
    return () => { cancelAnimationFrame(raf); clearTimeout(t) }
  }, [highlightId, loading, products, setSearchParams])

  const openCreate = () => {
    setEditing(null)
    resetForm()
    setChoosingType(true) // on montre d'abord le choix du type
    setModalOpen(true)
  }

  // Choix d'un type sur l'écran de sélection → passe au formulaire adapté.
  const pickType = (type: 'STANDARD' | 'BALLOON') => {
    setForm((f) => ({
      ...f,
      productType: type,
      // Un ballon n'a ni prix ni stock global (tout est par taille/couleur).
      ...(type === 'BALLOON' ? { price: '', stock: '' } : {}),
    }))
    setChoosingType(false)
  }

  const openEdit = (p: Product) => {
    setPendingPreviews((prev) => { prev.forEach((pv) => URL.revokeObjectURL(pv.url)); return [] })
    setUploadError(null)
    setEditing(p)
    setChoosingType(false) // à l'édition, le type est déjà connu → formulaire direct
    const initial: typeof form = {
      name: p.name,
      description: p.description ?? '',
      price: String(p.price ?? 0),
      comparePrice: p.comparePrice ? String(p.comparePrice) : '',
      costPrice: p.costPrice ? String(p.costPrice) : '',
      stock: String(p.stock ?? 0),
      category: (p.category as Category | undefined)?._id ?? (p.category as any)?.id ?? '',
      categories: (p.categories ?? []).map((c) => (typeof c === 'object' ? c._id : c)).filter(Boolean) as string[],
      isAvailable: p.isAvailable,
      isFeatured: p.isFeatured,
      tags: p.tags?.join(', ') ?? '',
      images: (p.images ?? []).join('\n'),
      productType: (p.productType as 'STANDARD' | 'BALLOON') ?? 'STANDARD',
      balloonColors: p.balloonColors ?? [],
      balloonSizes: (p.balloonSizes ?? []).map((s) => ({ name: s.name, price: s.price, stock: s.stock, description: s.description ?? '', stockByColor: { ...(s.stockByColor ?? {}) }, packPrice: s.packPrice ?? 0, packSize: s.packSize ?? 0, packs: (s.packs ?? []).map((p) => ({ price: p.price, count: p.count, colors: { ...p.colors } })) })),
    }
    setForm(initial)
    // Empreinte de l'état d'origine : « Enregistrer » reste grisé tant que le
    // formulaire n'en diffère pas réellement (cf. isDirty).
    initialSnapshot.current = formSnapshot(initial)
    setModalOpen(true)
  }

  // Empreinte normalisée du formulaire : on ignore ce qui ne change rien à
  // l'enregistrement (espaces autour des textes, ordre des familles, photos en
  // double, « 45000 » vs « 45000.0 »…) pour ne pas activer le bouton à tort.
  const initialSnapshot = useRef<string>('')
  const formSnapshot = (f: typeof form) => {
    const num = (v: string) => (v.trim() === '' ? '' : String(Number(v)))
    return JSON.stringify({
      name: f.name.trim(),
      description: f.description.trim(),
      price: num(f.price),
      comparePrice: num(f.comparePrice),
      costPrice: num(f.costPrice),
      stock: num(f.stock),
      category: f.category,
      categories: [...new Set(f.categories)].sort(),
      isAvailable: f.isAvailable,
      isFeatured: f.isFeatured,
      tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean),
      images: [...new Set(f.images.split(/[\n,]/).map((x) => x.trim()).filter(Boolean))],
      productType: f.productType,
      balloonColors: f.balloonColors.map((c) => c.trim()).filter(Boolean),
      balloonSizes: f.balloonSizes,
    })
  }
  // À la création tout est « nouveau » ; à l'édition, il faut un vrai changement.
  const isDirty = !editing || formSnapshot(form) !== initialSnapshot.current

  const onSave = async () => {
    // Dédup finale : jamais deux fois la même image (couvre aussi le collage
    // d'URLs qui, lui, écrit directement dans form.images).
    const images = Array.from(
      new Set(
        form.images.split(/[\n,]/).map((x) => x.trim()).filter(Boolean),
      ),
    )
    // Tailles ballon (nom + prix + description + stock par couleur), avec total
    // par taille recalculé depuis stockByColor.
    const balloonSizes =
      form.productType === 'BALLOON'
        ? (() => {
            const validColors = new Set(form.balloonColors.filter((c) => c.trim()))
            return form.balloonSizes
              .filter((s) => s.name.trim())
              .map((s) => {
                // Ne garder que les couleurs encore proposées, en ballons ≥ 0.
                const sbc: Record<string, number> = {}
                for (const [color, n] of Object.entries(s.stockByColor ?? {})) {
                  if (!validColors.has(color)) continue
                  sbc[color] = Math.max(0, Math.trunc(Number(n) || 0))
                }
                const total = Object.values(sbc).reduce((a, b) => a + b, 0)
                return {
                  name: s.name.trim(),
                  price: Math.max(0, Math.trunc(Number(s.price) || 0)),
                  stock: total,
                  description: (s.description ?? '').trim(),
                  stockByColor: sbc,
                  // Achat par paquet → coût d'une douzaine (bénéfice par taille).
                  packPrice: Math.max(0, Math.trunc(Number(s.packPrice) || 0)),
                  packSize: Math.max(0, Math.trunc(Number(s.packSize) || 0)),
                  // Paquets achetés (le serveur recalcule les totaux).
                  packs: (s.packs ?? []).map((p) => ({ price: p.price, count: p.count, colors: { ...p.colors } })),
                }
              })
          })()
        : []
    // Stock global : pour un ballon = somme des stocks de toutes les tailles
    // (sinon l'ancien total figé s'affiche à tort). Sinon, le stock saisi.
    const globalStock =
      form.productType === 'BALLOON'
        ? balloonSizes.reduce((a, s) => a + s.stock, 0)
        : Number(form.stock)

    const payload = {
      name: form.name,
      description: form.description,
      price: Number(form.price),
      // Prix barré (promo) : null si vide → retire la promo
      comparePrice: form.comparePrice.trim() ? Number(form.comparePrice) : null,
      // Prix d'achat : 0 si vide (= coût inconnu, la vente sera comptée sans
      // marge plutôt qu'avec un bénéfice égal au prix de vente).
      costPrice: form.costPrice.trim() ? Number(form.costPrice) : 0,
      stock: globalStock,
      isAvailable: form.isAvailable,
      isFeatured: form.isFeatured,
      tags: form.tags
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      category: form.category,
      // Familles : la principale + les familles cochées (dédupliquées)
      categories: Array.from(new Set([form.category, ...form.categories].filter(Boolean))),
      images,
      productType: form.productType,
      // Couleurs (noms) et tailles (nom + prix + stock). Vidés si non-ballon.
      balloonColors: form.productType === 'BALLOON' ? form.balloonColors.filter((c) => c.trim()) : [],
      balloonSizes,
    }

    setLoading(true)
    setError(null)
    try {
      const isCreate = !editing
      if (editing) {
        await productsService.updateJson(editing._id, payload)
      } else {
        await productsService.createJson(payload)
      }
      setModalOpen(false)
      resetForm()
      setEditing(null)
      if (isCreate) {
        // Revient en tête de liste pour que le nouveau produit soit visible.
        // Si page/filtre/tri changent, le useEffect recharge ; sinon on recharge ici.
        const needsReset = page !== 1 || categoryFilter !== '' || sort !== 'recent'
        setPage(1)
        setCategoryFilter('')
        setSort('recent')
        if (!needsReset) await load()
      } else {
        await load()
      }
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? 'Erreur sauvegarde produit')
    } finally {
      setLoading(false)
    }
  }

  // — Gestion des photos (liste dérivée de form.images, séparé par retours ligne) —
  const imageList = form.images.split(/[\n,]/).map((s) => s.trim()).filter(Boolean)
  // Déduplique : une même image ne peut pas figurer deux fois dans la galerie
  // (on garde la 1re occurrence et l'ordre). Signale si des doublons sont retirés.
  const setImageList = (urls: string[]) => {
    const seen = new Set<string>()
    const unique = urls.map((u) => u.trim()).filter((u) => {
      if (!u || seen.has(u)) return false
      seen.add(u)
      return true
    })
    if (unique.length < urls.filter((u) => u.trim()).length) {
      setUploadError('Image déjà présente : les doublons ont été ignorés.')
    }
    setForm((f) => ({ ...f, images: unique.join('\n') }))
  }

  // Liens collés qui ne sont PAS des images directes (ex. page facebook.com/photo.php).
  const badImageUrls = imageList.filter((u) => isBadImageUrl(u))

  const uploading = pendingPreviews.some((p) => p.status === 'uploading')
  // Survol de la case d'ajout pendant un glisser-déposer.
  const [dragging, setDragging] = useState(false)

  // — Aperçu « ce que verra le client » (+ marge, pour l'admin seul) —
  const isBalloon = form.productType === 'BALLOON'
  const balloonStock = form.balloonSizes.reduce(
    (a, s) => a + Object.values(s.stockByColor ?? {}).reduce((x, n) => x + (Number(n) || 0), 0), 0)
  const outOfStock = isBalloon ? balloonStock <= 0 : !(Number(form.stock) > 0)
  const preview = (() => {
    const rows: PreviewRow[] = []
    if (isBalloon) {
      const sizes = form.balloonSizes.filter((s) => s.name.trim())
      const prices = sizes.map((s) => Number(s.price) || 0).filter((n) => n > 0)
      if (prices.length) {
        const min = Math.min(...prices), max = Math.max(...prices)
        rows.push({ label: 'Prix', value: min === max ? `${fmtMoneyF(min)} / douzaine` : `À partir de ${fmtMoneyF(min)} / douzaine` })
      }
      if (sizes.length) rows.push({ label: 'Tailles', value: String(sizes.length) })
      const colors = form.balloonColors.filter((c) => c.trim()).length
      if (colors) rows.push({ label: 'Couleurs', value: String(colors) })
      if (sizes.length) {
        const dz = Math.floor(balloonStock / 12)
        rows.push({ label: 'Disponibilité', value: balloonStock > 0 ? `En stock · ${dz} douzaine${dz > 1 ? 's' : ''}` : 'Rupture de stock', tone: balloonStock > 0 ? undefined : 'warn' })
      }
      // Marge par douzaine, taille par taille (achat par paquet).
      for (const s of sizes) {
        const cost = dozenCost(s)
        const sell = Number(s.price) || 0
        if (cost == null || sell <= 0) continue
        const marge = sell - cost
        rows.push(marge < 0
          ? { label: `Marge ${s.name.trim()} (vous seul)`, value: `vente à perte de ${fmtMoneyF(-marge)} par douzaine`, tone: 'warn', total: true }
          : { label: `Marge ${s.name.trim()} (vous seul)`, value: `${fmtMoneyF(marge)} par douzaine · ${Math.round((marge / sell) * 100)} %`, tone: 'good', total: true })
      }
      return { rows }
    }
    const sell = Number(form.price) || 0
    const compare = Number(form.comparePrice) || 0
    const cost = Number(form.costPrice) || 0
    const stock = Number(form.stock) || 0
    if (sell > 0) {
      const promo = compare > sell
      rows.push({ label: 'Prix affiché', value: promo ? `${fmtMoneyF(compare)} → ${fmtMoneyF(sell)} (−${Math.round((1 - sell / compare) * 100)} %)` : fmtMoneyF(sell) })
      if (compare > 0 && !promo) rows.push({ label: 'Promo', value: 'ignorée : le prix avant promo doit dépasser le prix de vente', tone: 'warn' })
    }
    if (form.stock.trim()) rows.push({ label: 'Disponibilité', value: stock > 0 ? `En stock · ${stock.toLocaleString('fr-FR')}` : 'Rupture de stock', tone: stock > 0 ? undefined : 'warn' })
    if (cost > 0 && sell > 0) {
      const marge = sell - cost
      rows.push(marge < 0
        ? { label: 'Votre marge (vous seul)', value: `vente à perte de ${fmtMoneyF(-marge)} par article`, tone: 'warn', total: true }
        : { label: 'Votre marge (vous seul)', value: `${fmtMoneyF(marge)} par article · ${Math.round((marge / sell) * 100)} %`, tone: 'good', total: true })
    }
    return { rows }
  })()

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setUploadError(null)
    const arr = Array.from(files)
    // 1) Aperçu local immédiat (avant même l'envoi)
    const previews = arr.map((f) => ({ id: `${Date.now()}-${f.name}-${Math.random().toString(36).slice(2)}`, url: URL.createObjectURL(f), status: 'uploading' as const }))
    setPendingPreviews((prev) => [...prev, ...previews])
    // 2) Upload en tâche de fond → on remplace l'aperçu local par l'URL distante
    try {
      const { data } = await productsService.uploadImages(arr)
      setImageList([...imageList, ...(data.urls ?? [])])
      setPendingPreviews((prev) => prev.filter((p) => !previews.some((pv) => pv.id === p.id)))
      previews.forEach((pv) => URL.revokeObjectURL(pv.url))
    } catch (e: any) {
      setUploadError(e?.response?.data?.message ?? e?.message ?? 'Échec du téléversement. Vérifiez la configuration Cloudinary du serveur.')
      const failed = new Set(previews.map((p) => p.id))
      setPendingPreviews((prev) => prev.map((p) => (failed.has(p.id) ? { ...p, status: 'error' as const } : p)))
    }
  }

  const removePending = (id: string) => {
    setPendingPreviews((prev) => {
      const hit = prev.find((p) => p.id === id)
      if (hit) URL.revokeObjectURL(hit.url)
      return prev.filter((p) => p.id !== id)
    })
  }

  const removeImage = (idx: number) => setImageList(imageList.filter((_, i) => i !== idx))
  const makePrimary = (idx: number) => {
    if (idx === 0) return
    const next = [...imageList]
    const [pic] = next.splice(idx, 1)
    setImageList([pic, ...next])
  }

  const onDelete = async (p: Product) => {
    setLoading(true)
    setError(null)
    try {
      await productsService.delete(p._id)
      await load()
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? 'Erreur suppression produit')
    } finally {
      setLoading(false)
    }
  }

  const toggleOne = (id: string) =>
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const runBulk = async (action: BulkAction) => {
    const ids = [...selected]
    if (!ids.length) return
    setBulkBusy(true)
    try {
      const { data } = await productsService.bulk(ids, action)
      const label = BULK_ACTIONS.find((a) => a.action === action)?.done ?? 'modifié(s)'
      toast.success(`${data.matched} produit${data.matched > 1 ? 's' : ''} ${label}`)
      await load() // recharge la liste (et vide la sélection)
    } catch (e: any) {
      toast.error('Action impossible', e?.response?.data?.message ?? e?.message)
    } finally {
      setBulkBusy(false)
    }
  }

  // Liste affichée = page chargée filtrée par type (client).
  const visibleProducts = typeFilter
    ? products.filter((p) => (p.productType ?? 'STANDARD') === typeFilter)
    : products

  return (
    <div className="lun-admin-page">
      <div style={{ position: 'relative', maxWidth: 360, marginBottom: 18 }}>
        <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', display: 'flex' }}><Icon name="search" size={16} color="var(--muted-2)" /></span>
        <input className="field" style={{ paddingLeft: 40 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un produit…" />
      </div>

      {/* Onglets catégories — en tête de page, juste sous la barre de recherche */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        <button type="button" aria-pressed={categoryFilter === ''}
          className={`chip ${categoryFilter === '' ? 'chip-active' : ''}`}
          style={{ fontSize: 12.5, padding: '7px 14px', cursor: 'pointer', font: 'inherit', background: categoryFilter === '' ? 'var(--night)' : undefined, color: categoryFilter === '' ? '#fff' : undefined, border: '1px solid var(--line)', borderRadius: 'var(--r-pill)' }}
          onClick={() => changeCategory('')}>
          Tous
        </button>
        {categories.map((c) => (
          <button key={c._id} type="button" aria-pressed={categoryFilter === c._id}
            className={`chip ${categoryFilter === c._id ? 'chip-active' : ''}`}
            style={{ fontSize: 12.5, padding: '7px 14px', cursor: 'pointer', font: 'inherit', background: categoryFilter === c._id ? 'var(--night)' : undefined, color: categoryFilter === c._id ? '#fff' : undefined, border: '1px solid var(--line)', borderRadius: 'var(--r-pill)' }}
            onClick={() => changeCategory(c._id)}>
            {c.name}
          </button>
        ))}
      </div>

      {/* Filtre par type de produit. */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        {([['', 'Tous les types'], ['STANDARD', 'Standard'], ['BALLOON', 'Détaillé']] as const).map(([v, label]) => (
          <button key={v} type="button" aria-pressed={typeFilter === v}
            className={`chip ${typeFilter === v ? 'chip-active' : ''}`}
            style={{ fontSize: 12.5, padding: '7px 14px', cursor: 'pointer', font: 'inherit', background: typeFilter === v ? 'var(--coral)' : undefined, color: typeFilter === v ? '#fff' : undefined, border: '1px solid var(--line)', borderRadius: 'var(--r-pill)' }}
            onClick={() => setTypeFilter(v)}>
            {label}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22, gap: 14, flexWrap: 'wrap' }}>
        <div>
          <h1 className="display" style={{ fontSize: 36, margin: 0 }}>
            Produits
          </h1>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>
            {total}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              // switch admin → client (prototype lunaria-prototype.html)
              window.location.href = '/catalogue'
            }}
            style={{ whiteSpace: 'nowrap' }}
          >
            Voir côté client
          </button>

          <button className="btn btn-primary" onClick={openCreate} style={{ whiteSpace: 'nowrap' }}>
            <Icon name="plus" size={17} color="#fff" /> Ajouter un produit
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, marginBottom: 18, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
        {/* Tri */}
        <div ref={sortRef} style={{ position: 'relative' }}>
          <button type="button" onClick={() => setSortOpen((v) => !v)}
            aria-haspopup="listbox" aria-expanded={sortOpen}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 'var(--r-pill)', border: '1px solid var(--line)', background: 'var(--paper)', cursor: 'pointer', font: 'inherit', fontSize: 13, color: 'var(--ink)' }}>
            <Icon name="filter" size={15} /> Trier : {SORT_OPTIONS.find((o) => o.key === sort)?.label} <Icon name="chevd" size={13} />
          </button>
          {sortOpen && (
            <ul role="listbox" aria-label="Trier les produits"
              style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, zIndex: 30, minWidth: 200, listStyle: 'none', margin: 0, padding: 6, background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', boxShadow: 'var(--sh-lg)' }}>
              {SORT_OPTIONS.map((o) => (
                <li key={o.key} role="option" aria-selected={sort === o.key}>
                  <button type="button" onClick={() => changeSort(o.key)}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', padding: '10px 12px', borderRadius: 'var(--r-sm)', border: 'none', cursor: 'pointer', textAlign: 'left', fontSize: 14, background: sort === o.key ? 'var(--coral-soft)' : 'transparent', color: sort === o.key ? 'var(--coral-deep)' : 'var(--ink)', fontWeight: sort === o.key ? 700 : 500 }}>
                    {o.label}
                    {sort === o.key && <Icon name="check" size={15} color="var(--coral-deep)" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {error && (
        <div
          style={{
            background: 'rgba(255,45,142,.08)',
            color: 'var(--coral-deep)',
            border: '1px solid rgba(255,45,142,.25)',
            padding: '10px 14px',
            borderRadius: 'var(--r-md)',
            marginBottom: 16,
          }}
        >
          {error}
        </div>
      )}

      {/* Barre d'actions groupées : visible dès qu'une ligne est cochée */}
      {selected.size > 0 && (
        <div role="toolbar" aria-label="Actions sur la sélection"
          style={{ position: 'sticky', top: 8, zIndex: 20, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: '12px 16px', marginBottom: 12, background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', boxShadow: 'var(--sh-md, 0 6px 20px rgba(43,20,36,.08))' }}>
          <strong style={{ fontSize: 14, marginRight: 6 }}>
            {selected.size} produit{selected.size > 1 ? 's' : ''} sélectionné{selected.size > 1 ? 's' : ''}
          </strong>
          {BULK_ACTIONS.map((a) => (
            <button key={a.action} type="button" disabled={bulkBusy}
              onClick={() => (a.danger ? setBulkConfirm(true) : runBulk(a.action))}
              className="btn btn-ghost btn-sm"
              style={a.danger ? { color: 'var(--coral-deep)', borderColor: 'rgba(255,45,142,.35)' } : undefined}>
              {a.danger && <Icon name="trash" size={14} />} {a.label}
            </button>
          ))}
          <button type="button" onClick={() => setSelected(new Set())} disabled={bulkBusy}
            style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', fontSize: 13, fontWeight: 600 }}>
            Annuler la sélection
          </button>
        </div>
      )}

      <div className="lun-table" style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '36px 2fr 1.2fr 1fr 90px 120px 140px',
            padding: '14px 24px',
            fontSize: 11.5,
            fontWeight: 700,
            color: 'var(--muted)',
            textTransform: 'uppercase',
            letterSpacing: '.06em',
            borderBottom: '1px solid var(--line-2)',
          }}
        >
          <input type="checkbox" aria-label="Tout sélectionner sur cette page"
            checked={visibleProducts.length > 0 && visibleProducts.every((p) => selected.has(p._id))}
            ref={(el) => { if (el) el.indeterminate = selected.size > 0 && !visibleProducts.every((p) => selected.has(p._id)) }}
            onChange={(e) => setSelected(e.target.checked ? new Set(visibleProducts.map((p) => p._id)) : new Set())}
            style={{ width: 17, height: 17, accentColor: 'var(--coral)', cursor: 'pointer' }} />
          <span>Produit</span>
          <span>Catégorie</span>
          <span>Prix</span>
          <span>Stock</span>
          <span>Statut</span>
          <span style={{ justifySelf: 'end' }}>Actions</span>
        </div>

        {loading && products.length === 0 && (
          <div style={{ padding: 24, color: 'var(--muted)' }}>Chargement…</div>
        )}

        {!loading && visibleProducts.length === 0 && (
          <div style={{ padding: 24, color: 'var(--muted)' }}>Aucun produit{typeFilter ? ' de ce type sur cette page' : ''}</div>
        )}

        {visibleProducts.map((p, i) => {
          const st = getStatus(p)
          const isHighlighted = p._id === highlightId
          return (
            <div
              key={p._id}
              ref={(el) => { rowRefs.current[p._id] = el }}
              title="Double-clic : modification rapide (nom, prix, stock)"
              // Double-clic sur la ligne (hors cases, boutons, liens) → popup rapide.
              onMouseDown={(e) => { if (e.detail > 1) e.preventDefault() }}
              onDoubleClick={(e) => {
                if ((e.target as HTMLElement).closest('button, input, a, select, label')) return
                setQuickEdit(p)
              }}
              style={{
                cursor: 'default',
                display: 'grid',
                gridTemplateColumns: '36px 2fr 1.2fr 1fr 90px 120px 140px',
                alignItems: 'center',
                padding: '14px 24px',
                borderBottom: i < visibleProducts.length - 1 ? '1px solid var(--line-2)' : 'none',
                fontSize: 14,
                // Mise en évidence à l'arrivée depuis le modal d'alerte de stock.
                background: isHighlighted || selected.has(p._id) ? 'var(--coral-soft)' : 'transparent',
                boxShadow: isHighlighted ? 'inset 3px 0 0 var(--coral)' : 'none',
                transition: 'background .4s ease',
              }}
            >
              <input type="checkbox" checked={selected.has(p._id)} onChange={() => toggleOne(p._id)}
                aria-label={`Sélectionner ${p.name}`}
                style={{ width: 17, height: 17, accentColor: 'var(--coral)', cursor: 'pointer' }} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                {p.images?.[0] ? (
                  <img src={p.images[0]} alt={p.name}
                    style={{ width: 46, height: 46, borderRadius: 'var(--r-sm)', objectFit: 'cover', flexShrink: 0, background: 'var(--ivory-2)' }}
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden' }} />
                ) : (
                  <div className={`ph ${p.isFeatured ? 'gold' : 'warm'}`} style={{ width: 46, height: 46, borderRadius: 'var(--r-sm)', flexShrink: 0 }} />
                )}
                <span className="serif" style={{ fontSize: 18, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {p.name}
                </span>
              </div>

              <span style={{ color: 'var(--muted)' }}>{p.category?.name ?? '—'}</span>
              <span style={{ fontWeight: 700 }}>{priceLabel(p)}</span>
              <span style={{ color: (p.stock ?? 0) <= 0 ? 'var(--coral)' : 'var(--ink)', fontWeight: 600 }}>{p.stock ?? 0}</span>
              <span className="tag" style={{ background: 'var(--ivory-2)', color: statusColor(st), fontWeight: 700, justifySelf: 'start' }}>
                ● {st}
              </span>

              <div style={{ display: 'flex', gap: 20, color: 'var(--muted)', justifySelf: 'end' }}>
                <button type="button" onClick={() => openEdit(p)} aria-label={`Modifier le produit ${p.name}`} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
                  <Icon name="edit" size={17} />
                </button>
                <button type="button" onClick={() => setToDelete(p)} aria-label={`Supprimer le produit ${p.name}`} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--coral-deep)' }}>
                  <Icon name="trash" size={17} />
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Pagination — toujours affichée */}
      <div className="lun-pager-spacer" />
      <Pagination page={page} totalPages={totalPages} onChange={setPage} total={total} pageSize={limit} />

      {/* Fenêtre produit — structure « formulaire produit » : sections titrées,
          libellés en capitales avec aide à droite, aperçu de ce que verra le
          client, photos en vignettes, options et état de publication. */}
      {modalOpen && (
        <div className="pf-backdrop" role="dialog" aria-modal="true" aria-labelledby="pf-modal-title">
          <div className="pf-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pf-modal-header">
              <h2 id="pf-modal-title">
                {editing ? `Modifier · ${editing.name}` : choosingType ? 'Ajouter un produit' : 'Nouveau produit'}
              </h2>
              <button onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm">Fermer</button>
            </div>

            {/* Étape 1 (création) : choix du type de produit */}
            {choosingType ? (
              <div className="pf-modal-body">
                <p className="pf-hint" style={{ fontSize: 14, marginBottom: 18 }}>Quel type de produit souhaitez-vous créer&nbsp;?</p>
                <div className="pf-types">
                  {([
                    ['STANDARD', 'box', 'Produit standard', 'Article classique vendu à l’unité (prix + stock simples).'],
                    ['BALLOON', 'spark', 'Détaillé', 'Vendu par douzaine · prix par taille · stock par couleur.'],
                  ] as const).map(([type, icon, title, desc]) => (
                    <button key={type} type="button" className="pf-type" onClick={() => pickType(type)}>
                      <span className="pf-type-icon"><Icon name={icon} size={24} color="var(--coral-deep)" /></span>
                      <strong>{title}</strong>
                      <small>{desc}</small>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
            <>
            <div className="pf-modal-body">
              <FormAlert message={error} />

              {/* ---------- Informations ---------- */}
              <Section title="Informations">
                <div className="pf-grid">
                  <Champ id="pf-name" label="Nom du produit" wide>
                    <input id="pf-name" className="field" maxLength={120} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Arche fleurie blanche" />
                  </Champ>
                  <Champ id="pf-type" label="Type" aide="choisi à la création">
                    <ReadOnly id="pf-type" value={isBalloon ? 'Détaillé' : 'Standard'} note={isBalloon ? 'par douzaine' : 'à l’unité'} />
                  </Champ>
                  <Champ id="pf-cat" label="Catégorie principale" aide={categories.length ? `${categories.length} familles` : undefined}>
                    <select id="pf-cat" className="field" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                      <option value="">Choisir une famille</option>
                      {categories.map((c) => (
                        <option key={c._id} value={c._id}>{c.name}</option>
                      ))}
                    </select>
                  </Champ>
                  <Champ label="Autres familles" aide="le produit apparaîtra dans chacune" wide>
                    <div className="pf-chips">
                      {categories.filter((c) => c._id !== form.category).map((c) => {
                        const on = form.categories.includes(c._id)
                        return (
                          <button key={c._id} type="button" className={on ? 'pf-chip is-on' : 'pf-chip'} onClick={() => toggleCategory(c._id)} aria-pressed={on}>
                            {on ? <Icon name="check" size={13} /> : null}
                            {c.name}
                          </button>
                        )
                      })}
                    </div>
                  </Champ>
                  <Champ id="pf-desc" label="Description" aide="dimensions, contenu…" wide>
                    <textarea id="pf-desc" className="field" rows={4} style={{ resize: 'vertical' }} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Décrivez le produit, ses dimensions, ce qui est inclus…" />
                  </Champ>
                  <Champ id="pf-tags" label="Tags" aide="séparés par des virgules" wide>
                    <input id="pf-tags" className="field" value={form.tags} onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))} placeholder="romantique, nuit" />
                  </Champ>
                </div>
              </Section>

              {/* ---------- Prix et stock ---------- */}
              <Section title={isBalloon ? 'Tailles, couleurs et prix' : 'Prix et stock'} note="en FCFA">
                <div className="pf-grid">
                  {!isBalloon && (
                    <>
                      <Champ id="pf-price" label="Prix de vente" aide="FCFA">
                        <input id="pf-price" className="field" inputMode="numeric" value={grouped(form.price)} onChange={(e) => setForm((f) => ({ ...f, price: digitsOnly(e.target.value) }))} placeholder="45 000" />
                      </Champ>
                      <Champ id="pf-stock" label="Stock disponible" aide="unités">
                        <input id="pf-stock" className="field" inputMode="numeric" value={grouped(form.stock)} onChange={(e) => setForm((f) => ({ ...f, stock: digitsOnly(e.target.value) }))} placeholder="10" />
                      </Champ>
                      <Champ id="pf-compare" label="Prix avant promo" aide="facultatif · prix barré">
                        <input id="pf-compare" className="field" inputMode="numeric" value={grouped(form.comparePrice)} onChange={(e) => setForm((f) => ({ ...f, comparePrice: digitsOnly(e.target.value) }))} placeholder="Vide si pas de promo" />
                      </Champ>
                    </>
                  )}
                  {/* Prix d'achat : un produit détaillé a aussi un coût. Jamais
                      visible côté client (le backend l'exclut des routes publiques). */}
                  {/* Ballons : le prix d'achat se saisit PAR TAILLE (paquet acheté),
                      dans l'éditeur des tailles ci-dessous. */}
                  {!isBalloon && (
                    <Champ id="pf-cost" label="Prix d’achat">
                      <input id="pf-cost" className="field" inputMode="numeric" value={grouped(form.costPrice)} onChange={(e) => setForm((f) => ({ ...f, costPrice: digitsOnly(e.target.value) }))} placeholder="Vide si inconnu" />
                    </Champ>
                  )}

                  {isBalloon && (
                    <>
                      {/* Les COULEURS d'abord : le stock des tailles se saisit
                          ensuite couleur par couleur. */}
                      <Champ label="Couleurs proposées" aide="sans incidence sur le prix" wide>
                        <p className="pf-hint">Le client compose ses douzaines avec ces couleurs. Palette réutilisable.</p>
                        <BalloonColorsEditor value={form.balloonColors} onChange={(colors) => setForm((f) => ({ ...f, balloonColors: colors }))} />
                      </Champ>
                      <Champ label="Tailles" aide="prix par douzaine · stock par couleur" wide>
                        <p className="pf-hint">Le prix dépend de la taille (vendu à la douzaine = 12 ballons). Le stock se saisit en ballons, par couleur.</p>
                        <BalloonSizesEditor colors={form.balloonColors} value={form.balloonSizes} onChange={(sizes) => setForm((f) => ({ ...f, balloonSizes: sizes }))} />
                      </Champ>
                    </>
                  )}
                </div>

                {/* Aperçu : ce que verra le client (+ la marge, pour vous seul). */}
                {preview.rows.length > 0 && (
                  <div className="pf-preview" aria-live="polite">
                    <div className="pf-preview-title">Ce que verra le client</div>
                    {preview.rows.map((r) => (
                      <div key={r.label} className={r.total ? 'pf-preview-row is-total' : 'pf-preview-row'}>
                        <span>{r.label}</span>
                        <strong className={r.tone === 'warn' ? 'is-warn' : r.tone === 'good' ? 'is-good' : undefined}>{r.value}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </Section>

              {/* ---------- Photos ---------- */}
              <Section title={`Photos (${imageList.length}/${MAX_PHOTOS})`} note="la 1ʳᵉ est la photo principale">
                <div className="pf-photos">
                  {imageList.map((url, i) => (
                    <div key={`${url}-${i}`} className={i === 0 ? 'pf-photo is-primary' : 'pf-photo'}>
                      <img src={url} alt={`Photo ${i + 1}`} onError={(e) => { (e.currentTarget as HTMLImageElement).style.opacity = '0.2' }} />
                      {i === 0 ? <span className="pf-photo-badge">Principale</span> : null}
                      <div className="pf-photo-bar">
                        {i > 0 ? (
                          <button type="button" className="pf-photo-btn" onClick={() => makePrimary(i)} title="Définir comme photo principale" aria-label={`Définir la photo ${i + 1} comme principale`}>
                            <Icon name="star" size={14} />
                          </button>
                        ) : null}
                        <span />
                        <button type="button" className="pf-photo-btn is-danger" onClick={() => removeImage(i)} title="Retirer la photo" aria-label={`Retirer la photo ${i + 1}`}>
                          <Icon name="trash" size={14} color="#fff" />
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Aperçus locaux en cours d'envoi / en échec */}
                  {pendingPreviews.map((p) => (
                    <div key={p.id} className={p.status === 'error' ? 'pf-photo is-failed' : 'pf-photo is-pending'}>
                      <img src={p.url} alt="Aperçu en cours d'envoi" />
                      <span className="pf-photo-badge is-muted">{p.status === 'error' ? 'Échec' : 'Envoi…'}</span>
                      <div className="pf-photo-bar">
                        <span />
                        <button type="button" className="pf-photo-btn is-danger" onClick={() => removePending(p.id)} aria-label="Retirer cet aperçu">
                          <Icon name="close" size={14} color="#fff" />
                        </button>
                      </div>
                    </div>
                  ))}

                  {imageList.length + pendingPreviews.length < MAX_PHOTOS && (
                    <label
                      className={`pf-photo-add${dragging ? ' is-dragging' : ''}${uploading ? ' is-busy' : ''}`}
                      onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={(e) => { e.preventDefault(); setDragging(false); handleUpload(e.dataTransfer.files) }}
                    >
                      <Icon name={uploading ? 'spark' : 'upload'} size={22} />
                      {uploading ? 'Envoi en cours…' : 'Ajouter des photos'}
                      <small>Cliquez ou glissez · JPG, PNG, WebP</small>
                      <input type="file" accept="image/*" multiple disabled={uploading} onChange={(e) => { handleUpload(e.target.files); e.target.value = '' }} style={{ display: 'none' }} />
                    </label>
                  )}
                </div>

                {uploadError && (
                  <p role="alert" className="pf-hint pf-warn-text" style={{ marginTop: 10 }}>{uploadError}</p>
                )}

                {/* Saisie d'URLs (repli, pour coller des liens externes) */}
                <details className="pf-details">
                  <summary>Ou coller des liens d’images</summary>
                  <textarea
                    className="field"
                    rows={3}
                    value={form.images}
                    onChange={(e) => setForm((f) => ({ ...f, images: e.target.value }))}
                    placeholder={'https://exemple.com/photo1.jpg\nhttps://exemple.com/photo2.jpg'}
                  />
                  {badImageUrls.length > 0 && (
                    <div className="pf-status is-danger" style={{ marginTop: 10 }}>
                      <div style={{ flex: 1 }}>
                        <strong>Ce lien n’est pas une image et ne s’affichera pas.</strong>
                        <p>
                          Un lien de page Facebook / Instagram (ex.&nbsp;<code>facebook.com/photo.php?…</code>) est une page web, pas un fichier image.
                          Le mieux&nbsp;: téléversez la photo avec « Ajouter des photos ». Sinon, clic droit sur l’image → « Copier l’adresse de l’image »
                          (l’URL doit finir par <code>.jpg</code>, <code>.png</code> ou <code>.webp</code>).
                        </p>
                      </div>
                    </div>
                  )}
                </details>
              </Section>

              {/* ---------- Publication ---------- */}
              <Section title="Publication">
                <div className="pf-checks">
                  <CheckRow id="pf-available" label="Disponible" hint="Visible et achetable en boutique" checked={form.isAvailable} onChange={(v) => setForm((f) => ({ ...f, isAvailable: v }))} />
                  <CheckRow id="pf-featured" label="Mis en avant" hint="Affiché en page d’accueil" checked={form.isFeatured} onChange={(v) => setForm((f) => ({ ...f, isFeatured: v }))} />
                </div>
                <StatusPanel
                  tone={!form.isAvailable ? 'neutral' : outOfStock ? 'warning' : 'success'}
                  title={!form.isAvailable ? 'Masqué en boutique' : outOfStock ? 'Visible, mais en rupture' : form.isFeatured ? 'En boutique et en page d’accueil' : 'En boutique'}
                >
                  {!form.isAvailable
                    ? 'Les clients ne le voient pas. Cochez « Disponible » pour le publier.'
                    : outOfStock
                      ? 'Le produit s’affiche mais ne peut pas être commandé tant que le stock est à zéro.'
                      : 'Les clients peuvent le voir et le commander.'}
                </StatusPanel>
              </Section>
            </div>

            <div className="pf-modal-footer">
              {imageList.length === 0 && !uploading ? (
                <span className="pf-hint">Ajoutez au moins une photo pour {editing ? 'enregistrer' : 'créer'}.</span>
              ) : !form.category ? (
                <span className="pf-hint">Choisissez la catégorie principale.</span>
              ) : !isDirty && !loading && !uploading ? (
                <span className="pf-hint">Aucune modification à enregistrer.</span>
              ) : null}
              <button className="btn btn-ghost" onClick={() => setModalOpen(false)}>Annuler</button>
              <button className="btn btn-primary" onClick={onSave}
                disabled={loading || uploading || !isDirty || !form.name || !form.category || imageList.length === 0}
                title={!isDirty ? 'Aucune modification à enregistrer' : undefined}>
                {loading ? 'En cours…' : uploading ? 'Téléversement…' : editing ? 'Enregistrer' : 'Créer le produit'}
              </button>
            </div>
            </>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={bulkConfirm}
        title={`Supprimer ${selected.size} produit${selected.size > 1 ? 's' : ''} ?`}
        message={`Les produits sélectionnés seront archivés et retirés de la boutique. Les commandes passées qui les contiennent restent intactes.`}
        confirmLabel="Supprimer"
        danger
        onConfirm={() => { setBulkConfirm(false); runBulk('archive') }}
        onCancel={() => setBulkConfirm(false)}
      />

      <ConfirmDialog
        open={!!toDelete}
        title="Supprimer ce produit ?"
        message={toDelete ? `« ${toDelete.name} » sera archivé et retiré de la boutique.` : undefined}
        confirmLabel="Supprimer"
        danger
        onConfirm={() => { if (toDelete) { onDelete(toDelete); setToDelete(null) } }}
        onCancel={() => setToDelete(null)}
      />
      {quickEdit && (
        <QuickEditProduct product={quickEdit} onClose={() => setQuickEdit(null)} onSaved={() => { load() }}
          onOpenFull={() => { const p = quickEdit; setQuickEdit(null); openEdit(p) }} />
      )}
    </div>
  )
}

