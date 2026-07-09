import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DeliveryZonesController } from './delivery-zones.controller';
import { DeliveryZonesService } from './delivery-zones.service';
import {
  DeliveryZone,
  DeliveryZoneSchema,
} from '../common/schemas/delivery-zone.schema';
import {
  DeliverySettings,
  DeliverySettingsSchema,
} from '../common/schemas/delivery-settings.schema';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: DeliveryZone.name, schema: DeliveryZoneSchema },
      { name: DeliverySettings.name, schema: DeliverySettingsSchema },
    ]),
    AuthModule,
  ],
  controllers: [DeliveryZonesController],
  providers: [DeliveryZonesService],
  exports: [DeliveryZonesService],
})
export class DeliveryZonesModule {}
