import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { User } from '@/types'
import { useCartStore } from './useCartStore'
import { cartService } from '@/services/cart.service'
import { authService } from '@/services/auth.service'
import { setSessionExpiredHandler } from '@/services/api'

interface AuthState {
  user: User | null
  accessToken: string | null
  refreshToken: string | null
  isAuthenticated: boolean
  /**
   * `mergeCart: false` : n'envoie pas le panier local au serveur (commande
   * invitée : le panier est commandé dans la foulée puis vidé — une fusion
   * asynchrone risquerait de le faire réapparaître après la commande).
   */
  setAuth: (user: User, accessToken: string, refreshToken: string, opts?: { mergeCart?: boolean }) => void
  setUser: (user: User) => void
  /** Re-synchronise le profil depuis le serveur (avatar, nom… modifiés ailleurs). */
  refreshUser: () => Promise<void>
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,

      setAuth: (user, accessToken, refreshToken, opts) => {
        localStorage.setItem('accessToken', accessToken)
        localStorage.setItem('refreshToken', refreshToken)
        // Capture le panier invité avant de basculer en mode connecté
        const guestItems = useCartStore.getState().items
        set({ user, accessToken, refreshToken, isAuthenticated: true })
        if (opts?.mergeCart === false) return
        // Fusionne le panier invité dans celui du compte, puis réhydrate depuis le serveur.
        // (le token est déjà en localStorage : l'intercepteur API l'enverra)
        cartService
          .merge(guestItems)
          .then((serverItems) => useCartStore.getState().setItems(serverItems))
          .catch(() => useCartStore.getState().hydrateFromServer())
      },

      setUser: (user) => set({ user }),

      // Recharge le profil à jour depuis le serveur. Utile car `user` est persisté
      // (localStorage) et reste figé au profil de la connexion : un changement fait
      // sur un AUTRE appareil (ex. photo de profil ajoutée sur mobile) n'apparaît
      // pas sinon sur ce navigateur tant qu'on ne se reconnecte pas.
      refreshUser: async () => {
        try {
          const { data } = await authService.me()
          if (data) set({ user: data })
        } catch {
          /* hors ligne / token expiré : on garde le profil en cache, sans casser */
        }
      },

      logout: () => {
        localStorage.removeItem('accessToken')
        localStorage.removeItem('refreshToken')
        // On bascule en non-connecté AVANT de vider, pour ne pas envoyer
        // de requête DELETE /cart au serveur (le panier reste en base).
        set({ user: null, accessToken: null, refreshToken: null, isAuthenticated: false })
        useCartStore.getState().setItems([])
      },
    }),
    {
      name: 'lunaria-auth',
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
)

// Session expirée ou compte introuvable côté serveur (refresh refusé, ou plus
// aucun jeton) : on repasse en visiteur. Renvoie true si une session était
// affichée comme ouverte (l'appelant redirige alors vers la connexion).
setSessionExpiredHandler(() => {
  const was = useAuthStore.getState().isAuthenticated
  if (was) useAuthStore.getState().logout()
  return was
})
