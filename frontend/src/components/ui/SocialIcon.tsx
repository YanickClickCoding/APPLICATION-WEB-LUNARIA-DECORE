import type { CSSProperties } from 'react'

/**
 * Icônes réseaux sociaux au TRAIT (outline), style épuré — dessinées au trait
 * fin, sans fond. Chaque réseau peut nécessiter plusieurs sous-tracés (ex.
 * Instagram = cadre + objectif + point), d'où ce composant dédié plutôt que la
 * banque Icon mono-path.
 */
export type SocialName = 'instagram' | 'facebook' | 'tiktok' | 'whatsapp'

interface Props {
  name: SocialName
  size?: number
  sw?: number
  color?: string
  style?: CSSProperties
  className?: string
}

export default function SocialIcon({ name, size = 22, sw = 1.6, color = 'currentColor', style, className }: Props) {
  const common = {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: color, strokeWidth: sw, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
    className, style: { flexShrink: 0, ...style },
  }
  switch (name) {
    case 'instagram':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17" cy="7" r="1" fill={color} stroke="none" />
        </svg>
      )
    case 'facebook':
      return (
        <svg {...common}>
          <path d="M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V9H6.5v3H9v9h3v-9h2.5l.5-3H12V6.8c0-.5.3-.8.8-.8H15V3z" />
        </svg>
      )
    case 'tiktok':
      return (
        <svg {...common}>
          <path d="M14 4v9.5a3.5 3.5 0 1 1-3.5-3.5" />
          <path d="M14 4c.4 2.2 2 3.8 4.2 4" />
        </svg>
      )
    case 'whatsapp':
      return (
        <svg {...common}>
          <path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3z" />
          <path d="M9 8.5c.2 0 .4.1.5.4l.6 1.4c.1.2 0 .4-.1.5l-.5.5c-.1.2-.2.3 0 .5.5.9 1.3 1.6 2.3 2 .2.1.3.1.5-.1l.5-.6c.1-.2.3-.2.5-.1l1.4.7c.2.1.3.3.3.5 0 1-.8 1.7-1.7 1.7-2.7 0-5.9-3.2-5.9-5.9 0-.9.6-1.7 1.4-1.9z" />
        </svg>
      )
  }
}
