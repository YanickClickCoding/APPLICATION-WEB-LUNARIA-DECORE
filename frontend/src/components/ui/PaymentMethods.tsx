import PaymentLogos from '@/components/checkout/PaymentLogos'

/**
 * Bandeau « Moyens de paiement disponibles » : légende + pastilles de logos
 * officiels. La liste des moyens et le rendu des pastilles vivent dans
 * PaymentLogos (source unique) — ici on n'ajoute que la légende.
 * Utilisé dans le footer (light) et la fenêtre de paiement (label="").
 */
interface PaymentMethodsProps {
  /** Légende au-dessus des pastilles ; chaîne vide = pas de légende. */
  label?: string
  /** true = légende claire (pour un fond sombre, ex. footer). */
  light?: boolean
}

export default function PaymentMethods({ label = 'Moyens de paiement disponibles', light = false }: PaymentMethodsProps) {
  return (
    <div style={{ textAlign: 'center' }}>
      {label && (
        <div style={{ fontSize: 13, color: light ? 'rgba(255,255,255,.55)' : 'var(--muted)', marginBottom: 10 }}>
          {label}
        </div>
      )}
      <PaymentLogos />
    </div>
  )
}
