import { create } from 'zustand'
import type { AppNotification } from './useChatStore'
import { notificationsService } from '@/services/notifications.service'

interface NotificationsState {
  items: AppNotification[]
  unread: number
  loaded: boolean
  /** Recharge la liste + le compteur depuis le serveur. */
  refresh: () => Promise<void>
  /** Ajoute une notification reçue en temps réel (en tête de liste). */
  prepend: (n: AppNotification) => void
  markAllRead: () => Promise<void>
  markRead: (id: string) => Promise<void>
  remove: (id: string) => Promise<void>
  reset: () => void
}

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  items: [],
  unread: 0,
  loaded: false,

  refresh: async () => {
    try {
      const [list, count] = await Promise.all([
        notificationsService.list(),
        notificationsService.unreadCount(),
      ])
      set({ items: list.data ?? [], unread: count.data?.count ?? 0, loaded: true })
    } catch {
      /* silencieux : l'utilisateur n'est peut-être pas connecté */
    }
  },

  prepend: (n) =>
    set((s) => {
      if (s.items.some((x) => x._id === n._id)) return s
      return { items: [n, ...s.items].slice(0, 50), unread: s.unread + (n.isRead ? 0 : 1) }
    }),

  markAllRead: async () => {
    set((s) => ({ items: s.items.map((n) => ({ ...n, isRead: true })), unread: 0 }))
    try { await notificationsService.markAllRead() } catch { /* re-sync au prochain refresh */ }
  },

  markRead: async (id) => {
    set((s) => {
      const wasUnread = s.items.find((n) => n._id === id && !n.isRead)
      return {
        items: s.items.map((n) => (n._id === id ? { ...n, isRead: true } : n)),
        unread: Math.max(0, s.unread - (wasUnread ? 1 : 0)),
      }
    })
    try { await notificationsService.markRead(id) } catch { /* ignore */ }
  },

  remove: async (id) => {
    set((s) => {
      const wasUnread = s.items.find((n) => n._id === id && !n.isRead)
      return {
        items: s.items.filter((n) => n._id !== id),
        unread: Math.max(0, s.unread - (wasUnread ? 1 : 0)),
      }
    })
    try { await notificationsService.remove(id) } catch { /* ignore */ }
  },

  reset: () => set({ items: [], unread: 0, loaded: false }),
}))
