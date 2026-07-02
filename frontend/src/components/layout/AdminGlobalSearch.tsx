import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import { adminSearchService, type AdminSearchResult } from '@/services/adminSearch.service'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'

const SECTIONS: { key: keyof AdminSearchResult; label: string; icon: string }[] = [
  { key: 'products', label: 'Produits', icon: 'box' },
  { key: 'clients', label: 'Clients', icon: 'user' },
  { key: 'orders', label: 'Commandes', icon: 'cart' },
  { key: 'services', label: 'Services', icon: 'spark' },
  { key: 'blogPosts', label: 'Blog', icon: 'edit' },
]

export default function AdminGlobalSearch() {
  const navigate = useNavigate()
  const [raw, setRaw] = useState('')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  // Debounce léger : on n'interroge le backend qu'après une pause de frappe.
  useEffect(() => {
    const t = setTimeout(() => setQ(raw.trim()), 250)
    return () => clearTimeout(t)
  }, [raw])

  const { data, isFetching } = useQuery({
    queryKey: ['admin-search', q],
    queryFn: () => adminSearchService.search(q).then((r) => r.data),
    enabled: q.length >= 2,
  })

  // Ferme le menu au clic extérieur ou à Échap
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey) }
  }, [open])

  const go = (path: string) => {
    navigate(path)
    setOpen(false)
    setRaw('')
  }

  const hasResults = !!data && SECTIONS.some((s) => data[s.key].length > 0)

  return (
    <div ref={rootRef} className="lun-admin-search" style={{ position: 'relative' }}>
      <Icon name="search" size={17} color="var(--muted)" />
      <input
        type="search"
        placeholder="Rechercher…"
        aria-label="Rechercher dans l'administration"
        value={raw}
        onChange={(e) => { setRaw(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: 13.5, color: 'var(--ink)', width: '100%' }}
      />

      {open && q.length >= 2 && (
        <div role="listbox" aria-label="Résultats de recherche"
          style={{ position: 'absolute', top: 'calc(100% + 8px)', left: 0, width: 380, maxHeight: 420, overflowY: 'auto', zIndex: 50,
            background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', boxShadow: 'var(--sh-lg)', padding: 8 }}>
          {isFetching && !data ? (
            <div style={{ padding: '20px 12px', fontSize: 13, color: 'var(--muted)', textAlign: 'center' }}>Recherche…</div>
          ) : !hasResults ? (
            <div style={{ padding: '20px 12px', fontSize: 13, color: 'var(--muted)', textAlign: 'center' }}>Aucun résultat pour « {q} »</div>
          ) : (
            SECTIONS.map(({ key, label, icon }) => {
              const items = data?.[key] ?? []
              if (items.length === 0) return null
              return (
                <div key={key} style={{ marginBottom: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', fontSize: 11, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: 'var(--muted-2)' }}>
                    <Icon name={icon} size={12} color="var(--muted-2)" /> {label}
                  </div>
                  {key === 'products' && (data!.products).map((p) => (
                    <button key={p._id} onClick={() => go(`/admin/produits?q=${encodeURIComponent(p.name)}`)} className="lun-admin-search-result">
                      <span style={{ flex: 1, textAlign: 'left' }}>{p.name}</span>
                      <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>{fmt(p.price)}</span>
                    </button>
                  ))}
                  {key === 'clients' && (data!.clients).map((c) => (
                    <button key={c._id} onClick={() => go(`/admin/clients?q=${encodeURIComponent(c.email || c.phone)}`)} className="lun-admin-search-result">
                      <span style={{ flex: 1, textAlign: 'left' }}>{c.firstName} {c.lastName}</span>
                      <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>{c.email ?? c.phone}</span>
                    </button>
                  ))}
                  {key === 'orders' && (data!.orders).map((o) => (
                    <button key={o._id} onClick={() => go(`/admin/commandes/${o._id}`)} className="lun-admin-search-result">
                      <span style={{ flex: 1, textAlign: 'left' }}>#{o.orderNumber}</span>
                      <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>{fmt(o.total)}</span>
                    </button>
                  ))}
                  {key === 'services' && (data!.services).map((s) => (
                    <button key={s._id} onClick={() => go(`/admin/services?q=${encodeURIComponent(s.name)}`)} className="lun-admin-search-result">
                      <span style={{ flex: 1, textAlign: 'left' }}>{s.name}</span>
                      <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>{fmt(s.basePrice)}</span>
                    </button>
                  ))}
                  {key === 'blogPosts' && (data!.blogPosts).map((b) => (
                    <button key={b._id} onClick={() => go(`/admin/blog?q=${encodeURIComponent(b.title)}`)} className="lun-admin-search-result">
                      <span style={{ flex: 1, textAlign: 'left' }}>{b.title}</span>
                      <span style={{ color: b.isPublished ? '#3ec47a' : 'var(--muted)', fontSize: 12.5 }}>{b.isPublished ? 'Publié' : 'Brouillon'}</span>
                    </button>
                  ))}
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

