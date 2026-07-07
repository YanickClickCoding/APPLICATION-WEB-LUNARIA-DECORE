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
    await Promise.all(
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
  }

  /** Notification persistante pour un utilisateur précis (ex: le client). */
  async notifyUser(userId: string, p: AdminNotifPayload) {
    if (!userId) return;
    await this.notifModel.create({
      user: userId,
      type: p.type,
      title: p.title,
      body: p.body,
      link: p.link,
      data: p.data,
    });
  }
}
