import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/useAuthStore'
import { useChatStore, type OrderStatusEvent, type PlanningStatusEvent } from '@/stores/useChatStore'
import { useToastStore } from '@/stores/useToastStore'
import api from '@/services/api'
import { useNotificationsStore } from '@/stores/useNotificationsStore'
import { playNotificationSound, showSystemNotification, ensureNotificationPermission } from '@/utils/notify'

/**
 * Monté au niveau racine : connecte le socket de chat quand l'utilisateur
 * est authentifié, charge le total de non-lus et affiche un toast à chaque
 * nouveau message reçu (pastille globale dans navbar/sidebar).
 */
// Libellés de statut pour le toast de suivi temps réel.
const ORDER_STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: 'En attente', CONFIRME: 'Confirmée', EN_PREPARATION: 'En préparation',
  PRET: 'Prête', EN_LIVRAISON: 'En route', LIVRE: 'Livrée', ANNULE: 'Annulée',
}
const PLANNING_STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: 'En attente', DEVIS_ENVOYE: 'Devis proposé', DEVIS_ACCEPTE: 'Devis accepté',
  DEVIS_REFUSE: 'Devis refusé', CONFIRME: 'Confirmé', EN_COURS: 'En cours',
  TERMINE: 'Installation', ANNULE: 'Annulé',
}

export default function ChatListener() {
  const navigate = useNavigate()
  const { isAuthenticated, accessToken, user } = useAuthStore()
  const { connect, disconnect, setUnreadTotal, setOnNotif, setOnOrderStatus, setOnPlanningStatus, setOnAppNotif } = useChatStore()
  const toast = useToastStore()
  const qc = useQueryClient()
  const refreshNotifs = useNotificationsStore((s) => s.refresh)
  const prependNotif = useNotificationsStore((s) => s.prepend)
  const resetNotifs = useNotificationsStore((s) => s.reset)

  useEffect(() => {
    if (!isAuthenticated || !accessToken) {
      disconnect()
      resetNotifs()
      return
    }

    connect(accessToken)

    // Charge (ou recharge) le compteur global de non-lus depuis le serveur.
    const refreshUnread = () =>
      api.get<{ total: number }>('/conversations/unread')
        .then((r) => setUnreadTotal(r.data.total))
        .catch(() => {})

    // Compteur initial
    refreshUnread()

    // Centre de notifications (événements métier) : chargement initial.
    refreshNotifs()

    // Auto-réparation des pastilles : au retour de l'onglet au premier plan, on
    // resynchronise le total messages ET le centre de notifications.
    const onVisible = () => { if (document.visibilityState === 'visible') { refreshUnread(); refreshNotifs() } }
    document.addEventListener('visibilitychange', onVisible)

    // Demande la permission des notifications système (comme WhatsApp).
    ensureNotificationPermission()

    // À chaque notif entrante : toast + son + notification système + pastille.
    setOnNotif((notif) => {
      const title = notif.from === 'agent' ? 'Nouveau message de LUNARIA' : 'Nouveau message client'
      // 1) Toast in-app
      toast.info(title, notif.preview)
      // 2) Son de notification
      playNotificationSound()
      // 3) Notification système (visible même onglet en arrière-plan). Au clic,
      //    on ouvre la messagerie (admin ou client selon le rôle).
      const target = user?.role === 'ADMIN' ? '/admin/messages' : '/compte/messages'
      showSystemNotification(title, notif.preview, () => navigate(target))
      // 4) Pastille : on recale sur la vérité serveur (plus fiable qu'un simple +1).
      refreshUnread()
    })

    // Notification d'événement métier reçue en temps réel (commande, paiement,
    // planification, avis, nouveau client…) → centre de notifs + toast + son.
    setOnAppNotif((n) => {
      prependNotif(n)
      toast.info(n.title, n.body)
      playNotificationSound()
      showSystemNotification(n.title, n.body, () => navigate(n.link || '/'))
    })

    // Suivi temps réel des commandes : l'admin fait évoluer un statut → on
    // rafraîchit le détail + les listes et on prévient le client par un toast.
    // L'écoute socket est posée dans le store (fiable) ; ici on ne fait que
    // brancher la réaction UI.
    setOnOrderStatus((e: OrderStatusEvent) => {
      // Mise à jour optimiste immédiate du détail déjà chargé.
      qc.setQueryData(['order', e.orderId], (prev: unknown) =>
        prev ? { ...(prev as object), status: e.status } : prev,
      )
      qc.invalidateQueries({ queryKey: ['order', e.orderId] })
      qc.invalidateQueries({ queryKey: ['my-orders'] })
      // Côté admin (si l'admin a plusieurs onglets ouverts).
      qc.invalidateQueries({ queryKey: ['admin-order', e.orderId] })
      qc.invalidateQueries({ queryKey: ['admin-orders'] })

      const label = ORDER_STATUS_LABELS[e.status] ?? e.status
      toast.info(
        'Commande mise à jour',
        `${e.orderNumber ?? 'Votre commande'} · ${label}`,
      )
    })

    // Suivi temps réel des planifications / devis : l'admin propose un devis ou
    // fait évoluer le statut → on rafraîchit le détail + la liste, sans refresh.
    setOnPlanningStatus((e: PlanningStatusEvent) => {
      qc.setQueryData(['planning', e.planningId], (prev: unknown) =>
        prev ? { ...(prev as object), status: e.status } : prev,
      )
      qc.invalidateQueries({ queryKey: ['planning', e.planningId] })
      qc.invalidateQueries({ queryKey: ['my-plannings'] })
      // Côté admin : détail (singulier) ET liste — pour que le bouton d'action
      // (« Modifier le devis » → « Confirmer le projet ») se mette à jour en direct
      // quand le client accepte.
      qc.invalidateQueries({ queryKey: ['admin-planning', e.planningId] })
      qc.invalidateQueries({ queryKey: ['admin-plannings'] })

      const label = PLANNING_STATUS_LABELS[e.status] ?? e.status
      toast.info(
        'Événement mis à jour',
        `${e.planningNumber ?? 'Votre événement'} · ${label}`,
      )
    })

    return () => {
      setOnNotif(null)
      setOnOrderStatus(null)
      setOnPlanningStatus(null)
      setOnAppNotif(null)
      document.removeEventListener('visibilitychange', onVisible)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, accessToken])

  return null
}
