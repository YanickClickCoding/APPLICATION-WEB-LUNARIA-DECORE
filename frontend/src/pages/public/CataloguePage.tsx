import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import { productsService } from '@/services/products.service'
import api from '@/services/api'
import type { Category } from '@/types'
import ProductCard from '@/components/product/ProductCard'
import ProductCardSkeleton from '@/components/product/ProductCardSkeleton'
import { paginationRange } from '@/utils/pagination'
import Seo from '@/components/seo/Seo'

type SortKey = 'popular' | 'price-asc' | 'price-desc' | 'recent'
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'popular', label: 'Populaires' },
  { key: 'recent', label: 'Nouveautés' },
  { key: 'price-asc', label: 'Prix croissant' },
  { key: 'price-desc', label: 'Prix décroissant' },
]

export default function CataloguePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  // ?q=… : recherche pré-remplie (ex. loupe d'une photo de la page Réalisations).
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '')
  // Valeur débouncée : la requête ne part qu'après 300 ms sans frappe, pour
  // chercher « au fur et à mesure » sans lancer une requête à chaque lettre.
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('q') ?? '')
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300)
    return () => clearTimeout(t)
  }, [search])
  const [sortOpen, setSortOpen] = useState(false)
  const sortRef = useRef<HTMLDivElement>(null)
  const [catOpen, setCatOpen] = useState(false)
  const catRef = useRef<HTMLDivElement>(null)
  // Sur PC : au-delà de ce nombre de catégories, on replie derrière « Voir plus »
  const CHIPS_VISIBLE = 8
  const [showAllCats, setShowAllCats] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Arrivée depuis le bouton "Rechercher" de la navbar (?focus=search) : place le curseur dans le champ.
  useEffect(() => {
    if (searchParams.get('focus') !== 'search') return
    searchInputRef.current?.focus()
    const p = new URLSearchParams(searchParams)
    p.delete('focus')
    setSearchParams(p, { replace: true })
  }, [searchParams, setSearchParams])

  // ?q=… arrivé dans l'URL alors que la page est déjà montée : on l'applique,
  // puis on le retire (le champ de recherche reste la source de vérité).
  useEffect(() => {
    const q = searchParams.get('q')
    if (q == null) return
    setSearch(q)
    setDebouncedSearch(q)
    const p = new URLSearchParams(searchParams)
    p.delete('q')
    setSearchParams(p, { replace: true })
  }, [searchParams, setSearchParams])

  const page = Number(searchParams.get('page') ?? 1)
  const categoryId = searchParams.get('category') ?? undefined
  const sort = (searchParams.get('sort') as SortKey) ?? 'popular'
  const sortLabel = SORT_OPTIONS.find((o) => o.key === sort)?.label ?? 'Populaires'

  const { data: categories } = useQuery<Category[]>({
    queryKey: ['categories'],
    queryFn: () => api.get<Category[]>('/categories').then((r) => r.data),
  })

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['products', { page, category: categoryId, search: debouncedSearch, sort }],
    queryFn: () => productsService.getAll({ page, limit: 12, category: categoryId, search: debouncedSearch || undefined, sort }).then((r) => r.data),
    placeholderData: keepPreviousData,
  })

  const setCategory = (id?: string) => {
    const p = new URLSearchParams(searchParams)
    if (id) p.set('category', id); else p.delete('category')
    p.set('page', '1')
    setSearchParams(p)
    setCatOpen(false)
  }
  const catLabel = categories?.find((c) => c._id === categoryId)?.name ?? 'Tout'
  const setPage = (n: number) => {
    const p = new URLSearchParams(searchParams)
    p.set('page', String(n))
    setSearchParams(p)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const setSort = (key: SortKey) => {
    const p = new URLSearchParams(searchParams)
    if (key === 'popular') p.delete('sort'); else p.set('sort', key)
    p.set('page', '1')
    setSearchParams(p)
    setSortOpen(false)
  }

  // Ferme le menu de tri au clic extérieur ou à Échap
  useEffect(() => {
    if (!sortOpen) return
    const onClick = (e: MouseEvent) => { if (sortRef.current && !sortRef.current.contains(e.target as Node)) setSortOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSortOpen(false) }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey) }
  }, [sortOpen])

  // Idem pour le menu déroulant des catégories (version mobile)
  useEffect(() => {
    if (!catOpen) return
    const onClick = (e: MouseEvent) => { if (catRef.current && !catRef.current.contains(e.target as Node)) setCatOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCatOpen(false) }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey) }
  }, [catOpen])

  // Array.isArray : si l'API ne répond pas (ou renvoie du HTML via le rewrite
  // SPA quand le backend est absent), data.data n'est pas un tableau → on évite
  // que .map() plante toute la page.
  const products = Array.isArray(data?.data) ? data.data : []
  const total = typeof data?.total === 'number' ? data.total : 0
  const totalPages = typeof data?.totalPages === 'number' ? data.totalPages : 1

  // Filet de sécurité : une page restée dans l'URL au-delà du nombre réel de
  // pages (ex: après un re-seed qui réduit le catalogue) affichait "Aucun
  // produit trouvé" alors que le catalogue n'est pas vide. On se recale sur
  // la dernière page valide dès qu'on la connaît.
  useEffect(() => {
    if (!data || page <= totalPages) return
    const p = new URLSearchParams(searchParams)
    p.set('page', String(totalPages))
    setSearchParams(p, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, page, totalPages])

  return (
    <div className="lun-cat-page">
      <Seo
        title="La boutique"
        description="Parcourez le catalogue LUNARIA : ballons, décorations de fête et articles pour mariages, anniversaires et événements à Cotonou."
        path="/catalogue"
      />
      {/* Bandeau titre */}
      <div className="lun-cat-header">
        <div className="eyebrow">Catalogue</div>
        <div className="lun-cat-titlerow">
          <h1 className="display lun-cat-h1">La boutique</h1>
          <div className="lun-search">
            <Icon name="search" size={18} color="var(--muted)" />
            <input ref={searchInputRef} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher une ambiance, un produit…" />
          </div>
        </div>
      </div>

      {/* Filtres catégories — menu déroulant sur mobile, puces sur desktop */}
      <div className="lun-cat-select" ref={catRef}>
        <button type="button" className="lun-cat-select-btn" onClick={() => setCatOpen((v) => !v)}
          aria-haspopup="listbox" aria-expanded={catOpen}>
          <span><span className="lun-cat-select-lbl">Catégorie :</span> {catLabel}</span>
          <Icon name="chevd" size={16} />
        </button>
        {catOpen && (
          <ul role="listbox" aria-label="Filtrer par catégorie" className="lun-cat-select-menu">
            <li role="option" aria-selected={!categoryId}>
              <button type="button" className={!categoryId ? 'is-active' : ''} onClick={() => setCategory(undefined)}>
                Tout {!categoryId && <Icon name="check" size={15} color="var(--coral-deep)" />}
              </button>
            </li>
            {categories?.map((c) => (
              <li key={c._id} role="option" aria-selected={categoryId === c._id}>
                <button type="button" className={categoryId === c._id ? 'is-active' : ''} onClick={() => setCategory(c._id)}>
                  {c.name} {categoryId === c._id && <Icon name="check" size={15} color="var(--coral-deep)" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="lun-chips">
        <span className={`chip ${!categoryId ? 'chip-active' : ''}`} onClick={() => setCategory(undefined)}>Tout</span>
        {(() => {
          const list = categories ?? []
          // On garde toujours visible la catégorie sélectionnée, même si elle est
          // au-delà du seuil (sinon on ne verrait plus quel filtre est actif).
          const visible = showAllCats ? list : list.filter((c, i) => i < CHIPS_VISIBLE || c._id === categoryId)
          const hiddenCount = list.length - list.filter((c, i) => i < CHIPS_VISIBLE || c._id === categoryId).length
          return (
            <>
              {visible.map((c) => (
                <span key={c._id} className={`chip ${categoryId === c._id ? 'chip-active' : ''}`} onClick={() => setCategory(c._id)}>{c.name}</span>
              ))}
              {hiddenCount > 0 && (
                <button type="button" className="chip lun-chip-more" onClick={() => setShowAllCats((v) => !v)}>
                  {showAllCats ? 'Voir moins' : `Voir plus (${hiddenCount})`}
                  <Icon name="chevd" size={14} style={{ transform: showAllCats ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
                </button>
              )}
            </>
          )
        })()}
      </div>

      <div className="lun-cat-bar">
        <span className="lun-cat-count">{total} résultat{total > 1 ? 's' : ''}</span>
        <div className="lun-sort" ref={sortRef} style={{ position: 'relative' }}>
          <button type="button" className="lun-cat-sort" onClick={() => setSortOpen((v) => !v)}
            aria-haspopup="listbox" aria-expanded={sortOpen}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
            <Icon name="filter" size={16} /> Trier : {sortLabel} <Icon name="chevd" size={14} />
          </button>
          {sortOpen && (
            <ul role="listbox" aria-label="Trier les produits"
              style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, zIndex: 30, minWidth: 200, listStyle: 'none', margin: 0, padding: 6, background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', boxShadow: 'var(--sh-lg)' }}>
              {SORT_OPTIONS.map((o) => (
                <li key={o.key} role="option" aria-selected={sort === o.key}>
                  <button type="button" onClick={() => setSort(o.key)}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', padding: '10px 12px', borderRadius: 'var(--r-sm)', border: 'none', cursor: 'pointer', textAlign: 'left', fontSize: 14,
                      background: sort === o.key ? 'var(--coral-soft)' : 'transparent', color: sort === o.key ? 'var(--coral-deep)' : 'var(--ink)', fontWeight: sort === o.key ? 700 : 500 }}>
                    {o.label}
                    {sort === o.key && <Icon name="check" size={15} color="var(--coral-deep)" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Grille produits */}
      {isLoading ? (
        <div className="grid grid-4" style={{ gap: 22, paddingBottom: 40 }}>
          {Array.from({ length: 8 }, (_, i) => <ProductCardSkeleton key={i} />)}
        </div>
      ) : products.length === 0 ? (
        <div className="lun-cat-empty">
          <p>Aucun produit trouvé</p>
          <button onClick={() => { window.location.href = '/catalogue' }} className="btn btn-ghost btn-sm" style={{ marginTop: 16 }}>Réinitialiser</button>
        </div>
      ) : (
        <div className="grid grid-4" style={{ gap: 22, paddingBottom: 40, opacity: isFetching ? 0.6 : 1, transition: 'opacity .2s' }}>
          {products.map((p) => <ProductCard key={p._id} product={p} />)}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="lun-pager">
          <button onClick={() => setPage(page - 1)} disabled={page <= 1} className="chip" style={{ padding: 10 }}><Icon name="chevl" size={16} /></button>
          {paginationRange(page, totalPages).map((n, i) =>
            n === '…'
              ? <span key={`e${i}`} className="lun-pager-ellipsis">…</span>
              : <button key={n} onClick={() => setPage(n)} className={`chip ${n === page ? 'chip-active' : ''}`}>{n}</button>,
          )}
          <button onClick={() => setPage(page + 1)} disabled={page >= totalPages} className="chip" style={{ padding: 10 }}><Icon name="chevr" size={16} /></button>
        </div>
      )}
    </div>
  )
}
