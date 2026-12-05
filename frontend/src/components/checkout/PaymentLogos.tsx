/**
 * Moyens de paiement acceptés (via l'agrégateur KKiaPay), affichés avec les
 * VRAIS logos officiels — téléchargés depuis les ressources publiques des
 * marques (kkiapay.me pour Visa/Mastercard/MoMo/Moov, Wikimedia pour
 * Orange/Airtel, sites officiels pour Celtiis/Mixx/Wave), copiés dans
 * /public/paiement. Aucun logo redessiné à la main.
 *
 * Rendu : pastilles blanches arrondies à liseré fin, comme sur le site KKiaPay.
 */

import { enabledLogos } from '@/lib/payCountries'

interface Props {
  /** Taille des pastilles. */
  size?: 'md' | 'sm'
  /** Affiche l'en-tête « Moyens de paiement disponibles » + le cadre. */
  framed?: boolean
}

// Uniquement les moyens activés sur le compte KKiaPay (source unique :
// lib/payCountries — la même que le formulaire de paiement).
const METHODS = enabledLogos()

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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
        <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>Moyens de paiement disponibles</span>
      </div>
      {pills}
    </div>
  )
}
