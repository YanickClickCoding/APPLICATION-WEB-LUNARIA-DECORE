import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { PromosService } from './promos.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from '../common/schemas/user.schema';

/**
 * Les codes promo sont limités à un usage par compte : un invité pourrait
 * contourner la limite en recommandant sous un nouveau compte invité.
 */
export const GUEST_PROMO_MESSAGE =
  'Les codes promo sont réservés aux clients ayant un compte. Créez votre compte pour en profiter.';

@Controller('promos')
export class PromosController {
  constructor(private promosService: PromosService) {}

  @UseGuards(JwtAuthGuard)
  @Post('validate')
  validate(
    @CurrentUser() user: UserDocument,
    @Body() body: { code: string; orderAmount: number },
  ) {
    if (user.isGuest) throw new ForbiddenException(GUEST_PROMO_MESSAGE);
    return this.promosService.validate(
      body.code,
      body.orderAmount,
      String(user._id),
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get()
  findAll() {
    return this.promosService.findAll();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post()
  create(@Body() data: object) {
    return this.promosService.create(data);
  }

  // Actions groupées depuis la liste admin (codes cochés).
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('bulk')
  bulk(@Body() body: { ids?: unknown; action?: unknown }) {
    return this.promosService.bulkAction(body?.ids, body?.action);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch(':id')
  update(@Param('id') id: string, @Body() data: Record<string, unknown>) {
    return this.promosService.update(id, data);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.promosService.remove(id);
  }
}
