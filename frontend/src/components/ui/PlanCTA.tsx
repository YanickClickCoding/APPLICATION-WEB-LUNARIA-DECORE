import { useNavigate } from 'react-router-dom'
import type { CSSProperties, ReactNode } from 'react'
import { useAuthStore } from '@/stores/useAuthStore'

interface Props {
  /** Contenu du bouton (texte + éventuelle icône). */
  children: ReactNode
  /** Classes du bouton (mêmes variantes que les autres CTA : btn-primary, btn-gold…). */
  className?: string
  /** Style inline additionnel du bouton. */
  style?: CSSProperties
  /** Destination (par défaut le formulaire de planification client). */
  to?: string
}

/**
 * CTA « Demander un devis / Planifier un événement ».
 *
 * La planification est un espace **strictement client** : un admin n'a rien à y
 * faire (il a son back-office). Ce bouton est donc **désactivé** pour un admin —
 * il ne le renvoie plus vers l'espace client. Pour tous les autres (visiteurs,
 * clients), il navigue normalement (le garde de route gère l'inscription si
 * l'utilisateur n'est pas connecté).
 *
 * Centralisé ici pour rester cohérent : tous les CTA du site l'utilisent, on
 * n'oublie donc aucun bouton et le comportement est identique partout.
 */
export default function PlanCTA({ children, className = '', style, to = '/compte/planification' }: Props) {
  const navigate = useNavigate()
  const isAdmin = useAuthStore((s) => s.user?.role === 'ADMIN')

  return (
    <button
      type="button"
      onClick={() => navigate(to)}
      disabled={isAdmin}
      aria-disabled={isAdmin}
      className={className}
      style={isAdmin ? { ...style, opacity: 0.5, cursor: 'not-allowed' } : style}
    >
      {children}
    </button>
  )
}
