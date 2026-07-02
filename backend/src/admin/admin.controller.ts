import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private adminService: AdminService) {}

  @Get('stats')
  getStats() {
    return this.adminService.getStats();
  }

  @Get('search')
  search(@Query('q') q: string) {
    return this.adminService.search(q ?? '');
  }

  @Get('revenue-trend')
  getRevenueTrend(@Query('days') days?: string) {
    return this.adminService.getRevenueTrend(days ? Number(days) : 30);
  }
}
