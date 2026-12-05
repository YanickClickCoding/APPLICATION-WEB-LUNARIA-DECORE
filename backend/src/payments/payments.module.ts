import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { SaspayClient } from './saspay.client';
import { Payment, PaymentSchema } from '../common/schemas/payment.schema';
import {
  DecorationPlanning,
  PlanningSchema,
} from '../common/schemas/planning.schema';
import { AuthModule } from '../auth/auth.module';
import { OrdersModule } from '../orders/orders.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { MessagingModule } from '../messaging/messaging.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Payment.name, schema: PaymentSchema },
      // Nécessaire pour vérifier propriété + montant d'un devis avant paiement.
      { name: DecorationPlanning.name, schema: PlanningSchema },
    ]),
    AuthModule,
    OrdersModule,
    NotificationsModule,
    UsersModule,
    MessagingModule,
  ],
  controllers: [PaymentsController],
  providers: [PaymentsService, SaspayClient],
  exports: [PaymentsService],
})
export class PaymentsModule {}
