import { useState, type MouseEvent } from 'react'
import Icon from '@/components/ui/Icon'
import { useFavorites } from '@/hooks/useFavorites'

interface FavoriteButtonProps {
  productId: string
  /** Classes du bouton (par défaut le style « ghost » large des fiches). */
  className?: string
  size?: number
  /** Taille des cœurs qui s'envolent (par défaut 16). */
  heartSize?: number
  /** Empêche le clic de remonter (utile quand la carte parente est cliquable). */
  stopPropagation?: boolean
}

interface Burst { id: number; dx: number; rot: number; delay: number; scale: number }

/**
 * Bouton favori avec animation « cœurs qui s'envolent » à la TikTok au moment
 * où on AJOUTE aux favoris (pas au retrait). Pas d'effet de survol : le style
 * .lun-fav-btn neutralise le hover ghost habituel.
 */
export default function FavoriteButton({ productId, className = '', size = 20, heartSize = 16, stopPropagation }: FavoriteButtonProps) {
  const { isFavorite, toggle } = useFavorites()
  const fav = isFavorite(productId)
  const [bursts, setBursts] = useState<Burst[]>([])

  const onClick = (e: MouseEvent) => {
    if (stopPropagation) e.stopPropagation()
    // On déclenche l'envol seulement quand on passe de « non-favori » à « favori ».
    if (!fav) {
      const id = Date.now()
      // 5 petits cœurs dispersés vers le haut, angles/tailles/délais variés.
      const hearts: Burst[] = Array.from({ length: 5 }, (_, i) => ({
        id: id + i,
        dx: (i - 2) * 14 + (Math.random() * 10 - 5), // étalement horizontal
        rot: Math.random() * 50 - 25,
        delay: i * 40,
        scale: 0.7 + Math.random() * 0.6,
      }))
      setBursts((b) => [...b, ...hearts])
      // Nettoyage après la fin de l'animation (900 ms + délais).
      setTimeout(() => setBursts((b) => b.filter((h) => !hearts.includes(h))), 1200)
    }
    toggle(productId)
  }

  return (
    <button
      onClick={onClick}
      className={`lun-fav-btn ${fav ? 'is-fav' : ''} ${className}`}
      aria-label={fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
      aria-pressed={fav}
      style={{ position: 'relative', overflow: 'visible' }}
    >
      <Icon name="heart" size={size} color={fav ? 'var(--coral)' : 'var(--ink)'} fill={fav ? 'var(--coral)' : 'none'} />
      {/* Cœurs qui s'envolent */}
      {bursts.map((h) => (
        <span
          key={h.id}
          aria-hidden="true"
          className="lun-fav-heart"
          style={{
            // Variables consommées par le keyframe (voir pages.css).
            ['--dx' as string]: `${h.dx}px`,
            ['--rot' as string]: `${h.rot}deg`,
            ['--scale' as string]: h.scale,
            animationDelay: `${h.delay}ms`,
          }}
        >
          <Icon name="heart" size={heartSize} color="var(--coral)" fill="var(--coral)" />
        </span>
      ))}
    </button>
  )
}
