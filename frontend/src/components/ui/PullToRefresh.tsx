import { useEffect, useRef, useState } from 'react'

/**
 * « Tirer pour actualiser » sur écran tactile (téléphone, tablette).
 *
 * Pourquoi un geste maison : `html, body { overscroll-behavior: none }`
 * (index.css) supprime volontairement le rebond de page — sinon une bande vide
 * apparaît au-dessus de la navbar. Ce réglage coupe AUSSI le pull-to-refresh
 * natif de Chrome Android (et iOS n'en a pas en mode application). On garde le
 * verrou et on recrée le geste : en haut de page, tirer vers le bas puis
 * relâcher au-delà du seuil recharge la page.
 *
 * Ne se déclenche PAS :
 *  - si la page n'est pas tout en haut ;
 *  - si le doigt part d'une zone défilante qui n'est pas en haut (fil de
 *    discussion, liste…), ni d'une fenêtre (dialog), d'un tiroir ou d'un champ ;
 *  - si le défilement de la page est verrouillé (menu/panier ouverts) ;
 *  - si le geste est surtout horizontal (carrousels).
 */
const THRESHOLD = 72 // px de traction (après résistance) pour déclencher
const MAX_PULL = 110

function startsInBlockedZone(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null
  while (el && el !== document.body) {
    if (el.closest('[role="dialog"], [aria-modal="true"], input, textarea, select, [contenteditable="true"]') === el) return true
    const style = getComputedStyle(el)
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight && el.scrollTop > 0) return true
    el = el.parentElement
  }
  return false
}

export default function PullToRefresh() {
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  // Doigt posé : pas d'animation (la pastille suit le doigt) ; relâché : retour animé.
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number } | null>(null)
  const active = useRef(false)
  const pullRef = useRef(0)

  useEffect(() => {
    if (!('ontouchstart' in window)) return

    const onStart = (e: TouchEvent) => {
      active.current = false
      start.current = null
      if (e.touches.length !== 1 || refreshing) return
      if (window.scrollY > 0 || document.body.style.overflow === 'hidden') return
      if (startsInBlockedZone(e.target)) return
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    }

    const onMove = (e: TouchEvent) => {
      if (!start.current) return
      const dy = e.touches[0].clientY - start.current.y
      const dx = e.touches[0].clientX - start.current.x
      if (!active.current) {
        // Le geste doit être nettement vertical et vers le bas.
        if (Math.abs(dx) > Math.abs(dy) || dy < 8) {
          if (Math.abs(dx) > 12 || dy < -4) start.current = null
          return
        }
        active.current = true
        setDragging(true)
      }
      if (window.scrollY > 0) { start.current = null; active.current = false; pullRef.current = 0; setPull(0); return }
      // Résistance : la pastille avance moins vite que le doigt.
      const p = Math.min(MAX_PULL, Math.max(0, dy * 0.5))
      pullRef.current = p
      setPull(p)
    }

    const onEnd = () => {
      if (active.current && pullRef.current >= THRESHOLD) {
        setRefreshing(true)
        setPull(THRESHOLD)
        // Laisse le temps à l'indicateur de s'afficher avant le rechargement.
        setTimeout(() => window.location.reload(), 250)
      } else {
        setPull(0)
      }
      pullRef.current = 0
      start.current = null
      active.current = false
      setDragging(false)
    }

    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd, { passive: true })
    window.addEventListener('touchcancel', onEnd, { passive: true })
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
    }
  }, [refreshing])

  if (pull <= 0 && !refreshing) return null
  const ready = pull >= THRESHOLD
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={refreshing ? 'Actualisation…' : ready ? 'Relâchez pour actualiser' : 'Tirez pour actualiser'}
      style={{
        position: 'fixed', top: 0, left: '50%', zIndex: 2000, pointerEvents: 'none',
        transform: `translate(-50%, ${pull - 44}px)`,
        transition: dragging ? 'none' : 'transform .2s var(--ease)',
        width: 44, height: 44, borderRadius: '50%', background: 'var(--paper)',
        boxShadow: 'var(--sh-md)', border: '1px solid var(--line-2)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        opacity: Math.min(1, pull / 40),
      }}
    >
      <svg
        width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--coral)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
        style={{
          transform: refreshing ? undefined : `rotate(${(pull / THRESHOLD) * 270}deg)`,
          animation: refreshing ? 'lun-ptr-spin .8s linear infinite' : undefined,
        }}
      >
        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
        <path d="M21 3v6h-6" />
      </svg>
      <style>{'@keyframes lun-ptr-spin { to { transform: rotate(360deg) } }'}</style>
    </div>
  )
}
