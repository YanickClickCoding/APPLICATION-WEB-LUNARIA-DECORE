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
  /**
   * Contexte de pré-remplissage du formulaire de planification :
   * - `service` : nom de la prestation consultée (ex. « Décoration mariage champêtre »)
   * - `produit` : nom du produit consulté (décoration sur mesure autour d'un produit)
   * Ces infos sont passées en query params et consommées par PlanningPage
   * (ouverture auto du formulaire + description pré-remplie + type déduit).
   */
  prefill?: { service?: string; produit?: string }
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
 * Vers la planification, on ajoute toujours `?nouveau=1` pour que le formulaire
 * s'ouvre immédiatement (le client vient de cliquer « Réserver / Demander un
 * devis », il ne doit pas retomber sur une simple liste).
 *
 * Centralisé ici pour rester cohérent : tous les CTA du site l'utilisent, on
 * n'oublie donc aucun bouton et le comportement est identique partout.
 */
export default function PlanCTA({ children, className = '', style, to = '/compte/planification', prefill }: Props) {
  const navigate = useNavigate()
  const isAdmin = useAuthStore((s) => s.user?.role === 'ADMIN')

  const go = () => {
    // Seule la destination « planification » reçoit l'ouverture auto + le contexte.
    if (to === '/compte/planification') {
      const params = new URLSearchParams({ nouveau: '1' })
      if (prefill?.service) params.set('service', prefill.service)
      if (prefill?.produit) params.set('produit', prefill.produit)
      navigate(`${to}?${params.toString()}`)
    } else {
      navigate(to)
    }
  }

  return (
    <button
      type="button"
      onClick={go}
      disabled={isAdmin}
      aria-disabled={isAdmin}
      className={className}
      style={isAdmin ? { ...style, opacity: 0.5, cursor: 'not-allowed' } : style}
    >
      {children}
    </button>
  )
}
