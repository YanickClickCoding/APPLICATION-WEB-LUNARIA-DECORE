import api from './api'
import type { BlogPost, PaginatedResponse } from '@/types'

export const blogService = {
  getAll: (params?: { page?: number; limit?: number; search?: string }) =>
    api.get<PaginatedResponse<BlogPost>>('/blog', { params }),

  getBySlug: (slug: string) => api.get<BlogPost>(`/blog/slug/${slug}`),

  // ── Admin ────────────────────────────────────────────────────────────
  getAllAdmin: () => api.get<BlogPost[]>('/blog/admin'),

  getByIdAdmin: (id: string) => api.get<BlogPost>(`/blog/admin/${id}`),

  create: (data: Record<string, unknown>) => api.post<BlogPost>('/blog', data),

  update: (id: string, data: Record<string, unknown>) => api.patch<BlogPost>(`/blog/${id}`, data),

  delete: (id: string) => api.delete(`/blog/${id}`),
}
