import { Navigate, Outlet } from 'react-router-dom'
import { useAuthStore } from '@/stores/useAuthStore'

/**
 * Panier et commande : ouverts à tous, y compris SANS compte (commande
 * invitée). Seul l'admin est renvoyé vers son espace (comme ProtectedRoute
 * `clientOnly`) : il ne commande pas depuis la boutique.
 */
export default function ShopRoute() {
  const user = useAuthStore((s) => s.user)
  if (user?.role === 'ADMIN') return <Navigate to="/admin" replace />
  return <Outlet />
}
