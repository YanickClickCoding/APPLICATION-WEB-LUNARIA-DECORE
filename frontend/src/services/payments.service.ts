import api from './api'
import type { Payment } from '@/types'

/** Réponse de préparation d'un paiement KKiaPay (avant ouverture du widget). */
export interface KkiapayInit {
  paymentId: string
  reference: string
  amount: number
  publicKey: string
  sandbox: boolean
}

export const paymentsService = {
  /** Crée le paiement côté serveur et renvoie de quoi ouvrir le widget. */
  initiateKkiapay: (data: {
    orderId?: string
    planningId?: string
    amount: number
    type: string
  }) => api.post<KkiapayInit>('/payments/kkiapay/initiate', data),

  /** Vérifie la transaction côté serveur (source de vérité anti-fraude). */
  verifyKkiapay: (paymentId: string, transactionId: string) =>
    api.post<Payment>('/payments/kkiapay/verify', { paymentId, transactionId }),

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
