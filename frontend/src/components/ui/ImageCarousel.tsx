import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

interface ImageCarouselProps {
  images: string[]
  /** Intervalle entre deux images, en ms (défaut 4 s). */
  interval?: number
  className?: string
  alt?: string
}

/** Carrousel d'images en crossfade automatique (réalisations qui défilent). */
export default function ImageCarousel({ images, interval = 4000, className, alt = '' }: ImageCarouselProps) {
  const [index, setIndex] = useState(0)
  const reduce = useReducedMotion()

  useEffect(() => {
    if (images.length < 2 || reduce) return
    const id = setInterval(() => setIndex((i) => (i + 1) % images.length), interval)
    return () => clearInterval(id)
  }, [images.length, interval, reduce])

  return (
    <div className={className} style={{ position: 'relative' }}>
      <AnimatePresence mode="sync">
        <motion.img
          key={images[index]}
          src={images[index]}
          alt={alt}
          initial={reduce ? undefined : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduce ? undefined : { opacity: 0 }}
          transition={{ duration: 0.9, ease: 'easeInOut' }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </AnimatePresence>

      {/* Puces indicatrices */}
      {images.length > 1 && (
        <div style={{ position: 'absolute', bottom: 14, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 8, zIndex: 2 }}>
          {images.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Voir la réalisation ${i + 1}`}
              onClick={() => setIndex(i)}
              style={{
                width: i === index ? 22 : 8, height: 8, borderRadius: 999, border: 'none', cursor: 'pointer', padding: 0,
                background: i === index ? 'var(--gold-bright)' : 'rgba(255,255,255,.55)',
                transition: 'width .3s var(--ease), background .3s var(--ease)',
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}
