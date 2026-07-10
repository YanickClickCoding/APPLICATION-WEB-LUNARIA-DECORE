import PaymentLogos from '@/components/checkout/PaymentLogos'

/**
 * Bandeau des moyens de paiement acceptés (via KKiaPay), avec l'en-tête
 * « Paiement 100 % sécurisé ». Réutilise PaymentLogos (pastilles rondes de
 * marque) pour un rendu identique partout : panier, tiroir, checkout.
 */
interface Props {
  style?: React.CSSProperties
}

export default function PaymentMethods({ style }: Props) {
  return (
    <div style={style}>
      <PaymentLogos framed />
    </div>
  )
}
