import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { MessagingService } from './messaging.service';
import { AdminEventsService } from '../notifications/admin-events.service';

interface AuthSocket extends Socket {
  userId?: string;
  userRole?: string;
}

// Même logique CORS que l'API REST (main.ts) : origines listées dans FRONTEND_URL
// + toute preview *.vercel.app. Sans ça le WebSocket est rejeté depuis Vercel.
const socketAllowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

@WebSocketGateway({
  cors: {
    origin: (origin: string | undefined, cb: (err: Error | null, ok?: boolean) => void) => {
      if (!origin) return cb(null, true);
      const ok =
        socketAllowedOrigins.includes(origin) || /\.vercel\.app$/.test(origin);
      cb(ok ? null : new Error(`Origine WebSocket non autorisée: ${origin}`), ok);
    },
    credentials: true,
  },
  namespace: '/chat',
})
export class MessagingGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server: Server;

  // userId → ensemble de socketIds
  private connectedUsers = new Map<string, Set<string>>();
  // ensemble des userId admins connectés
  private adminUsers = new Set<string>();
  // userId → timer de déconnexion « différée ». En transport polling, la socket
  // se reconnecte souvent : sans délai de grâce, la présence clignotait
  // gris↔vert (offline immédiat puis online). On attend GRACE_MS avant
  // d'annoncer offline ; si l'utilisateur revient entre-temps, on annule.
  private offlineTimers = new Map<string, NodeJS.Timeout>();
  private static readonly GRACE_MS = 8000;

  private emitUserPresenceForAdmins(userId: string, isOnline: boolean) {
    this.adminUsers.forEach((adminId) => {
      this.server.to(adminId).emit('user_presence', { userId, isOnline });
    });
  }

  constructor(
    private messagingService: MessagingService,
    private jwtService: JwtService,
    private config: ConfigService,
    private adminEvents: AdminEventsService,
  ) {}

  /**
   * Diffuse un message + notifs/pastille (même logique que depuis socket).
   * Utilisé aussi par le contrôleur REST.
   */
  emitNewMessage(params: {
    conversationId: string;
    message: any;
    content: string;
    senderRole: string;
    conversation?: any;
  }) {
    const { conversationId, message, content, senderRole, conversation } =
      params;

    // 1) Diffuser le message à la fenêtre de chat ouverte (membres de la room)
    this.server.to(conversationId).emit('new_message', message);

    // 1b) Si c'est un client qui écrit, diffuser aussi à TOUS les admins (room globale)
    //     pour un affichage temps réel même si la conversation n'est pas ouverte.
    if (senderRole !== 'ADMIN') {
      this.server.to('admins').emit('new_message', message);
    }

    // 2) Notification globale (pastille) au(x) destinataire(s)
    const notif = {
      conversationId,
      preview: String(content ?? '').slice(0, 80),
      from: senderRole === 'ADMIN' ? 'agent' : 'client',
    };

    const preview = String(content ?? '').slice(0, 80);

    if (senderRole === 'ADMIN') {
      const clientId = String(conversation?.client);
      if (clientId) {
        // Pastille temps réel + notification persistante (cloche client) +
        // push socket 'notification' pour un affichage instantané dans la cloche.
        this.notifyUser(clientId, 'message_notification', notif);
        this.pushBellNotification(clientId, false, {
          type: 'NOUVEAU_MESSAGE',
          title: 'Nouveau message',
          body: preview || 'Vous avez reçu un message de LUNARIA.',
          link: '/compte/messages',
          data: { conversationId },
          // Regroupe tous les messages d'une même conversation en une seule notif.
          dedupeKey: `message:${conversationId}`,
        });
      }
    } else {
      this.notifyAdmins('message_notification', notif);
      this.pushBellNotification('', true, {
        type: 'NOUVEAU_MESSAGE',
        title: 'Nouveau message',
        body: preview || 'Un client vous a envoyé un message.',
        link: '/admin/messages',
        data: { conversationId },
        dedupeKey: `message:${conversationId}`,
      });
    }
  }

  /**
   * Crée la notification « cloche » persistante (via AdminEventsService, sans
   * cycle) ET la pousse en temps réel sur l'event socket 'notification' que le
   * front écoute (ChatListener → cloche). `toAdmins` : destinée à tous les
   * admins ; sinon à `userId`.
   */
  private pushBellNotification(
    userId: string,
    toAdmins: boolean,
    p: {
      type: string;
      title: string;
      body: string;
      link?: string;
      data?: object;
      dedupeKey?: string;
    },
  ) {
    const persist = toAdmins
      ? this.adminEvents.notifyAdmins(p)
      : this.adminEvents.notifyUser(userId, p);
    persist.catch(() => {});

    // Objet compatible avec AppNotification côté front (prepend dans la cloche).
    // On inclut dedupeKey pour que le front remplace au lieu d'ajouter un doublon.
    const payload = {
      _id: `rt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type: p.type,
      title: p.title,
      body: p.body,
      link: p.link,
      data: p.data,
      dedupeKey: p.dedupeKey,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    if (toAdmins) this.notifyAdmins('notification', payload);
    else if (userId) this.notifyUser(userId, 'notification', payload);
  }

  async handleConnection(client: AuthSocket) {
    try {
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers?.authorization?.split(' ')[1];
      if (!token) {
        client.disconnect();
        return;
      }
      const payload = this.jwtService.verify(token, {
        secret: this.config.get('JWT_SECRET'),
      });
      client.userId = payload.sub;
      client.userRole = payload.role;

      // L'utilisateur (re)vient : annule une éventuelle déconnexion différée.
      const pendingOffline = this.offlineTimers.get(payload.sub);
      if (pendingOffline) {
        clearTimeout(pendingOffline);
        this.offlineTimers.delete(payload.sub);
      }

      const wasOnline = this.connectedUsers.has(payload.sub);
      if (!wasOnline) {
        this.connectedUsers.set(payload.sub, new Set());
      }
      this.connectedUsers.get(payload.sub)!.add(client.id);
      if (payload.role === 'ADMIN') {
        const firstAdmin = this.adminUsers.size === 0;
        this.adminUsers.add(payload.sub);
        // Tout admin rejoint une room globale → reçoit TOUS les messages clients
        // sans avoir à ouvrir chaque conversation (supprime le besoin de polling).
        await client.join('admins');
        // Si c'est le 1er admin en ligne, prévenir les clients (présence support)
        if (firstAdmin) this.server.emit('support_presence', { online: true });
      } else {
        // Informer le nouveau client de l'état de présence du support
        client.emit('support_presence', { online: this.adminUsers.size > 0 });
      }

      // présence : on n'annonce « en ligne » que sur une vraie première connexion
      // (pas à chaque re-poll d'une session déjà en ligne) → évite le spam d'events.
      if (!wasOnline) {
        this.emitUserPresenceForAdmins(payload.sub, true);
      }
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: AuthSocket) {
    if (!client.userId) return;
    const userId = client.userId;
    const sockets = this.connectedUsers.get(userId);
    sockets?.delete(client.id);
    if (sockets && sockets.size > 0) return; // encore d'autres onglets/sockets ouverts

    // Plus aucune socket : on ne déclare PAS offline tout de suite. En polling la
    // socket se rétablit sans cesse ; on attend un délai de grâce, et si l'utilisateur
    // ne revient pas, on confirme la déconnexion. S'il revient, handleConnection
    // annule ce timer.
    const existing = this.offlineTimers.get(userId);
    if (existing) clearTimeout(existing);
    this.offlineTimers.set(
      userId,
      setTimeout(() => {
        this.offlineTimers.delete(userId);
        // Toujours pas revenu ?
        if (this.connectedUsers.get(userId)?.size) return;
        this.connectedUsers.delete(userId);
        const wasAdmin = this.adminUsers.delete(userId);

        this.emitUserPresenceForAdmins(userId, false);

        if (wasAdmin && this.adminUsers.size === 0) {
          this.server.emit('support_presence', { online: false });
        }
      }, MessagingGateway.GRACE_MS),
    );
  }

  @SubscribeMessage('join_conversation')
  async joinConversation(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() data: { conversationId: string },
  ) {
    // Anti-IDOR : un client ne rejoint que SA conversation (les admins, toutes).
    await this.messagingService.assertAccess(
      data.conversationId,
      client.userId!,
      client.userRole,
    );
    await client.join(data.conversationId);
    await this.messagingService.markAsRead(
      data.conversationId,
      client.userId!,
      client.userRole!,
    );
    // Prévenir l'autre partie que ses messages ont été vus (accusé de lecture)
    client.to(data.conversationId).emit('message_seen', {
      userId: client.userId,
      conversationId: data.conversationId,
    });
    return { ok: true };
  }

  @SubscribeMessage('leave_conversation')
  async leaveConversation(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() data: { conversationId: string },
  ) {
    await client.leave(data.conversationId);
    return { ok: true };
  }

  @SubscribeMessage('send_message')
  async sendMessage(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody()
    data: { conversationId: string; content: string; type?: string },
  ) {
    await this.messagingService.assertAccess(
      data.conversationId,
      client.userId!,
      client.userRole,
    );
    const { message, conversation } = await this.messagingService.createMessage(
      data.conversationId,
      client.userId!,
      client.userRole!,
      data.content,
      data.type ?? 'TEXT',
    );

    this.emitNewMessage({
      conversationId: data.conversationId,
      message,
      content: data.content,
      senderRole: client.userRole!,
      conversation,
    });

    return message;
  }

  @SubscribeMessage('typing')
  handleTyping(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() data: { conversationId: string },
  ) {
    client
      .to(data.conversationId)
      .emit('user_typing', {
        conversationId: data.conversationId,
        userId: client.userId,
        role: client.userRole,
      });
  }

  @SubscribeMessage('mark_read')
  async markRead(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() data: { conversationId: string },
  ) {
    await this.messagingService.assertAccess(
      data.conversationId,
      client.userId!,
      client.userRole,
    );
    await this.messagingService.markAsRead(
      data.conversationId,
      client.userId!,
      client.userRole!,
    );

    // event générique (utilisé côté admin pour marquer les messages "vus")
    client.to(data.conversationId).emit('messages_read', {
      userId: client.userId,
      conversationId: data.conversationId,
    });

    // event de confirmation de lecture plus explicite
    client.to(data.conversationId).emit('message_seen', {
      userId: client.userId,
      conversationId: data.conversationId,
    });

    return { ok: true };
  }

  // Liste des utilisateurs actuellement connectés (présence initiale)
  @SubscribeMessage('get_online_users')
  getOnlineUsers() {
    return Array.from(this.connectedUsers.keys());
  }

  // Présence du support (au moins un admin en ligne) — pour l'indicateur client
  @SubscribeMessage('get_support_presence')
  getSupportPresence() {
    return { online: this.adminUsers.size > 0 };
  }

  /**
   * Notifie un client que le statut de l'une de ses commandes a changé,
   * pour un suivi temps réel sans rechargement de page.
   */
  notifyOrderStatus(
    userId: string,
    data: { orderId: string; status: string; orderNumber?: string },
  ) {
    this.notifyUser(userId, 'order_status', data);
  }

  /**
   * Suivi temps réel d'une planification (devis proposé, accepté, confirmé,
   * en cours, installation…). Même principe que le suivi de commande : on
   * prévient le client propriétaire pour que sa page se mette à jour sans refresh.
   */
  notifyPlanningStatus(
    userId: string,
    data: { planningId: string; status: string; planningNumber?: string },
  ) {
    this.notifyUser(userId, 'planning_status', data);
  }

  // ─── Helpers ──────────────────────────────────────────────────
  notifyUser(userId: string, event: string, data: unknown) {
    const sockets = this.connectedUsers.get(userId);
    if (sockets)
      sockets.forEach((sid) => this.server.to(sid).emit(event, data));
  }

  notifyAdmins(event: string, data: unknown) {
    this.adminUsers.forEach((adminId) => this.notifyUser(adminId, event, data));
  }
}
