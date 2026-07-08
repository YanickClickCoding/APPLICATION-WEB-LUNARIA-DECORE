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
  /** Retire (localement) les notifs « Nouveau message » d'une conversation :
   *  utilisé quand cette conversation est ouverte/lue en direct. */
  clearMessageNotifs: (conversationId: string) => void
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

      // Déduplication : si une notif de même dedupeKey existe déjà, on la
      // remplace (contenu mis à jour) et on la remonte en tête, au lieu d'en
      // empiler une nouvelle. Évite les « Nouveau message » (ou commande, etc.)
      // qui s'entassent pour la même ressource.
      if (n.dedupeKey) {
        const idx = s.items.findIndex((x) => x.dedupeKey === n.dedupeKey)
        if (idx !== -1) {
          const prev = s.items[idx]
          const rest = s.items.filter((_, i) => i !== idx)
          // L'unread n'augmente que si l'ancienne était déjà lue et la nouvelle non.
          const unreadDelta = !n.isRead && prev.isRead ? 1 : 0
          return { items: [n, ...rest].slice(0, 50), unread: s.unread + unreadDelta }
        }
      }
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

  clearMessageNotifs: (conversationId) =>
    set((s) => {
      const key = `message:${conversationId}`
      const toRemove = s.items.filter(
        (n) => n.type === 'NOUVEAU_MESSAGE' && n.dedupeKey === key,
      )
      if (toRemove.length === 0) return s
      const removedUnread = toRemove.filter((n) => !n.isRead).length
      return {
        items: s.items.filter(
          (n) => !(n.type === 'NOUVEAU_MESSAGE' && n.dedupeKey === key),
        ),
        unread: Math.max(0, s.unread - removedUnread),
      }
    }),

  reset: () => set({ items: [], unread: 0, loaded: false }),
}))
