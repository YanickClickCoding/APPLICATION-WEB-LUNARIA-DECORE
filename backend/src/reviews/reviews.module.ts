import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';
import { Review, ReviewSchema } from '../common/schemas/review.schema';
import { Order, OrderSchema } from '../common/schemas/order.schema';
import { Product, ProductSchema } from '../common/schemas/product.schema';
import {
  DecorationPlanning,
  PlanningSchema,
} from '../common/schemas/planning.schema';
import {
  DecorationService,
  DecorationServiceSchema,
} from '../common/schemas/decoration-service.schema';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Review.name, schema: ReviewSchema },
      { name: Order.name, schema: OrderSchema },
      { name: Product.name, schema: ProductSchema },
      { name: DecorationPlanning.name, schema: PlanningSchema },
      { name: DecorationService.name, schema: DecorationServiceSchema },
    ]),
    AuthModule,
    NotificationsModule,
  ],
  controllers: [ReviewsController],
  providers: [ReviewsService],
  exports: [ReviewsService],
})
export class ReviewsModule {}
