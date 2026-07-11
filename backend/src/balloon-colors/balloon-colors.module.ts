import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BalloonColorsController } from './balloon-colors.controller';
import { BalloonColorsService } from './balloon-colors.service';
import {
  BalloonColor,
  BalloonColorSchema,
} from '../common/schemas/balloon-color.schema';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: BalloonColor.name, schema: BalloonColorSchema },
    ]),
    AuthModule,
  ],
  controllers: [BalloonColorsController],
  providers: [BalloonColorsService],
  exports: [BalloonColorsService],
})
export class BalloonColorsModule {}
