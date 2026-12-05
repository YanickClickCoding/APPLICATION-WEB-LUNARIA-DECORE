import api from './api'
import type { Payment } from '@/types'

/** Réseaux Mobile Money SasPay proposés (Bénin). */
export type SaspayNetwork = 'mtn_bj' | 'moov_bj' | 'celtiis_bj'

/** État d'un paiement Mobile Money SasPay, tel que renvoyé par le serveur. */
export interface SaspayPayment {
  paymentId: string
  status: 'EN_ATTENTE' | 'EN_COURS' | 'CONFIRME' | 'ECHOUE' | 'REMBOURSE'
  amount: number
  type: 'COMMANDE' | 'ACOMPTE' | 'SOLDE'
  order?: string
  planning?: string
  phone?: string
  network?: SaspayNetwork
  networkLabel?: string
  failReason?: string
  /** Certains réseaux ouvrent une page de paiement au lieu d'une demande sur le téléphone. */
  checkoutUrl?: string
  sandbox: boolean
}

export const paymentsService = {
  /** Envoie la demande de paiement Mobile Money sur le téléphone du client.
   *  Le montant est recalculé par le serveur (commande ou devis). */
  initiateSaspay: (data: {
    orderId?: string
    planningId?: string
    amount?: number
    type: string
    network: SaspayNetwork
    phone: string
  }) => api.post<SaspayPayment>('/payments/saspay/initiate', data),

  /** État du paiement (relu chez SasPay tant qu'il est en attente). */
  saspayStatus: (paymentId: string) => api.get<SaspayPayment>(`/payments/saspay/${paymentId}/status`),

  /** Enregistre un paiement en espèces (EN_ATTENTE, encaissé ensuite par l'admin).
   *  Renvoie un `confirmToken` : le QR encode l'URL de confirmation admin. */
  initiateCash: (data: {
    orderId?: string
    planningId?: string
    amount: number
    type: string
  }) => api.post<{ paymentId: string; amount: number; method: string; confirmToken: string }>('/payments/cash', data),

  /** Admin : détails d'un paiement cash à partir du jeton du QR scanné. */
  cashByToken: (token: string) =>
    api.get<{ paymentId: string; amount: number; type: string; status: string; alreadyConfirmed: boolean; client?: { firstName?: string; lastName?: string; phone?: string }; order?: { orderNumber?: string }; planning?: { planningNumber?: string; eventType?: string } }>(`/payments/cash/confirm/${token}`),

  /** Admin : confirme l'encaissement cash via le jeton du QR. */
  confirmCashByToken: (token: string) =>
    api.post<{ confirmed?: boolean; alreadyConfirmed?: boolean; paymentId: string; amount?: number }>(`/payments/cash/confirm/${token}`),

  getStatus: (paymentId: string) => api.get<Payment>(`/payments/${paymentId}`),

  getHistory: () => api.get<Payment[]>('/payments'),
}
