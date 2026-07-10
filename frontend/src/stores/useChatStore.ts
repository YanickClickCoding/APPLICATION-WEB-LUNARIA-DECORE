import { create } from 'zustand'
import { io, Socket } from 'socket.io-client'

interface ChatNotif {
  conversationId: string
  preview: string
  from: 'agent' | 'client'
}

export interface OrderStatusEvent {
  orderId: string
  status: string
  orderNumber?: string
}

export interface PlanningStatusEvent {
  planningId: string
  status: string
  planningNumber?: string
}

/** Notification d'événement métier (commande, paiement, avis…), poussée via socket. */
export interface AppNotification {
  _id: string
  type: string
  title: string
  body: string
  link?: string
  data?: Record<string, unknown>
  /** Clé de regroupement : les notifs de même clé ne s'empilent pas (remplacées). */
  dedupeKey?: string
  isRead: boolean
  createdAt: string
}

interface ChatState {
  socket: Socket | null
  unreadTotal: number
  /** id de la conversation actuellement ouverte (pour ne pas badger soi-même) */
  activeConversation: string | null
  connect: (token: string) => void
  disconnect: () => void
  setUnreadTotal: (n: number) => void
  incrementUnread: () => void
  resetUnread: () => void
  setActiveConversation: (id: string | null) => void
  onNotif: ((n: ChatNotif) => void) | null
  setOnNotif: (cb: ((n: ChatNotif) => void) | null) => void
  /** Callback appelé quand le statut d'une commande change (temps réel). */
  onOrderStatus: ((e: OrderStatusEvent) => void) | null
  setOnOrderStatus: (cb: ((e: OrderStatusEvent) => void) | null) => void
  /** Callback appelé quand le statut d'une planification/devis change (temps réel). */
  onPlanningStatus: ((e: PlanningStatusEvent) => void) | null
  setOnPlanningStatus: (cb: ((e: PlanningStatusEvent) => void) | null) => void
  /** Callback appelé à chaque notification d'événement métier (temps réel). */
  onAppNotif: ((n: AppNotification) => void) | null
  setOnAppNotif: (cb: ((n: AppNotification) => void) | null) => void
}

export const useChatStore = create<ChatState>((set, get) => ({
  socket: null,
  unreadTotal: 0,
  activeConversation: null,
  onNotif: null,
  onOrderStatus: null,
  onPlanningStatus: null,
  onAppNotif: null,

  connect: (token) => {
    if (get().socket) return
    // En dev, on se connecte à la MÊME origine que la page (proxifiée par Vite
    // vers le backend) : ça marche depuis le PC comme depuis un téléphone.
    // VITE_SOCKET_URL ne sert que d'override explicite (ex. prod multi-domaine).
    const base =
      import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_API_URL || ''
    const socket = io(`${base}/chat`, {
      // auth EN FONCTION (et non objet figé) : socket.io l'appelle à CHAQUE
      // (re)connexion → on renvoie toujours le token À JOUR depuis localStorage.
      // Le token d'accès expire (~15 min) ; s'il est figé, le serveur finit par
      // le rejeter (« io server disconnect ») et le client boucle en se
      // reconnectant avec le même token périmé. Lire localStorage à chaque essai
      // (après un refresh REST) casse cette boucle.
      auth: (cb) => cb({ token: localStorage.getItem('accessToken') || token }),
      // POLLING UNIQUEMENT (pas d'upgrade WebSocket). Derrière le proxy Railway,
      // l'upgrade wss échoue (« WebSocket is closed before connection established »,
      // HTTP 400) ET fait tomber toute la session (io server disconnect) → aucun
      // temps réel. Le long-polling est parfaitement suffisant pour du chat et
      // passe partout. On désactive donc explicitement l'upgrade.
      transports: ['polling'],
      upgrade: false,
      // Reconnexion automatique agressive : indispensable au « temps réel » après
      // une coupure réseau, une mise en veille ou un proxy qui ferme la connexion.
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
    })

    // Rafraîchit le token d'accès via le refresh token, puis reconnecte le socket
    // avec le nouveau token. Appelé quand le serveur nous déconnecte (token périmé).
    let refreshing = false
    const refreshTokenAndReconnect = async () => {
      if (refreshing) return
      refreshing = true
      try {
        const refreshToken = localStorage.getItem('refreshToken')
        if (!refreshToken) return
        const base2 = `${import.meta.env.VITE_API_URL ?? ''}/api`
        const res = await fetch(`${base2}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        })
        if (!res.ok) return
        const data = await res.json()
        if (data?.accessToken) {
          localStorage.setItem('accessToken', data.accessToken)
          // La prochaine tentative de reconnexion (auth en fonction) prendra ce token.
          if (!socket.connected) socket.connect()
        }
      } catch {
        /* on laisse la reconnexion auto retenter */
      } finally {
        refreshing = false
      }
    }

    // Trace l'état de connexion (dev ET prod) pour diagnostiquer facilement un
    // « pas de temps réel » (URL/CORS/token/proxy) depuis la console du navigateur.
    socket.on('connect', () => console.info('[chat] socket connecté', socket.id))
    socket.on('connect_error', (e) => {
      console.warn('[chat] connexion échouée:', e.message)
      // Souvent = token périmé/refusé → on tente un refresh avant de reboucler.
      refreshTokenAndReconnect()
    })
    socket.on('disconnect', (r) => {
      console.info('[chat] socket déconnecté:', r)
      // « io server disconnect » = le serveur a coupé (typiquement token périmé).
      // socket.io ne reconnecte PAS tout seul dans ce cas → on rafraîchit le token
      // et on relance la connexion nous-mêmes.
      if (r === 'io server disconnect') refreshTokenAndReconnect()
    })

    // Notification globale (pastille) — reçue même hors de la fenêtre de chat
    socket.on('message_notification', (notif: ChatNotif) => {
      // Si on est déjà dans cette conversation, ne pas incrémenter
      if (get().activeConversation !== notif.conversationId) {
        set((s) => ({ unreadTotal: s.unreadTotal + 1 }))
      }
      get().onNotif?.(notif)
    })

    // Suivi temps réel des commandes : attaché ici (sur l'instance socket réelle)
    // pour être fiable quelle que soit la séquence de montage des composants.
    socket.on('order_status', (e: OrderStatusEvent) => {
      get().onOrderStatus?.(e)
    })

    // Suivi temps réel des planifications / devis (même principe que les commandes).
    socket.on('planning_status', (e: PlanningStatusEvent) => {
      get().onPlanningStatus?.(e)
    })

    // Notifications d'événements métier (commande, paiement, planification,
    // avis…) poussées par le backend via notifyUser(userId, 'notification', …).
    socket.on('notification', (n: AppNotification) => {
      get().onAppNotif?.(n)
    })

    set({ socket })
  },

  disconnect: () => {
    get().socket?.disconnect()
    set({ socket: null, unreadTotal: 0, activeConversation: null })
  },

  setUnreadTotal: (n) => set({ unreadTotal: n }),
  incrementUnread: () => set((s) => ({ unreadTotal: s.unreadTotal + 1 })),
  resetUnread: () => set({ unreadTotal: 0 }),
  setActiveConversation: (id) => set({ activeConversation: id }),
  setOnNotif: (cb) => set({ onNotif: cb }),
  setOnOrderStatus: (cb) => set({ onOrderStatus: cb }),
  setOnPlanningStatus: (cb) => set({ onPlanningStatus: cb }),
  setOnAppNotif: (cb) => set({ onAppNotif: cb }),
}))
