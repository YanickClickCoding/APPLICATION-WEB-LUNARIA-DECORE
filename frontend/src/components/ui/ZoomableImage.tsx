import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as RPointerEvent } from 'react'

const MIN = 1
const MAX = 5
const STEP = 2.5 // zoom du double-clic / double-tap

interface Props {
  src: string
  alt: string
  style?: CSSProperties
}

/**
 * Image de visionneuse zoomable : SEULE l'image grossit, pas la page.
 *  - mobile : pincer à deux doigts, double-tap, glisser pour se déplacer ;
 *  - ordinateur : molette (vers le curseur), double-clic, glisser, boutons + / −.
 * `touch-action: none` empêche le navigateur de zoomer toute la page pendant
 * le geste. Le zoom revient à 100 % à chaque changement d'image.
 * Les clics sur l'image ne remontent pas (la visionneuse ne se ferme pas).
 */
export default function ZoomableImage({ src, alt, style }: Props) {
  const [scale, setScale] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const imgRef = useRef<HTMLImageElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef({ dist: 0, scale: 1, lastX: 0, lastY: 0, moved: false, lastTap: 0 })

  useEffect(() => { setScale(1); setPos({ x: 0, y: 0 }) }, [src])

  // Garde l'image dans le cadre : pas de déplacement au-delà de ses bords.
  const clamp = (x: number, y: number, s: number) => {
    const el = imgRef.current
    if (!el || s <= 1) return { x: 0, y: 0 }
    const mx = (el.offsetWidth * (s - 1)) / 2
    const my = (el.offsetHeight * (s - 1)) / 2
    return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) }
  }

  /** Zoome vers un point de l'écran (cx, cy) : ce point reste sous le doigt / curseur. */
  const zoomTo = (next: number, cx?: number, cy?: number) => {
    const s = Math.max(MIN, Math.min(MAX, next))
    const el = imgRef.current
    setPos((p) => {
      if (!el || cx === undefined || cy === undefined) return clamp(p.x * (s / scale), p.y * (s / scale), s)
      const r = el.getBoundingClientRect()
      // Décalage du point visé par rapport au centre de l'image affichée.
      const dx = cx - (r.left + r.width / 2)
      const dy = cy - (r.top + r.height / 2)
      const k = s / scale
      return clamp(p.x - dx * (k - 1), p.y - dy * (k - 1), s)
    })
    setScale(s)
  }

  // Molette : écouteur natif non passif pour bloquer le défilement / zoom de page.
  useEffect(() => {
    const el = imgRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomTo(scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  const onDown = (e: RPointerEvent<HTMLImageElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    g.moved = false
    g.lastX = e.clientX
    g.lastY = e.clientY
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      g.dist = Math.hypot(a.x - b.x, a.y - b.y)
      g.scale = scale
    }
  }

  const onMove = (e: RPointerEvent<HTMLImageElement>) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (g.dist > 0) zoomTo(g.scale * (d / g.dist), (a.x + b.x) / 2, (a.y + b.y) / 2)
      g.moved = true
    } else if (scale > 1) {
      const dx = e.clientX - g.lastX
      const dy = e.clientY - g.lastY
      if (Math.abs(dx) + Math.abs(dy) > 2) g.moved = true
      setPos((p) => clamp(p.x + dx, p.y + dy, scale))
      g.lastX = e.clientX
      g.lastY = e.clientY
    }
  }

  const onUp = (e: RPointerEvent<HTMLImageElement>) => {
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (pointers.current.size === 1) {
      // Fin du pincement : on reprend le glisser depuis le doigt restant.
      const [p] = [...pointers.current.values()]
      g.lastX = p.x
      g.lastY = p.y
      return
    }
    if (g.moved || e.pointerType === 'mouse') return
    // Double-tap tactile (le double-clic souris passe par onDoubleClick).
    const now = Date.now()
    if (now - g.lastTap < 300) {
      if (scale > 1) zoomTo(1)
      else zoomTo(STEP, e.clientX, e.clientY)
      g.lastTap = 0
    } else g.lastTap = now
  }

  const btn: CSSProperties = { width: 38, height: 38, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,.14)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 600 }

  return (
    <>
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        decoding="async"
        draggable={false}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => { e.stopPropagation(); if (scale > 1) zoomTo(1); else zoomTo(STEP, e.clientX, e.clientY) }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        style={{
          ...style,
          touchAction: 'none',
          userSelect: 'none',
          transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale})`,
          transition: pointers.current.size ? 'none' : 'transform .18s ease',
          cursor: scale > 1 ? 'grab' : 'zoom-in',
          position: 'relative',
          zIndex: scale > 1 ? 1 : undefined,
        }}
      />
      <div onClick={(e) => e.stopPropagation()}
        style={{ position: 'absolute', bottom: 20, right: 20, display: 'flex', gap: 8, zIndex: 2 }}>
        <button type="button" style={btn} aria-label="Dézoomer" disabled={scale <= MIN} onClick={() => zoomTo(scale / 1.5)}>−</button>
        <button type="button" style={btn} aria-label="Zoomer" disabled={scale >= MAX} onClick={() => zoomTo(scale * 1.5)}>+</button>
        {scale > 1 && (
          <button type="button" style={{ ...btn, width: 'auto', padding: '0 14px', borderRadius: 999, fontSize: 13 }} onClick={() => zoomTo(1)}>
            100 %
          </button>
        )}
      </div>
    </>
  )
}
