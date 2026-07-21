import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { Order, OrderSchema } from '../common/schemas/order.schema';
import { Product, ProductSchema } from '../common/schemas/product.schema';
import { Payment, PaymentSchema } from '../common/schemas/payment.schema';
import {
  DecorationService,
  DecorationServiceSchema,
} from '../common/schemas/decoration-service.schema';
import { AuthModule } from '../auth/auth.module';
import { MessagingModule } from '../messaging/messaging.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { DeliveryZonesModule } from '../delivery-zones/delivery-zones.module';
import { PromosModule } from '../promos/promos.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      // Nécessaires au recalcul serveur des prix (anti-fraude) :
      { name: Product.name, schema: ProductSchema },
      { name: DecorationService.name, schema: DecorationServiceSchema },
      // Pour bloquer LIVRÉ tant que le paiement n'est pas confirmé.
      { name: Payment.name, schema: PaymentSchema },
    ]),
    AuthModule,
    MessagingModule,
    NotificationsModule,
    DeliveryZonesModule,
    PromosModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService, MongooseModule],
})
export class OrdersModule {}
