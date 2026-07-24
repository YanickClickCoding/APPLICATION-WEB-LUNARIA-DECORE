/**
 * Moyens de paiement acceptés (via l'agrégateur KKiaPay), affichés avec les
 * VRAIS logos officiels — téléchargés depuis les ressources publiques des
 * marques (kkiapay.me pour Visa/Mastercard/MoMo/Moov, Wikimedia pour
 * Orange/Airtel, sites officiels pour Celtiis/Mixx/Wave), copiés dans
 * /public/paiement. Aucun logo redessiné à la main.
 *
 * Rendu : pastilles blanches arrondies à liseré fin, comme sur le site KKiaPay.
 */

interface Props {
  /** Taille des pastilles. */
  size?: 'md' | 'sm'
  /** Affiche l'en-tête « Paiement 100 % sécurisé » (icône cadenas SVG) + le cadre. */
  framed?: boolean
}

const METHODS: { src: string; alt: string }[] = [
  { src: '/paiement/visa.svg', alt: 'Visa' },
  { src: '/paiement/master.svg', alt: 'Mastercard' },
  { src: '/paiement/momo.svg', alt: 'MTN Mobile Money' },
  { src: '/paiement/moov-africa.svg', alt: 'Moov Money' },
  { src: '/paiement/celtiis.svg', alt: 'Celtiis Cash' },
  { src: '/paiement/orange.svg', alt: 'Orange Money' },
  { src: '/paiement/mixx.svg', alt: 'Mixx by Yas' },
  { src: '/paiement/airtel.svg', alt: 'Airtel Money' },
  { src: '/paiement/wave.png', alt: 'Wave' },
]

export default function PaymentLogos({ size = 'md', framed = false }: Props) {
  const pillH = size === 'sm' ? 32 : 40
  const logoH = size === 'sm' ? 16 : 20

  const pills = (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: size === 'sm' ? 6 : 10 }}>
      {METHODS.map((m) => (
        <span
          key={m.alt}
          title={m.alt}
          style={{
            background: '#fff', border: '1px solid var(--line)', borderRadius: 8,
            height: pillH, padding: size === 'sm' ? '0 10px' : '0 14px',
            display: 'inline-flex', alignItems: 'center', flexShrink: 0,
          }}
        >
          <img src={m.src} alt={m.alt} loading="lazy" style={{ height: logoH, width: 'auto', display: 'block' }} />
        </span>
      ))}
    </div>
  )

  if (!framed) return pills

  return (
    <div style={{ border: '1px solid var(--line-2)', borderRadius: 16, padding: '14px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 12 }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>Paiement 100 % sécurisé</span>
      </div>
      {pills}
    </div>
  )
}
