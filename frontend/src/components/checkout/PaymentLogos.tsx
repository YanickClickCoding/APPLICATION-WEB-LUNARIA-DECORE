/**
 * Logos des moyens de paiement recréés en SVG/CSS (pas d'images de marque
 * externes). Rendu léger, net à toute taille, cohérent avec la charte.
 * Chaque logo est une pastille aux couleurs officielles de l'opérateur.
 */

const chip: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 7,
  padding: '7px 12px',
  borderRadius: 10,
  border: '1px solid var(--line)',
  background: '#fff',
  boxShadow: '0 1px 2px rgba(0,0,0,.04)',
  fontSize: 12.5,
  fontWeight: 700,
  whiteSpace: 'nowrap',
}

function MtnMomo() {
  return (
    <span style={{ ...chip, background: '#FFCC00', border: '1px solid #E6B800', color: '#1a1a1a' }}>
      <span style={{ background: '#004F9F', color: '#fff', borderRadius: 5, padding: '1px 5px', fontSize: 11, fontWeight: 800, letterSpacing: '.02em' }}>MTN</span>
      MoMo
    </span>
  )
}

function MoovMoney() {
  return (
    <span style={{ ...chip, background: '#FF6600', border: '1px solid #E65C00', color: '#fff' }}>
      <span style={{ fontWeight: 800 }}>Moov</span>
      <span style={{ fontWeight: 600, opacity: 0.95 }}>Money</span>
    </span>
  )
}

function Visa() {
  return (
    <span style={{ ...chip, color: '#1A1F71', fontStyle: 'italic', fontWeight: 800, letterSpacing: '.02em', fontSize: 14 }}>
      VISA
    </span>
  )
}

function Mastercard() {
  return (
    <span style={{ ...chip, gap: 0, paddingLeft: 12, paddingRight: 14 }}>
      <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', height: 18, width: 30 }}>
        <span style={{ position: 'absolute', left: 0, width: 18, height: 18, borderRadius: '50%', background: '#EB001B' }} />
        <span style={{ position: 'absolute', left: 12, width: 18, height: 18, borderRadius: '50%', background: '#F79E1B', mixBlendMode: 'multiply' }} />
      </span>
      <span style={{ marginLeft: 4, color: '#1a1a1a', fontSize: 12 }}>Mastercard</span>
    </span>
  )
}

interface Props {
  /** Taille compacte pour les zones étroites (récap). */
  size?: 'md' | 'sm'
}

export default function PaymentLogos({ size = 'md' }: Props) {
  const scale = size === 'sm' ? 0.9 : 1
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', transform: scale !== 1 ? `scale(${scale})` : undefined, transformOrigin: 'left center' }}>
      <MtnMomo />
      <MoovMoney />
      <Visa />
      <Mastercard />
    </div>
  )
}
