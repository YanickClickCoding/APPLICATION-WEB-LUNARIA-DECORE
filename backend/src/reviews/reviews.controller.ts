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
import { ReviewsService } from './reviews.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from '../common/schemas/user.schema';

@Controller('reviews')
export class ReviewsController {
  constructor(private reviewsService: ReviewsService) {}

  /** Public : avis approuvés récents (accueil / témoignages). */
  @Get('public')
  publicApproved(@Query('limit') limit?: string) {
    return this.reviewsService.findApprovedPublic(limit ? Number(limit) : 6);
  }

  @Get('product/:id')
  byProduct(@Param('id') id: string) {
    return this.reviewsService.findByProduct(id);
  }

  /** Les avis du client connecté. */
  @UseGuards(JwtAuthGuard)
  @Get('mine')
  mine(@CurrentUser() user: UserDocument) {
    return this.reviewsService.findMine(String(user._id));
  }

  /** IDs des commandes livrées du client pouvant encore recevoir un avis. */
  @UseGuards(JwtAuthGuard)
  @Get('reviewable-orders')
  reviewableOrders(@CurrentUser() user: UserDocument) {
    return this.reviewsService.reviewableOrderIds(String(user._id));
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@CurrentUser() user: UserDocument, @Body() body: object) {
    return this.reviewsService.create(String(user._id), body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get()
  findAll(@Query() _q: object) {
    return this.reviewsService.findAll();
  }

  /** Diagnostic (admin) : produits reliés aux commandes notées, pour comprendre
   *  pourquoi un avis n'apparaît pas sur une fiche produit. */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('diagnostic')
  diagnostic() {
    return this.reviewsService.diagnostic();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch(':id/approve')
  approve(@Param('id') id: string) {
    return this.reviewsService.approve(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.reviewsService.remove(id);
  }
}
