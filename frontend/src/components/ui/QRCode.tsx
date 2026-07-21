import { useEffect, useState } from 'react'
import QR from 'qrcode'

interface Props {
  /** Valeur encodée (ici l'URL de confirmation cash). */
  value: string
  size?: number
}

/**
 * QR code rendu en image (data-URL) via la lib `qrcode`. Aucune dépendance
 * réseau : le code est généré côté client.
 */
export default function QRCode({ value, size = 200 }: Props) {
  const [src, setSrc] = useState('')

  useEffect(() => {
    let alive = true
    QR.toDataURL(value, { width: size, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => { if (alive) setSrc(url) })
      .catch(() => { if (alive) setSrc('') })
    return () => { alive = false }
  }, [value, size])

  if (!src) return <div style={{ width: size, height: size, background: 'var(--ivory-2)', borderRadius: 8 }} aria-hidden />
  return <img src={src} alt="QR code de paiement" width={size} height={size} style={{ display: 'block', borderRadius: 8 }} />
}
