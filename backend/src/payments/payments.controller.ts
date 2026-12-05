import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { PaymentsService } from './payments.service';
import { InitiatePaymentDto } from './dto/initiate-payment.dto';
import { SaspayInitiateDto } from './dto/saspay-initiate.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from '../common/schemas/user.schema';

@Controller('payments')
export class PaymentsController {
  constructor(private paymentsService: PaymentsService) {}

  // ─── SasPay : envoie la demande de paiement sur le téléphone du client ──
  // Limité : chaque appel peut déclencher une demande sur un téléphone.
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Post('saspay/initiate')
  initiateSaspay(
    @CurrentUser() user: UserDocument,
    @Body() dto: SaspayInitiateDto,
  ) {
    return this.paymentsService.initiateSaspay(String(user._id), dto);
  }

  // ─── SasPay : état du paiement (interrogé en boucle par la page) ──────
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @Get('saspay/:id/status')
  saspayStatus(@Param('id') id: string, @CurrentUser() user: UserDocument) {
    return this.paymentsService.checkSaspay(id, String(user._id));
  }

  // ─── Webhook public SasPay (serveur→serveur, signé HMAC-SHA256) ──────
  @Post('saspay/webhook')
  @HttpCode(200)
  saspayWebhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-webhook-signature') signature: string,
    @Headers('x-webhook-timestamp') timestamp: string,
    @Body() body: { event?: string; data?: { id?: string } },
  ) {
    return this.paymentsService.handleSaspayWebhook(
      req.rawBody,
      { signature, timestamp },
      body,
    );
  }

  // ─── Cash : le client choisit de payer à la livraison / sur place ────
  // On crée une trace de paiement CASH EN_ATTENTE (encaissement confirmé plus
  // tard par l'admin). Aucun débit en ligne ici.
  @UseGuards(JwtAuthGuard)
  @Post('cash')
  initiateCash(
    @CurrentUser() user: UserDocument,
    @Body() dto: InitiatePaymentDto,
  ) {
    // Sans compte, paiement en ligne uniquement : les espèces à la livraison
    // ouvriraient la porte aux fausses commandes (aucun engagement du client).
    if (user.isGuest)
      throw new ForbiddenException(
        'Le paiement en espèces est réservé aux clients ayant un compte. Payez en ligne, ou créez votre compte.',
      );
    return this.paymentsService.initiateCash(String(user._id), dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  history(@CurrentUser() user: UserDocument) {
    return this.paymentsService.getHistory(String(user._id));
  }

  // ─── Admin ────────────────────────────────────────────────────
  // Déclaré avant `:id` pour éviter que le paramètre capture "admin".
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/all')
  findAll(
    @Query('page') page: number,
    @Query('limit') limit: number,
    @Query('status') status: string,
    @Query('method') method: string,
  ) {
    return this.paymentsService.findAll(page, limit, status, method);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/stats')
  adminStats() {
    return this.paymentsService.getAdminStats();
  }

  // ─── Confirmation CASH par SCAN du QR (admin en boutique) ────────────
  // Le QR du client encode /admin/encaisser/<token>. La page admin lit d'abord
  // les détails (GET) puis confirme (POST). Réservé aux admins.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('cash/confirm/:token')
  cashByToken(@Param('token') token: string) {
    return this.paymentsService.getCashByToken(token);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('cash/confirm/:token')
  confirmCashByToken(@Param('token') token: string) {
    return this.paymentsService.confirmCashByToken(token);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch(':id/confirm')
  confirmManual(@Param('id') id: string) {
    return this.paymentsService.confirmManual(id);
  }

  // ─── Encaissement CASH direct sur une commande (fiche commande admin) ─
  // Crée/confirme un paiement espèces pour la commande et le lie, ce qui
  // débloque le passage à « Livré ». Montant dérivé serveur (order.total).
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('orders/:orderId/cash')
  recordCashForOrder(@Param('orderId') orderId: string) {
    return this.paymentsService.recordCashForOrder(orderId);
  }

  // ─── Encaissement CASH direct sur une planification (fiche admin) ─────
  // Confirme l'acompte/solde espèces d'un devis et le lie, ce qui débloque
  // « Marquer comme terminé ». Montant dérivé serveur (acompte 30 % / solde).
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('plannings/:planningId/cash')
  recordCashForPlanning(@Param('planningId') planningId: string) {
    return this.paymentsService.recordCashForPlanning(planningId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch(':id/refund')
  refund(@Param('id') id: string) {
    return this.paymentsService.refund(id);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id')
  getOne(@Param('id') id: string, @CurrentUser() user: UserDocument) {
    const userId = user.role === 'ADMIN' ? undefined : String(user._id);
    return this.paymentsService.getById(id, userId);
  }
}
