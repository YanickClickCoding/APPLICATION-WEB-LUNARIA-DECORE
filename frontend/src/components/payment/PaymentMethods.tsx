/**
 * Bandeau des moyens de paiement acceptés (via l'agrégateur KKiaPay).
 *
 * Logos dessinés en SVG inline (pas d'images externes) : ils s'affichent
 * toujours, sans dépendance réseau ni risque de lien cassé. On montre TOUS les
 * moyens réellement disponibles pour que le client ne croie pas qu'on n'accepte
 * que MoMo/Moov et renonce à payer : MTN MoMo, Moov Money, Celtiis Cash et carte
 * bancaire (Visa / Mastercard).
 */

function Badge({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span
      aria-label={label}
      title={label}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        height: 30, minWidth: 46, padding: '0 8px',
        background: '#fff', border: '1px solid var(--line-2)', borderRadius: 7,
        boxShadow: '0 1px 2px rgba(20,10,16,.05)',
      }}
    >
      {children}
    </span>
  )
}

/** Logo « texte de marque » compact, aux couleurs officielles. */
function Wordmark({ text, color, bg }: { text: string; color: string; bg?: string }) {
  return (
    <span style={{
      fontFamily: 'var(--sans)', fontWeight: 800, fontSize: 11, letterSpacing: '.2px',
      color, background: bg, padding: bg ? '2px 5px' : 0, borderRadius: 4, lineHeight: 1,
    }}>{text}</span>
  )
}

interface Props {
  /** Taille du titre au-dessus (optionnel). */
  label?: string
  /** Alignement du contenu. */
  align?: 'center' | 'flex-start'
  style?: React.CSSProperties
}

export default function PaymentMethods({ label = 'Paiement 100 % sécurisé', align = 'center', style }: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: align, gap: 8, ...style }}>
      {label && (
        <span style={{ fontSize: 11.5, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {/* petit cadenas */}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          {label}
        </span>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: align === 'center' ? 'center' : 'flex-start', gap: 8 }}>
        {/* MTN MoMo — jaune officiel */}
        <Badge label="MTN Mobile Money">
          <Wordmark text="MTN" color="#1a1a1a" bg="#ffcc00" />
        </Badge>
        {/* Moov Money — bleu/orange */}
        <Badge label="Moov Money">
          <Wordmark text="moov" color="#fff" bg="#0a3d91" />
        </Badge>
        {/* Celtiis Cash */}
        <Badge label="Celtiis Cash">
          <Wordmark text="Celtiis" color="#0aa66e" />
        </Badge>
        {/* Visa */}
        <Badge label="Carte Visa">
          <span style={{ fontFamily: 'var(--sans)', fontStyle: 'italic', fontWeight: 800, fontSize: 13, color: '#1a1f71', letterSpacing: '.3px' }}>VISA</span>
        </Badge>
        {/* Mastercard — deux disques entrelacés */}
        <Badge label="Carte Mastercard">
          <svg width="30" height="19" viewBox="0 0 30 19" aria-hidden="true">
            <circle cx="11.5" cy="9.5" r="7" fill="#eb001b" />
            <circle cx="18.5" cy="9.5" r="7" fill="#f79e1b" />
            <path d="M15 4.2a7 7 0 0 0 0 10.6 7 7 0 0 0 0-10.6z" fill="#ff5f00" />
          </svg>
        </Badge>
      </div>
    </div>
  )
}
