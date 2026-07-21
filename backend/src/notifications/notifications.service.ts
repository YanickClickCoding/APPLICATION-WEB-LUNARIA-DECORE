import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  Notification,
  NotificationDocument,
} from '../common/schemas/notification.schema';
import { User, UserDocument } from '../common/schemas/user.schema';
import { MessagingGateway } from '../messaging/messaging.gateway';

interface NotifPayload {
  type: string;
  title: string;
  body: string;
  link?: string;
  data?: object;
  /**
   * Clé de regroupement : si fournie, plusieurs événements de même clé pour le
   * même destinataire mettent à jour la notif non-lue existante au lieu d'en
   * empiler une nouvelle (pas de doublons qui s'entassent dans la cloche).
   * Ex: `order:<orderId>`, `payment:<paymentId>`.
   */
  dedupeKey?: string;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectModel(Notification.name)
    private notifModel: Model<NotificationDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private gateway: MessagingGateway,
  ) {}

  /**
   * Crée une notification pour UN utilisateur + la pousse en temps réel via le
   * socket (event « notification »). Utilisé pour les événements client.
   */
  async createForUser(userId: string, p: NotifPayload) {
    const notif = await this.upsert(userId, p);
    this.gateway.notifyUser(userId, 'notification', notif);
    return notif;
  }

  /**
   * Crée la notif, ou met à jour la notif non-lue de même dedupeKey (regroupe
   * les événements répétés sur une même ressource). Sans dedupeKey → création.
   */
  private async upsert(userId: string, p: NotifPayload) {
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
        existing.set('updatedAt', new Date());
        existing.set('createdAt', new Date());
        await existing.save();
        return existing;
      }
    }
    return this.notifModel.create({
      user: userId,
      type: p.type,
      title: p.title,
      body: p.body,
      link: p.link,
      data: p.data,
      dedupeKey: p.dedupeKey,
    });
  }

  /**
   * Crée la MÊME notification pour TOUS les admins (une copie par admin, pour un
   * suivi lu/non-lu individuel) + push temps réel. Utilisé pour les événements
   * métier (nouvelle commande, paiement, planification, avis, nouveau client).
   */
  async createForAdmins(p: NotifPayload) {
    const admins = await this.userModel
      .find({ role: 'ADMIN', isActive: true })
      .select('_id')
      .exec();
    const created = await Promise.all(
      admins.map((a) => this.upsert(String(a._id), p)),
    );
    created.forEach((notif) =>
      this.gateway.notifyUser(String(notif.user), 'notification', notif),
    );
    return created;
  }

  /** Ancienne signature conservée pour compatibilité. */
  create(userId: string, type: string, title: string, body: string, data?: object) {
    return this.createForUser(userId, { type, title, body, data });
  }

  findByUser(userId: string) {
    return this.notifModel
      .find({ user: userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .exec();
  }

  async unreadCount(userId: string) {
    const count = await this.notifModel.countDocuments({
      user: userId,
      isRead: false,
    });
    return { count };
  }

  async markAllRead(userId: string) {
    await this.notifModel.updateMany(
      { user: userId, isRead: false },
      { isRead: true, readAt: new Date() },
    );
    return { ok: true };
  }

  /** Marque lues les notifs non-lues d'un ou plusieurs types (ex. quand l'admin
   *  ouvre la page Commandes → efface les pastilles NOUVELLE_COMMANDE). */
  async markReadByTypes(userId: string, types: string[]) {
    if (!types?.length) return { ok: true };
    await this.notifModel.updateMany(
      { user: userId, isRead: false, type: { $in: types } },
      { isRead: true, readAt: new Date() },
    );
    return { ok: true };
  }

  /**
   * Marque une notif lue — SCOPÉE au propriétaire : on filtre aussi sur `user`
   * pour qu'un client ne puisse pas toucher la notif d'un autre en devinant l'id
   * (les ObjectId Mongo sont partiellement prédictibles). Renvoie null si la
   * notif n'existe pas OU n'appartient pas à l'utilisateur.
   */
  async markRead(id: string, userId: string) {
    return this.notifModel.findOneAndUpdate(
      { _id: id, user: userId },
      { isRead: true, readAt: new Date() },
      { new: true },
    );
  }

  /** Supprime une notif — SCOPÉE au propriétaire (même raison que markRead). */
  remove(id: string, userId: string) {
    return this.notifModel.findOneAndDelete({ _id: id, user: userId });
  }
}
