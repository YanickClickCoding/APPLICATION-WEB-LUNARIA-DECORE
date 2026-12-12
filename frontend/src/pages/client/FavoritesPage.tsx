import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import { useAuthStore } from '@/stores/useAuthStore'
import api from '@/services/api'
import type { Product } from '@/types'
import ProductCard from '@/components/product/ProductCard'
import { AccountSidebar } from './AccountPage'
import { useClientPaging } from '@/hooks/useClientPaging'
import Pagination from '@/components/admin/Pagination'

export default function FavoritesPage() {
  const navigate = useNavigate()
  const { user, setUser } = useAuthStore()
  const { data: products, isLoading } = useQuery<Product[]>({
    queryKey: ['favorites', user?.favorites],
    queryFn: async () => {
      if (!user) return []
      // Source de vérité = le serveur (liste purgée des produits supprimés) :
      // la copie locale peut être périmée (autre appareil, base recréée…).
      const { data } = await api.get<{ favorites: string[] }>('/users/me/favorites')
      const ids = data?.favorites ?? []
      const local = user.favorites ?? []
      if (ids.length !== local.length || ids.some((id) => !local.includes(id))) setUser({ ...user, favorites: ids })
      const r = await Promise.all(ids.map((id) => api.get<Product>(`/products/${id}`).then((x) => x.data).catch(() => null)))
      return r.filter(Boolean) as Product[]
    },
    enabled: !!user,
  })
  const { page, setPage, totalPages, pageItems, total } = useClientPaging(products ?? [], 12)

  return (
    <div className="lun-acc">
      <AccountSidebar />
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1 className="display" style={{ fontSize: 40, margin: '0 0 24px' }}>Mes favoris</h1>
        {isLoading ? (
          <div style={{ padding: 40, textAlign: 'center' }}><div style={{ width: 32, height: 32, border: '2px solid var(--line)', borderTopColor: 'var(--coral)', borderRadius: '50%', margin: '0 auto', animation: 'lun-spin .7s linear infinite' }} /></div>
        ) : !products?.length ? (
          <div className="card" style={{ padding: 48, textAlign: 'center' }}>
            <Icon name="heart" size={40} color="var(--line)" />
            <p style={{ color: 'var(--muted)', margin: '14px 0 16px' }}>Aucun favori pour le moment.</p>
            <button onClick={() => navigate('/catalogue')} className="btn btn-primary">Découvrir la boutique</button>
          </div>
        ) : (
          // Mêmes dimensions/comportement que la grille de la boutique : on
          // réutilise .grid.grid-3 (3 col. → 2 → 1 selon la largeur, comme le
          // catalogue), au lieu d'une grille favoris ad hoc.
          <>
            <div className="grid grid-3" style={{ gap: 22 }}>
              {pageItems.map((p) => <ProductCard key={p._id} product={p} />)}
            </div>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} total={total} pageSize={12} />
          </>
        )}
      </div>
      <style>{`
        @keyframes lun-spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}
