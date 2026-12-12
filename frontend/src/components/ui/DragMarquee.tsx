import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

interface Props {
  /** Contenu d'UN tour (il est dupliqué pour une boucle sans couture). */
  children: ReactNode
  /** Duplicata du contenu (aria-hidden, non focusable) fourni par l'appelant. */
  duplicate: ReactNode
  /** Sens inverse (de gauche à droite). */
  reverse?: boolean
  /** Durée d'un tour complet, en secondes. */
  duration: number
  className?: string
  trackClassName?: string
}

/**
 * Bande qui défile en boucle ET qu'on peut faire glisser (souris ou doigt)
 * dans les deux sens pour revoir les éléments déjà passés. Le défilement
 * reprend tout seul au lâcher ; il s'arrête au survol. Un glissement
 * n'ouvre pas le lien sous le curseur. Mouvement réduit demandé par le
 * système : pas de défilement auto, le glisser reste possible.
 */
export default function DragMarquee({ children, duplicate, reverse, duration, className, trackClassName }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const offset = useRef(0)
  const hover = useRef(false)
  const drag = useRef({ down: false, id: -1, startX: 0, startY: 0, startOffset: 0, moved: false, captured: false })

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const half = track.scrollWidth / 2
      if (half > 0) {
        if (!reduced && !hover.current && !drag.current.down) {
          offset.current += (reverse ? 1 : -1) * (half / duration) * dt
        }
        // Garde l'offset dans ]-half, 0] : la boucle ne se voit pas.
        offset.current = ((offset.current % half) - half) % half
        track.style.transform = `translate3d(${offset.current}px,0,0)`
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [reverse, duration])

  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    drag.current = { down: true, id: e.pointerId, startX: e.clientX, startY: e.clientY, startOffset: offset.current, moved: false, captured: false }
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d.down || e.pointerId !== d.id) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (!d.moved) {
      // Au doigt, un geste plutôt vertical reste un défilement de la page.
      if (e.pointerType !== 'mouse' && Math.abs(dy) > Math.abs(dx)) { d.down = false; return }
      if (Math.abs(dx) < 6) return
      d.moved = true
      // Capture seulement une fois le glisser commencé : un simple clic
      // atteint toujours le lien.
      wrapRef.current?.setPointerCapture(e.pointerId)
      d.captured = true
    }
    offset.current = d.startOffset + dx
  }
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current
    if (e.pointerId !== d.id) return
    if (d.captured) wrapRef.current?.releasePointerCapture(e.pointerId)
    d.down = false
  }
  // Après un glisser, le clic qui suit n'ouvre pas la catégorie.
  const onClickCapture = (e: React.MouseEvent) => {
    if (drag.current.moved) {
      e.preventDefault()
      e.stopPropagation()
      drag.current.moved = false
    }
  }

  return (
    <div ref={wrapRef} className={className}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') hover.current = true }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') hover.current = false }}
      onFocus={() => { hover.current = true }} onBlur={() => { hover.current = false }}
      onClickCapture={onClickCapture}
      style={{ touchAction: 'pan-y', cursor: 'grab' }}>
      <div ref={trackRef} className={trackClassName} style={{ display: 'flex', width: 'max-content', willChange: 'transform' }}>
        {children}
        {duplicate}
      </div>
    </div>
  )
}
