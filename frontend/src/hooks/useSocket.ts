import { useEffect, useRef } from 'react'
import { io, Socket } from 'socket.io-client'
import { useAuthStore } from '@/stores/useAuthStore'

let socketInstance: Socket | null = null

export function useSocket() {
  const { accessToken } = useAuthStore()
  const socketRef = useRef<Socket | null>(null)

  useEffect(() => {
    if (!accessToken) return

    if (!socketInstance) {
      // Priorité : VITE_SOCKET_URL (override explicite) puis VITE_API_URL (l'API
      // Railway sert aussi le WebSocket), sinon même origine (dev proxifié par Vite).
      const base =
        import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_API_URL || ''
      socketInstance = io(`${base}/chat`, {
        auth: { token: accessToken },
        transports: ['websocket', 'polling'],
      })
    }

    socketRef.current = socketInstance

    return () => {
      // Ne pas déconnecter — socket partagé
    }
  }, [accessToken])

  return socketRef.current
}
