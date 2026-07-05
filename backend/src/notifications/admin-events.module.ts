import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminEventsService } from './admin-events.service';
import {
  Notification,
  NotificationSchema,
} from '../common/schemas/notification.schema';
import { User, UserSchema } from '../common/schemas/user.schema';

/**
 * Module minimal (aucune dépendance vers Auth/Messaging) fournissant
 * AdminEventsService. Importable partout — y compris depuis AuthModule — sans
 * créer de cycle de dépendances.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [AdminEventsService],
  exports: [AdminEventsService],
})
export class AdminEventsModule {}
