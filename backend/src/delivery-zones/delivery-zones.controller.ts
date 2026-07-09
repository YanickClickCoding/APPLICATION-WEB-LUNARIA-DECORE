import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { DeliveryZonesService } from './delivery-zones.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('delivery-zones')
export class DeliveryZonesController {
  constructor(private zonesService: DeliveryZonesService) {}

  // ─── Public (checkout) ────────────────────────────────────────

  /** Autocomplétion des zones + tarif calculé. GET /delivery-zones/search?q=fid */
  @Get('search')
  search(@Query('q') q: string, @Query('limit') limit?: string) {
    return this.zonesService.search(q, limit ? Number(limit) : 8);
  }

  /** Tarif officiel d'une zone (source de vérité pour l'affichage). */
  @Get('quote/:id')
  quote(@Param('id') id: string) {
    return this.zonesService.quoteZone(id);
  }

  // ─── Réglages (admin) ─────────────────────────────────────────

  @Get('settings')
  getSettings() {
    return this.zonesService.getSettings();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch('settings')
  updateSettings(@Body() data: object) {
    return this.zonesService.updateSettings(data);
  }

  // ─── CRUD (admin) ─────────────────────────────────────────────

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin')
  findAllAdmin() {
    return this.zonesService.findAllAdmin();
  }

  /** Import « en un clic » des zones par défaut (sans console/ts-node). */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('seed-defaults')
  seedDefaults() {
    return this.zonesService.seedDefaults();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post()
  create(@Body() data: object) {
    return this.zonesService.create(data);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch(':id')
  update(@Param('id') id: string, @Body() data: object) {
    return this.zonesService.update(id, data);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.zonesService.remove(id);
  }
}
