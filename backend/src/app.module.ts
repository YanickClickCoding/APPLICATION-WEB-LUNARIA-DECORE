import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CategoriesModule } from './categories/categories.module';
import { ProductsModule } from './products/products.module';
import { ServicesModule } from './services/services.module';
import { CartModule } from './cart/cart.module';
import { OrdersModule } from './orders/orders.module';
import { PlanningModule } from './planning/planning.module';
import { PaymentsModule } from './payments/payments.module';
import { DeliveryModule } from './delivery/delivery.module';
import { DeliveryZonesModule } from './delivery-zones/delivery-zones.module';
import { MessagingModule } from './messaging/messaging.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReviewsModule } from './reviews/reviews.module';
import { UploadModule } from './upload/upload.module';
import { AdminModule } from './admin/admin.module';
import { PromosModule } from './promos/promos.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { StockModule } from './stock/stock.module';
import { BlogModule } from './blog/blog.module';
import { BalloonColorsModule } from './balloon-colors/balloon-colors.module';
import { MailModule } from './mail/mail.module';
import { TransactionModule } from './common/transaction/transaction.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('MONGODB_URI'),
      }),
    }),
    // Transactions ACID (paiements, commandes, stock) — module global.
    TransactionModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    ScheduleModule.forRoot(),
    MailModule,
    AuthModule,
    UsersModule,
    CategoriesModule,
    ProductsModule,
    ServicesModule,
    CartModule,
    OrdersModule,
    PlanningModule,
    PaymentsModule,
    DeliveryModule,
    DeliveryZonesModule,
    MessagingModule,
    NotificationsModule,
    ReviewsModule,
    UploadModule,
    AdminModule,
    PromosModule,
    SuppliersModule,
    StockModule,
    BlogModule,
    BalloonColorsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Rate-limit par défaut (100 req/60s) sur toutes les routes ; les routes
    // sensibles (auth) resserrent la limite via @Throttle().
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
