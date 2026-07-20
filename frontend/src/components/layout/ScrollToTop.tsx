import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Remonte la fenêtre en haut à CHAQUE changement de page. Sans ça, React Router
 * conserve la position de scroll : en cliquant un produit depuis le bas de
 * l'accueil, on arrivait sur la fiche déjà scrollée (footer visible au lieu de
 * la photo). On ne remonte pas si l'URL ne change que par son ancre (#...) ou
 * si la navigation vise explicitement une position (state.preserveScroll).
 */
export default function ScrollToTop() {
  const { pathname, hash, state } = useLocation()

  useEffect(() => {
    if (hash) return // laisser le navigateur aller à l'ancre
    if ((state as { preserveScroll?: boolean } | null)?.preserveScroll) return
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname, hash, state])

  return null
}
