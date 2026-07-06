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

  private emitUserPresenceForAdmins(userId: string, isOnline: boolean) {
    this.adminUsers.forEach((adminId) => {
      this.server.to(adminId).emit('user_presence', { userId, isOnline });
    });
  }

  constructor(
    private messagingService: MessagingService,
    private jwtService: JwtService,
    private config: ConfigService,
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

    if (senderRole === 'ADMIN') {
      const clientId = String(conversation?.client);
      if (clientId) this.notifyUser(clientId, 'message_notification', notif);
    } else {
      this.notifyAdmins('message_notification', notif);
    }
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

      if (!this.connectedUsers.has(payload.sub)) {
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

      // présence : l'utilisateur vient de se connecter
      this.emitUserPresenceForAdmins(payload.sub, true);
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: AuthSocket) {
    if (client.userId) {
      const sockets = this.connectedUsers.get(client.userId);
      sockets?.delete(client.id);
      if (sockets?.size === 0) {
        this.connectedUsers.delete(client.userId);
        const wasAdmin = this.adminUsers.delete(client.userId);

        // présence : l'utilisateur est offline
        this.emitUserPresenceForAdmins(client.userId, false);

        // Plus aucun admin en ligne → prévenir les clients (support hors ligne)
        if (wasAdmin && this.adminUsers.size === 0) {
          this.server.emit('support_presence', { online: false });
        }
      }
    }
  }

  @SubscribeMessage('join_conversation')
  async joinConversation(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() data: { conversationId: string },
  ) {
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
