import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import api from '@/services/api'
import { useAuthStore } from '@/stores/useAuthStore'

interface AlertProduct {
  _id: string
  name: string
  slug?: string
  stock?: number
  productType?: string
  images?: string[]
}
interface StockAlerts {
  outOfStock: AlertProduct[]
  lowStock: AlertProduct[]
}

// Clé de session : ne remontre pas le modal tant que l'admin ne s'est pas
// reconnecté (sinon il ré-apparaîtrait à chaque passage sur /admin/produits).
const SEEN_KEY = 'lun-stock-alert-seen'

/**
 * Modal informatif des alertes de stock (rupture + stock faible). S'affiche une
 * fois par session à la connexion admin ET à l'arrivée sur /admin/produits,
 * s'il y a au moins un produit concerné. Purement informatif (pas d'action
 * destructrice), aux couleurs LUNARIA.
 */
export default function StockAlertModal() {
  const { user } = useAuthStore()
  const isAdmin = user?.role === 'ADMIN'
  const { pathname } = useLocation()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  const { data } = useQuery<StockAlerts>({
    queryKey: ['stock-alerts'],
    queryFn: () => api.get<StockAlerts>('/stock/alerts').then((r) => r.data),
    enabled: isAdmin,
    staleTime: 60_000,
  })

  const outOfStock = data?.outOfStock ?? []
  const lowStock = data?.lowStock ?? []
  const hasAlerts = outOfStock.length > 0 || lowStock.length > 0

  // L'admin est arrivé sur /admin/produits pour une action ciblée (éditer un
  // produit précis via ?edit=, ou surligner une ligne via ?highlight=) : on ne
  // fait PAS surgir l'alerte par-dessus son dialogue d'édition (ex. « Gérer par
  // couleur » depuis la page Stock ouvre le produit en édition).
  const targetedAction = searchParams.has('edit') || searchParams.has('highlight')

  // Déclenche l'ouverture s'il y a des alertes :
  // - à la connexion / premier chargement admin : une fois par session ;
  // - à chaque arrivée « libre » sur /admin/produits (sans action ciblée).
  useEffect(() => {
    if (!isAdmin || !hasAlerts || targetedAction) return
    const onProducts = pathname.startsWith('/admin/produits')
    const alreadySeen = sessionStorage.getItem(SEEN_KEY) === '1'
    if (onProducts || !alreadySeen) setOpen(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, hasAlerts, pathname, targetedAction])

  const close = () => {
    sessionStorage.setItem(SEEN_KEY, '1')
    setOpen(false)
  }

  if (!isAdmin || !open || !hasAlerts) return null

  const goToProduct = (p?: AlertProduct) => {
    close()
    // On passe l'id du produit pour que la page Produits surligne sa ligne.
    navigate(p ? `/admin/produits?highlight=${p._id}` : '/admin/produits')
  }

  const Row = ({ p, danger }: { p: AlertProduct; danger: boolean }) => (
    <button
      type="button"
      onClick={() => goToProduct(p)}
      style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', padding: '10px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--line-2)', background: 'var(--paper)', cursor: 'pointer' }}
    >
      <div style={{ width: 40, height: 40, borderRadius: 'var(--r-sm)', overflow: 'hidden', flexShrink: 0, background: 'var(--ivory-2)' }}>
        {p.images?.[0] && <img src={p.images[0]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
      </div>
      <span style={{ flex: 1, minWidth: 0, fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
      <span className="tag" style={{ background: danger ? 'var(--coral-soft)' : '#fbf1dc', color: danger ? 'var(--coral-deep)' : '#8a5a10', fontWeight: 700, flexShrink: 0 }}>
        {danger ? 'Rupture' : `Reste ${p.stock ?? 0}`}
      </span>
    </button>
  )

  return (
    <div role="dialog" aria-modal="true" aria-label="Alertes de stock" onClick={close}
      style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(43,20,36,.5)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ background: 'var(--paper)', borderRadius: 18, boxShadow: 'var(--sh-lg)', width: '100%', maxWidth: 460, maxHeight: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', animation: 'lunPop .18s ease-out' }}>
        {/* En-tête */}
        <div style={{ padding: '22px 24px 16px', borderBottom: '1px solid var(--line-2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon name="box" size={22} color="var(--coral-deep)" />
            </div>
            <div>
              <h2 style={{ fontSize: 19, fontWeight: 800, color: 'var(--ink)', margin: 0 }}>Alertes de stock</h2>
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                {outOfStock.length} en rupture · {lowStock.length} bientôt épuisé{lowStock.length > 1 ? 's' : ''}
              </div>
            </div>
          </div>
        </div>

        {/* Corps scrollable : borné pour ne jamais faire déborder le modal quand
            il y a beaucoup de produits (en-tête + pied restent visibles). */}
        <div style={{ flex: 1, minHeight: 0, padding: '16px 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {outOfStock.length > 0 && (
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--coral-deep)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 8 }}>En rupture ({outOfStock.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {outOfStock.map((p) => <Row key={p._id} p={p} danger />)}
              </div>
            </div>
          )}
          {lowStock.length > 0 && (
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#8a5a10', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 8 }}>Bientôt épuisé ({lowStock.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {lowStock.map((p) => <Row key={p._id} p={p} danger={false} />)}
              </div>
            </div>
          )}
        </div>

        {/* Pied */}
        <div style={{ padding: '14px 20px', borderTop: '1px solid var(--line-2)', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" onClick={close} className="btn btn-ghost">Plus tard</button>
          <button type="button" onClick={() => { close(); navigate('/admin/stock') }} className="btn btn-primary">Gérer le stock</button>
        </div>
      </div>
      <style>{`@keyframes lunPop { from { opacity: 0; transform: translateY(8px) scale(.98) } to { opacity: 1; transform: none } }`}</style>
    </div>
  )
}
