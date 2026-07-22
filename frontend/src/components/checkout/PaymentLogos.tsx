/**
 * Moyens de paiement acceptés (via l'agrégateur KKiaPay), présentés en pastilles
 * rondes colorées aux couleurs de chaque marque — logos recréés en texte/CSS (pas
 * d'images externes) : toujours nets, sans dépendance réseau.
 *
 * On montre l'éventail des wallets proposés par KKiaPay : MTN MoMo, Moov Money,
 * Celtiis Cash, Orange Money, Mixx, Airtel Money, Wave.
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
  const txt = (fontSize: number, color: string, weight = 800, extra: React.CSSProperties = {}) => ({
    fontFamily: 'var(--sans)', fontWeight: weight, fontSize, color,
    lineHeight: 1, textAlign: 'center' as const, ...extra,
  })

  const coins = (
    <div
      style={{
        // @ts-expect-error custom property
        '--coin': `${coin}px`,
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: size === 'sm' ? 8 : 10,
      }}
    >
      {/* MTN MoMo — jaune */}
      <Coin label="MTN Mobile Money" bg="#ffcc00">
        <span style={txt(coin * 0.26, '#1a1a1a', 900, { letterSpacing: '-.3px' })}>MoMo</span>
      </Coin>

      {/* Moov Money — bleu Moov */}
      <Coin label="Moov Money" bg="#0a4ea2">
        <span style={txt(coin * 0.22, '#fff', 800)}>Moov</span>
      </Coin>

      {/* Celtiis Cash — bleu ciel */}
      <Coin label="Celtiis Cash" bg="#00a0e3">
        <span style={txt(coin * 0.2, '#fff', 800)}>Celtiis</span>
      </Coin>

      {/* Orange Money — noir + accent orange */}
      <Coin label="Orange Money" bg="#111">
        <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1 }}>
          <span style={{ width: coin * 0.3, height: coin * 0.14, background: '#ff7900', borderRadius: 2, marginBottom: 2 }} />
          <span style={txt(coin * 0.17, '#fff', 800)}>Money</span>
        </span>
      </Coin>

      {/* Mixx (by Yas) — vert */}
      <Coin label="Mixx by Yas" bg="#00875a">
        <span style={txt(coin * 0.24, '#fff', 900, { fontStyle: 'italic' })}>Mixx</span>
      </Coin>

      {/* Airtel Money — rouge */}
      <Coin label="Airtel Money" bg="#e40000">
        <span style={txt(coin * 0.22, '#fff', 800)}>airtel</span>
      </Coin>

      {/* Wave — bleu Wave */}
      <Coin label="Wave" bg="#1dc4ff">
        <span style={txt(coin * 0.24, '#0a2540', 900)}>Wave</span>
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
