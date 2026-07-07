import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  Notification,
  NotificationDocument,
} from '../common/schemas/notification.schema';
import { User, UserDocument } from '../common/schemas/user.schema';

interface AdminNotifPayload {
  type: string;
  title: string;
  body: string;
  link?: string;
  data?: object;
  /**
   * Clé de regroupement : si fournie, plusieurs événements de même clé pour le
   * même destinataire ne créent PAS de doublon. Tant qu'une notif non-lue de
   * cette clé existe, on la met à jour (nouveau body + remontée en tête) au lieu
   * d'en empiler une nouvelle. Ex: `message:<conversationId>`, `order:<orderId>`.
   */
  dedupeKey?: string;
}

/**
 * Service léger pour créer une notification destinée à TOUS les admins, SANS
 * dépendre du socket (MessagingGateway) ni d'AuthModule. Cela évite les cycles
 * de dépendances (Auth ↔ Notifications ↔ Messaging) quand un module de base
 * comme Auth doit émettre une notification (ex: nouveau client à l'inscription).
 *
 * Pas de push temps réel ici : la pastille admin se resynchronise via
 * GET /notifications/unread (au chargement + au retour de l'onglet au 1er plan).
 */
@Injectable()
export class AdminEventsService {
  constructor(
    @InjectModel(Notification.name)
    private notifModel: Model<NotificationDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
  ) {}

  async notifyAdmins(p: AdminNotifPayload) {
    const admins = await this.userModel
      .find({ role: 'ADMIN', isActive: true })
      .select('_id')
      .exec();
    await Promise.all(admins.map((a) => this.upsertFor(String(a._id), p)));
  }

  /** Notification persistante pour un utilisateur précis (ex: le client). */
  async notifyUser(userId: string, p: AdminNotifPayload) {
    if (!userId) return;
    await this.upsertFor(userId, p);
  }

  /**
   * Marque comme lue la notif non-lue de dedupeKey donnée pour un utilisateur
   * (ex: quand il ouvre la conversation → la notif « Nouveau message »
   * correspondante disparaît de la cloche).
   */
  async markReadByDedupe(userId: string, dedupeKey: string) {
    if (!userId || !dedupeKey) return;
    await this.notifModel.updateMany(
      { user: userId, dedupeKey, isRead: false },
      { isRead: true, readAt: new Date() },
    );
  }

  /**
   * Crée la notification, ou met à jour la notif non-lue existante de même
   * dedupeKey (regroupe les événements répétés sur une même ressource → pas de
   * doublons qui s'entassent dans la cloche). Sans dedupeKey → création simple.
   */
  private async upsertFor(userId: string, p: AdminNotifPayload) {
    if (p.dedupeKey) {
      const existing = await this.notifModel.findOne({
        user: userId,
        dedupeKey: p.dedupeKey,
        isRead: false,
      });
      if (existing) {
        existing.title = p.title;
        existing.body = p.body;
        if (p.link) existing.link = p.link;
        if (p.data) existing.data = p.data;
        // Remonte la notif en tête de liste (tri par updatedAt/createdAt).
        existing.set('updatedAt', new Date());
        existing.set('createdAt', new Date());
        await existing.save();
        return;
      }
    }
    await this.notifModel.create({
      user: userId,
      type: p.type,
      title: p.title,
      body: p.body,
      link: p.link,
      data: p.data,
      dedupeKey: p.dedupeKey,
    });
  }
}
