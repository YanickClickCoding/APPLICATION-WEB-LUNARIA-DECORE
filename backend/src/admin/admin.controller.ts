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

  /** Facturation : ventes encaissées de la période, avec marge et totaux. */
  @Get('billing')
  getBilling(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.adminService.getBilling({
      from,
      to,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  /** Classement des produits par bénéfice généré sur la période. */
  @Get('billing/products')
  getProductProfitability(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    return this.adminService.getProductProfitability({
      from,
      to,
      limit: limit ? Number(limit) : undefined,
    });
  }
}
