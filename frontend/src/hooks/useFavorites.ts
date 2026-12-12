import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/stores/useAuthStore'
import { useToastStore } from '@/stores/useToastStore'
import api from '@/services/api'

/**
 * Gestion des favoris : ajoute/retire un produit et synchronise le store auth.
 * Les endpoints backend renvoient { favorites: string[] }.
 */
export function useFavorites() {
  const { user, setUser, isAuthenticated } = useAuthStore()
  const toast = useToastStore()
  const navigate = useNavigate()
  const [pending, setPending] = useState<string | null>(null)
  const cleaned = useRef(false)

  const favorites = user?.favorites ?? []
  const isFavorite = (productId: string) => favorites.includes(productId)

  // À la connexion, purge les favoris orphelins (produits supprimés) pour que
  // le badge et la page restent cohérents. Une seule fois par session de hook.
  useEffect(() => {
    if (!isAuthenticated || !user || user.role === 'ADMIN' || cleaned.current) return
    cleaned.current = true
    api
      .get<{ favorites: string[] }>('/users/me/favorites')
      .then((res) => {
        const clean = res.data?.favorites ?? []
        const current = user.favorites ?? []
        // Évite une boucle de rendu : ne met à jour que si la liste a changé
        if (clean.length !== current.length || clean.some((id) => !current.includes(id))) {
          setUser({ ...user, favorites: clean })
        }
      })
      .catch(() => {})
  }, [isAuthenticated, user, setUser])

  // Reprise après inscription/connexion : si un favori était en attente (cliqué
  // par un visiteur non connecté), on l'ajoute automatiquement une fois le compte
  // disponible. Le flag sessionStorage garantit qu'on ne le fait qu'une fois.
  const applied = useRef(false)
  useEffect(() => {
    if (!isAuthenticated || !user || user.role === 'ADMIN' || applied.current) return
    let pendingFav: string | null = null
    try {
      pendingFav = sessionStorage.getItem('lun-pending-favorite')
    } catch { /* stockage indisponible */ }
    if (!pendingFav) return
    applied.current = true
    try { sessionStorage.removeItem('lun-pending-favorite') } catch { /* noop */ }
    // N'ajoute que s'il n'y est pas déjà.
    if ((user.favorites ?? []).includes(pendingFav)) return
    api
      .patch<{ favorites: string[] }>(`/users/me/favorites/${pendingFav}`)
      .then((res) => {
        setUser({ ...user, favorites: res.data?.favorites ?? [] })
        toast.success('Ajouté aux favoris')
      })
      .catch(() => {})
  }, [isAuthenticated, user, setUser, toast])

  const toggle = async (productId: string) => {
    if (!isAuthenticated || !user) {
      // Visiteur non connecté : on mémorise le produit à ajouter, puis on l'envoie
      // s'inscrire. Au retour (?next=), l'effet ci-dessous applique le favori.
      try {
        sessionStorage.setItem('lun-pending-favorite', productId)
      } catch { /* stockage indisponible : on redirige quand même */ }
      toast.info?.('Compte requis', 'Créez votre compte pour enregistrer vos favoris.')
      const next = encodeURIComponent(window.location.pathname + window.location.search)
      navigate(`/inscription?next=${next}`)
      return
    }
    // Un admin n'est pas un client : pas de favoris sur son compte
    if (user.role === 'ADMIN') {
      toast.info?.('Compte administrateur', 'Les favoris sont réservés aux comptes clients.')
      return
    }
    if (pending) return
    const currentlyFav = isFavorite(productId)
    setPending(productId)
    try {
      const res = currentlyFav
        ? await api.delete<{ favorites: string[] }>(`/users/me/favorites/${productId}`)
        : await api.patch<{ favorites: string[] }>(`/users/me/favorites/${productId}`)
      const newFavorites = res.data?.favorites ?? []
      setUser({ ...user, favorites: newFavorites })
      toast.success(currentlyFav ? 'Retiré des favoris' : 'Ajouté aux favoris')
    } catch (e: any) {
      const status = e?.response?.status
      if (status === 404) {
        // Produit supprimé depuis : on le retire de la liste locale.
        setUser({ ...user, favorites: favorites.filter((id) => id !== productId) })
        toast.error('Produit indisponible', 'Ce produit n’existe plus dans la boutique.')
      } else if (status === 401) {
        // Session expirée : l'intercepteur API déconnecte et redirige.
        toast.error('Session expirée', 'Reconnectez-vous pour gérer vos favoris.')
      } else {
        toast.error('Erreur', 'Action impossible pour le moment.')
      }
    } finally {
      setPending(null)
    }
  }

  return { favorites, isFavorite, toggle, pending }
}
