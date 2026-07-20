import { useCallback, useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

interface ImageCarouselProps {
  images: string[]
  /** Intervalle entre deux images, en ms (défaut 3,5 s). */
  interval?: number
  className?: string
  alt?: string
  /** Cadrage des images : 'cover' remplit (rogne), 'contain' montre l'image
   *  entière (bandes possibles). Défaut 'cover'. */
  fit?: 'cover' | 'contain'
  /** Couleur de fond derrière l'image (utile avec 'contain'). */
  bg?: string
}

/**
 * Carrousel d'images à défilement horizontal VISIBLE (les images glissent).
 * - Auto-défilement même quand « réduire les animations » est activé : dans ce
 *   cas on saute d'une image à l'autre sans transition, mais ça défile quand
 *   même (avant, reduce-motion coupait tout → sur mobile on ne voyait rien).
 * - Flèches + puces cliquables ; pause au survol/toucher.
 */
export default function ImageCarousel({
  images,
  interval = 3500,
  className,
  alt = '',
  fit = 'cover',
  bg = 'transparent',
}: ImageCarouselProps) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const reduce = useReducedMotion()
  const count = images.length

  // Pause TEMPORAIRE après une interaction : l'auto-défilement REPREND tout seul
  // quelques secondes plus tard (sinon un simple survol/toucher le figeait
  // définitivement → « pas persistant »).
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pauseThenResume = useCallback(() => {
    setPaused(true)
    if (resumeTimer.current) clearTimeout(resumeTimer.current)
    resumeTimer.current = setTimeout(() => setPaused(false), 5000)
  }, [])

  const go = useCallback(
    (dir: number) => {
      setIndex((i) => (i + dir + count) % count)
      pauseThenResume() // clic flèche : on avance ET on programme la reprise auto
    },
    [count, pauseThenResume],
  )

  // Auto-défilement : on N'annule PLUS en reduce-motion (seule la transition
  // CSS est désactivée plus bas), pour que le défilement reste perceptible.
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  useEffect(() => {
    if (count < 2) return
    const id = setInterval(() => {
      if (!pausedRef.current) setIndex((i) => (i + 1) % count)
    }, interval)
    return () => clearInterval(id)
  }, [count, interval])

  // Nettoyage du timer de reprise au démontage.
  useEffect(() => () => { if (resumeTimer.current) clearTimeout(resumeTimer.current) }, [])

  return (
    <div
      className={className}
      style={{ position: 'relative', overflow: 'hidden', background: bg }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Piste : toutes les images côte à côte, on translate horizontalement. */}
      <div
        style={{
          display: 'flex',
          height: '100%',
          width: `${count * 100}%`,
          transform: `translateX(-${index * (100 / count)}%)`,
          transition: reduce ? 'none' : 'transform .7s cubic-bezier(.4,0,.2,1)',
        }}
      >
        {images.map((src, i) => (
          <img
            key={i}
            src={src}
            alt={i === index ? alt : ''}
            loading={i === 0 ? 'eager' : 'lazy'}
            style={{
              width: `${100 / count}%`,
              height: '100%',
              objectFit: fit,
              flexShrink: 0,
              display: 'block',
            }}
          />
        ))}
      </div>

      {count > 1 && (
        <>
          {/* Flèches : apparaissent (pleine opacité) au survol du carrousel. */}
          <button
            type="button"
            aria-label="Réalisation précédente"
            onClick={() => go(-1)}
            style={arrowStyle('left', paused)}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Réalisation suivante"
            onClick={() => go(1)}
            style={arrowStyle('right', paused)}
          >
            ›
          </button>

          {/* Puces indicatrices — ombre portée pour rester visibles même sur
              une image claire. */}
          <div
            style={{
              position: 'absolute',
              bottom: 14,
              left: 0,
              right: 0,
              display: 'flex',
              justifyContent: 'center',
              gap: 8,
              zIndex: 5,
            }}
          >
            {images.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Voir la réalisation ${i + 1}`}
                onClick={() => { setIndex(i); pauseThenResume() }}
                style={{
                  width: i === index ? 22 : 9,
                  height: 9,
                  borderRadius: 999,
                  border: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  background: i === index ? 'var(--gold-bright)' : '#fff',
                  boxShadow: '0 1px 3px rgba(0,0,0,.5)',
                  transition: 'width .3s var(--ease), background .3s var(--ease)',
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** Style commun des flèches gauche/droite. `visible` = survol du carrousel
 *  (desktop) : les flèches passent en pleine opacité ; sinon elles restent
 *  discrètes mais toujours cliquables (utile au tactile). */
function arrowStyle(side: 'left' | 'right', visible: boolean): React.CSSProperties {
  return {
    position: 'absolute',
    top: '50%',
    [side]: 12,
    transform: 'translateY(-50%)',
    width: 40,
    height: 40,
    borderRadius: '50%',
    border: 'none',
    cursor: 'pointer',
    zIndex: 5,
    pointerEvents: 'auto',
    background: 'rgba(0,0,0,.45)',
    color: '#fff',
    fontSize: 24,
    lineHeight: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backdropFilter: 'blur(4px)',
    WebkitBackdropFilter: 'blur(4px)',
    opacity: visible ? 1 : 0.55,
    transition: 'opacity .2s ease',
  }
}
