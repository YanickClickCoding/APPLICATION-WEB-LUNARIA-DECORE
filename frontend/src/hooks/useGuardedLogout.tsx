import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useAuthStore } from '@/stores/useAuthStore'

/**
 * Déconnexion avec garde-fou pour les comptes INVITÉS : sans email ni mot de
 * passe, un invité qui se déconnecte ne peut plus revenir sur ses commandes.
 * On l'avertit (fenêtre LUNARIA, jamais confirm() natif) ; un compte complet
 * est déconnecté directement, comme avant.
 *
 * Usage : const { requestLogout, logoutDialog } = useGuardedLogout()
 *         … onClick={requestLogout} … {logoutDialog}
 */
export function useGuardedLogout(onDone?: () => void) {
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)

  const doLogout = () => {
    setAsking(false)
    logout()
    onDone?.()
    navigate('/')
  }

  const requestLogout = () => {
    if (user?.isGuest) setAsking(true)
    else doLogout()
  }

  // Portail vers <body> : appelé depuis une barre latérale « sticky » (contexte
  // d'empilement propre), le fond de la fenêtre passait sous le contenu voisin.
  const logoutDialog = createPortal(
    <ConfirmDialog
      open={asking}
      title="Se déconnecter sans finaliser votre compte ?"
      message="Vous avez commandé sans compte : une fois déconnecté, vous ne pourrez plus suivre vos commandes depuis le site. Ajoutez d'abord un email et un mot de passe dans « Mon compte »."
      confirmLabel="Me déconnecter quand même"
      cancelLabel="Rester connecté"
      icon="logout"
      danger
      onConfirm={doLogout}
      onCancel={() => setAsking(false)}
    />,
    document.body,
  )

  return { requestLogout, logoutDialog }
}
