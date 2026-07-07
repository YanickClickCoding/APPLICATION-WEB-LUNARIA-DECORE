import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '@/stores/useAuthStore'

interface Props {
  role?: 'CLIENT' | 'ADMIN' | 'LIVREUR'
  // Si true, l'admin n'a PAS accès (pages strictement client : panier, favoris, commande…)
  clientOnly?: boolean
}

export default function ProtectedRoute({ role, clientOnly }: Props) {
  const { isAuthenticated, user } = useAuthStore()
  const location = useLocation()

  if (!isAuthenticated) {
    // On mémorise la destination voulue pour y revenir après connexion/inscription.
    // Ex. un visiteur qui clique « Passer la commande » atterrit sur l'inscription,
    // puis est ramené sur /commande une fois son compte créé.
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/connexion?next=${next}`} replace />
  }

  // Pages réservées aux clients : l'admin est renvoyé vers son espace
  if (clientOnly && user?.role === 'ADMIN') {
    return <Navigate to="/admin" replace />
  }

  if (role && user?.role !== role && user?.role !== 'ADMIN') {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
