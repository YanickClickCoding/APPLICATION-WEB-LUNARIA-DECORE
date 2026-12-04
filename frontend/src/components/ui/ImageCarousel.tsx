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

  // ── Boucle INFINIE sans « rembobinage » ──
  // La piste contient [copie de la dernière, ...images, copie de la première].
  // `pos` est la position dans la piste (1 = 1re vraie image). Après la dernière
  // image, on glisse VERS L'AVANT sur la copie de la première, puis on se
  // replace instantanément (sans transition) sur la vraie première : l'œil voit
  // un défilement continu, jamais la liste qui repart en arrière depuis le début.
  const loop = count > 1
  const slides = loop ? [images[count - 1], ...images, images[0]] : images
  const total = slides.length
  const [pos, setPos] = useState(loop ? 1 : 0)
  const [animate, setAnimate] = useState(true)
  const DURATION = 700

  // Index réel (0..count-1) affiché, pour les puces et le texte alternatif.
  const realIndex = loop ? (pos - 1 + count) % count : 0

  // Si la liste d'images change (chargement des données), on repart proprement.
  useEffect(() => { setAnimate(false); setPos(loop ? 1 : 0) }, [count, loop])

  // Arrivé sur une copie : saut invisible vers la vraie image correspondante,
  // une fois la glissade terminée. Minuterie plutôt que `transitionend` : ce
  // dernier ne se déclenche pas sans animation (reduce-motion) ni dans un onglet
  // en arrière-plan, ce qui aurait bloqué le carrousel sur une copie.
  useEffect(() => {
    if (!loop || (pos !== 0 && pos !== count + 1)) return
    const t = setTimeout(() => {
      setAnimate(false)
      setPos(pos === 0 ? count : 1)
    }, reduce ? 0 : DURATION)
    return () => clearTimeout(t)
  }, [pos, loop, count, reduce])

  // Réactive la transition au rendu suivant le saut (double rAF : laisse le
  // navigateur peindre la position « sans transition » d'abord).
  useEffect(() => {
    if (animate) return
    let r2 = 0
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setAnimate(true)) })
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2) }
  }, [animate])

  // Déplacement borné aux copies (clics rapides : jamais au-delà).
  const step = useCallback(
    (dir: number) => {
      if (!loop) return
      setAnimate(true)
      setPos((p) => Math.min(count + 1, Math.max(0, p + dir)))
    },
    [loop, count],
  )

  const go = useCallback(
    (dir: number) => {
      step(dir)
      pauseThenResume() // clic flèche : on avance ET on programme la reprise auto
    },
    [step, pauseThenResume],
  )

  // Auto-défilement : on N'annule PLUS en reduce-motion (seule la transition
  // CSS est désactivée plus bas), pour que le défilement reste perceptible.
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  useEffect(() => {
    if (count < 2) return
    const id = setInterval(() => {
      if (!pausedRef.current) step(1)
    }, interval)
    return () => clearInterval(id)
  }, [count, interval, step])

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
          width: `${total * 100}%`,
          transform: `translateX(-${pos * (100 / total)}%)`,
          transition: reduce || !animate ? 'none' : `transform ${DURATION}ms cubic-bezier(.4,0,.2,1)`,
        }}
      >
        {slides.map((src, i) => (
          <img
            key={i}
            src={src}
            alt={i === pos ? alt : ''}
            aria-hidden={i !== pos}
            loading={i <= 1 ? 'eager' : 'lazy'}
            style={{
              width: `${100 / total}%`,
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
                onClick={() => { setAnimate(true); setPos(i + 1); pauseThenResume() }}
                style={{
                  width: i === realIndex ? 22 : 9,
                  height: 9,
                  borderRadius: 999,
                  border: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  background: i === realIndex ? 'var(--gold-bright)' : '#fff',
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
