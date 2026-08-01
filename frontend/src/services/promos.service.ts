import api from './api'

/** Réponse de POST /promos/validate (aperçu de la remise au checkout). */
export interface PromoValidation {
  valid: boolean
  discount: number
  code: string
  type: 'POURCENTAGE' | 'MONTANT_FIXE'
  value: number
}

export const promosService = {
  /**
   * Valide un code promo pour un montant donné. La remise renvoyée n'est qu'un
   * APERÇU : le backend revalide le code et recalcule la remise à la création
   * de la commande (source de vérité anti-fraude, cf. orders.service.ts).
   * Un code refusé remonte un 400 dont le `message` explique pourquoi
   * (expiré, déjà utilisé, montant minimum non atteint…).
   */
  validate: (code: string, orderAmount: number) =>
    api.post<PromoValidation>('/promos/validate', { code, orderAmount }),
}
