import api from './api'

export interface AdminSearchResult {
  products: { _id: string; name: string; slug: string; images?: string[]; price: number }[]
  clients: { _id: string; firstName: string; lastName: string; email?: string; phone: string }[]
  orders: { _id: string; orderNumber: string; total: number; status: string }[]
  services: { _id: string; name: string; slug: string; images?: string[]; basePrice: number }[]
  blogPosts: { _id: string; title: string; slug: string; isPublished: boolean }[]
}

export const adminSearchService = {
  search: (q: string) => api.get<AdminSearchResult>('/admin/search', { params: { q } }),
}
