import api from './api'
import type { AppNotification } from '@/stores/useChatStore'

export const notificationsService = {
  list: () => api.get<AppNotification[]>('/notifications'),
  unreadCount: () => api.get<{ count: number }>('/notifications/unread'),
  markAllRead: () => api.patch('/notifications/read'),
  markReadByTypes: (types: string[]) => api.patch('/notifications/read-by-type', { types }),
  markRead: (id: string) => api.patch(`/notifications/${id}/read`),
  remove: (id: string) => api.delete(`/notifications/${id}`),
}
