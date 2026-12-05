import type { Payment } from '@/types'

const NETWORKS: Record<string, string> = {
  mtn_bj: 'MTN MoMo',
  moov_bj: 'Moov Money',
  celtiis_bj: 'Celtiis Cash',
}

/**
 * Libellé lisible du moyen de paiement : l'opérateur pour un paiement SasPay
 * (MTN MoMo, Moov Money, Celtiis Cash), « Espèces », ou l'ancien canal pour
 * l'historique (KKiaPay, MTN/Moov en direct).
 */
export function paymentMethodLabel(p: Pick<Payment, 'method'> & { network?: string }): string {
  if (p.method === 'CASH') return 'Espèces'
  if (p.network && NETWORKS[p.network]) return NETWORKS[p.network]
  if (p.method === 'MTN_MOMO') return 'MTN MoMo'
  if (p.method === 'MOOV_MONEY') return 'Moov Money'
  if (p.method === 'KKIAPAY') return 'KKiaPay'
  return 'Mobile Money'
}
