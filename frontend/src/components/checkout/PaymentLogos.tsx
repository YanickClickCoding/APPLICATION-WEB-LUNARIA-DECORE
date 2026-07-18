/**
 * Moyens de paiement acceptés (via l'agrégateur KKiaPay), présentés en pastilles
 * rondes colorées aux couleurs de chaque marque — logos recréés en SVG/CSS (pas
 * d'images externes) : toujours nets, sans dépendance réseau.
 *
 * On montre TOUS les moyens réellement disponibles (MTN MoMo, Moov Money,
 * Visa, Mastercard) pour que le client ne croie pas qu'on n'accepte que
 * MoMo/Moov et renonce à payer.
 */

interface Props {
  /** Taille des pastilles. */
  size?: 'md' | 'sm'
  /** Affiche l'en-tête « Paiement 100 % sécurisé » (icône cadenas SVG) + le cadre. */
  framed?: boolean
}

/** Une pastille ronde de marque. */
function Coin({ label, bg, children }: { label: string; bg: string; children: React.ReactNode }) {
  return (
    <span
      aria-label={label}
      title={label}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: 'var(--coin)', height: 'var(--coin)', borderRadius: '50%',
        background: bg, flexShrink: 0, overflow: 'hidden',
        boxShadow: '0 1px 3px rgba(20,10,16,.12)',
      }}
    >
      {children}
    </span>
  )
}

export default function PaymentLogos({ size = 'md', framed = false }: Props) {
  const coin = size === 'sm' ? 34 : 44

  const coins = (
    <div
      style={{
        // @ts-expect-error custom property
        '--coin': `${coin}px`,
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: size === 'sm' ? 8 : 10,
      }}
    >
      {/* MTN — jaune, texte noir */}
      <Coin label="MTN Mobile Money" bg="#ffcc00">
        <span style={{ fontFamily: 'var(--sans)', fontWeight: 900, fontSize: coin * 0.3, color: '#1a1a1a', letterSpacing: '-.5px' }}>MTN</span>
      </Coin>
      {/* Moov Money — orange */}
      <Coin label="Moov Money" bg="#f26522">
        <span style={{ fontFamily: 'var(--sans)', fontWeight: 800, fontSize: coin * 0.22, color: '#fff', textAlign: 'center', lineHeight: 1 }}>Moov</span>
      </Coin>
      {/* Visa — bleu marine */}
      <Coin label="Carte Visa" bg="#1a1f71">
        <span style={{ fontFamily: 'var(--sans)', fontStyle: 'italic', fontWeight: 800, fontSize: coin * 0.26, color: '#fff', letterSpacing: '.3px' }}>VISA</span>
      </Coin>
      {/* Mastercard — deux disques */}
      <Coin label="Carte Mastercard" bg="#0a0a12">
        <span style={{ position: 'relative', display: 'inline-flex', width: coin * 0.6, height: coin * 0.38 }}>
          <span style={{ position: 'absolute', left: 0, width: coin * 0.38, height: coin * 0.38, borderRadius: '50%', background: '#eb001b' }} />
          <span style={{ position: 'absolute', right: 0, width: coin * 0.38, height: coin * 0.38, borderRadius: '50%', background: '#f79e1b', mixBlendMode: 'screen' }} />
        </span>
      </Coin>
    </div>
  )

  if (!framed) return coins

  return (
    <div style={{ border: '1px solid var(--line-2)', borderRadius: 16, padding: '14px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 12 }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>Paiement 100 % sécurisé</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center' }}>{coins}</div>
    </div>
  )
}
