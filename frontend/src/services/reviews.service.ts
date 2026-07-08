import api from './api'

export interface PublicReview {
  _id: string
  rating: number
  title?: string
  comment: string
  createdAt: string
  approvedAt?: string
  client?: { firstName?: string; lastName?: string; avatar?: string }
}

export interface MyReview {
  _id: string
  rating: number
  title?: string
  comment: string
  status: 'EN_ATTENTE' | 'APPROUVE' | 'REFUSE'
  order?: { _id: string; orderNumber?: string } | string
  createdAt: string
}

export interface CreateReviewDto {
  orderId: string
  rating: number
  title?: string
  comment: string
}

export const reviewsService = {
  /** Avis approuvés récents (accueil). */
  publicApproved: (limit = 6) =>
    api.get<PublicReview[]>(`/reviews/public?limit=${limit}`),

  /** Avis approuvés d'un produit. */
  byProduct: (productId: string) =>
    api.get<PublicReview[]>(`/reviews/product/${productId}`),

  /** Les avis du client connecté. */
  mine: () => api.get<MyReview[]>('/reviews/mine'),

  /** IDs des commandes livrées pouvant encore recevoir un avis. */
  reviewableOrders: () => api.get<string[]>('/reviews/reviewable-orders'),

  /** Créer un avis (achat vérifié : commande livrée). */
  create: (dto: CreateReviewDto) => api.post('/reviews', dto),
}
