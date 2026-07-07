import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MessagingController } from './messaging.controller';
import { MessagingService } from './messaging.service';
import { MessagingGateway } from './messaging.gateway';
import {
  Conversation,
  ConversationSchema,
} from '../common/schemas/conversation.schema';
import { Message, MessageSchema } from '../common/schemas/message.schema';
import { AuthModule } from '../auth/auth.module';
import { AdminEventsModule } from '../notifications/admin-events.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Conversation.name, schema: ConversationSchema },
      { name: Message.name, schema: MessageSchema },
    ]),
    AuthModule,
    // Module léger sans cycle → permet de créer des notifications « cloche »
    // (NOUVEAU_MESSAGE) sans réintroduire NotificationsModule (qui importe déjà
    // MessagingModule → cycle).
    AdminEventsModule,
  ],
  controllers: [MessagingController],
  providers: [MessagingService, MessagingGateway],
  exports: [MessagingService, MessagingGateway],
})
export class MessagingModule {}
