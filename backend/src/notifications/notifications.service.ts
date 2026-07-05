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
    const notif = await this.notifModel.create({
      user: userId,
      type: p.type,
      title: p.title,
      body: p.body,
      link: p.link,
      data: p.data,
    });
    this.gateway.notifyUser(userId, 'notification', notif);
    return notif;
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
      admins.map((a) =>
        this.notifModel.create({
          user: a._id,
          type: p.type,
          title: p.title,
          body: p.body,
          link: p.link,
          data: p.data,
        }),
      ),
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

  async markRead(id: string) {
    return this.notifModel.findByIdAndUpdate(
      id,
      { isRead: true, readAt: new Date() },
      { new: true },
    );
  }

  remove(id: string) {
    return this.notifModel.findByIdAndDelete(id);
  }
}
