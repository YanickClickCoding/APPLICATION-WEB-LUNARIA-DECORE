import api from './api'
import type { Order, PaginatedResponse } from '@/types'

/** Totaux de rentabilité d'une période (montants en FCFA). */
export interface BillingSummary {
  /** Chiffre d'affaires HORS livraison, remises déduites. */
  revenue: number
  /** Coût d'achat de la marchandise vendue. */
  cost: number
  /** Bénéfice = revenue − cost. Négatif = perte. */
  profit: number
  /** Marge en % du chiffre d'affaires. */
  margin: number
  orders: number
  /** Nombre de commandes dont le coût d'achat est incomplet (chiffre surévalué). */
  incomplete: number
}

export type BillingResponse = PaginatedResponse<Order> & { summary: BillingSummary }

/** Une ligne du classement de rentabilité par produit. */
export interface ProductProfit {
  _id: string
  name: string
  image?: string
  quantity: number
  revenue: number
  cost: number
  profit: number
  margin: number
  /** Nb de lignes vendues sans prix d'achat renseigné. */
  missingCost: number
}

interface Period { from?: string; to?: string }

export const billingService = {
  /** Ventes encaissées de la période, avec marge par commande + totaux. */
  getBilling: (params: Period & { page?: number; limit?: number }) =>
    api.get<BillingResponse>('/admin/billing', { params }),

  /** Classement des produits par bénéfice généré. */
  getProductProfitability: (params: Period & { limit?: number }) =>
    api.get<ProductProfit[]>('/admin/billing/products', { params }),
}
