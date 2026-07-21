import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PlanningController } from './planning.controller';
import { PlanningService } from './planning.service';
import {
  DecorationPlanning,
  PlanningSchema,
} from '../common/schemas/planning.schema';
import { User, UserSchema } from '../common/schemas/user.schema';
import { Payment, PaymentSchema } from '../common/schemas/payment.schema';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { MessagingModule } from '../messaging/messaging.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: DecorationPlanning.name, schema: PlanningSchema },
      { name: User.name, schema: UserSchema },
      { name: Payment.name, schema: PaymentSchema },
    ]),
    AuthModule,
    NotificationsModule,
    MessagingModule,
  ],
  controllers: [PlanningController],
  providers: [PlanningService],
  exports: [PlanningService],
})
export class PlanningModule {}
