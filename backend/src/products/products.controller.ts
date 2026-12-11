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
import { ProductsService } from './products.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('products')
export class ProductsController {
  constructor(private productsService: ProductsService) {}

  @Get()
  findAll(
    @Query('category') category: string,
    @Query('search') search: string,
    @Query('minPrice') minPrice: number,
    @Query('maxPrice') maxPrice: number,
    @Query('page') page: number,
    @Query('limit') limit: number,
    @Query('sort') sort: 'popular' | 'price-asc' | 'price-desc' | 'recent',
  ) {
    return this.productsService.findAll({
      category,
      search,
      minPrice,
      maxPrice,
      page,
      limit,
      sort,
    });
  }

  @Get('featured')
  findFeatured() {
    return this.productsService.findFeatured();
  }

  @Get('slug/:slug')
  findBySlug(@Param('slug') slug: string) {
    return this.productsService.findBySlug(slug);
  }

  // ── Routes ADMIN ──
  // Les routes publiques ci-dessus masquent `costPrice` (donnée commerciale).
  // L'admin a besoin de le lire pour éditer ses fiches : ces deux routes
  // renvoient le document complet, derrière le garde de rôle.
  // IMPORTANT : déclarées AVANT `@Get(':id')`, sinon « admin » serait capturé
  // comme un identifiant de produit par la route générique.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/all')
  findAllAdmin(
    @Query('category') category: string,
    @Query('search') search: string,
    @Query('page') page: number,
    @Query('limit') limit: number,
    @Query('sort') sort: 'popular' | 'price-asc' | 'price-desc' | 'recent',
  ) {
    return this.productsService.findAll(
      { category, search, page, limit, sort },
      true,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/:id')
  findByIdAdmin(@Param('id') id: string) {
    return this.productsService.findById(id, true);
  }

  @Get(':id')
  findById(@Param('id') id: string) {
    return this.productsService.findById(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post()
  create(@Body() data: object) {
    return this.productsService.create(data);
  }

  // Actions groupées depuis la liste admin (lignes cochées).
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('bulk')
  bulk(@Body() body: { ids?: unknown; action?: unknown }) {
    return this.productsService.bulkAction(body?.ids, body?.action);
  }

  // Recalcule le stock global (et par taille) de tous les produits ballon depuis
  // leur stockByColor — répare les totaux figés à 0 des anciens produits.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('recompute-balloon-stock')
  recomputeBalloonStock() {
    return this.productsService.recomputeBalloonStock();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch(':id')
  update(@Param('id') id: string, @Body() data: object) {
    return this.productsService.update(id, data);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Delete(':id')
  archive(@Param('id') id: string) {
    return this.productsService.archive(id);
  }
}
