import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { InitiatePaymentDto } from './dto/initiate-payment.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from '../common/schemas/user.schema';

@Controller('payments')
export class PaymentsController {
  constructor(private paymentsService: PaymentsService) {}

  // ─── KKiaPay : prépare le paiement, renvoie de quoi ouvrir le widget ──
  @UseGuards(JwtAuthGuard)
  @Post('kkiapay/initiate')
  initiateKkiapay(
    @CurrentUser() user: UserDocument,
    @Body() dto: InitiatePaymentDto,
  ) {
    return this.paymentsService.initiateKkiapay(String(user._id), dto);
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

  // ─── KKiaPay : vérification serveur après retour du widget ───────────
  @UseGuards(JwtAuthGuard)
  @Post('kkiapay/verify')
  verifyKkiapay(
    @CurrentUser() user: UserDocument,
    @Body() body: { paymentId: string; transactionId: string },
  ) {
    return this.paymentsService.verifyKkiapay(
      body.paymentId,
      body.transactionId,
      String(user._id),
    );
  }

  // ─── Webhook public (appelé par KKiaPay serveur→serveur) ─────────────
  @Post('kkiapay/webhook')
  kkiapayWebhook(
    @Body()
    body: {
      transactionId?: string;
      transaction_id?: string;
      data?: string;
      paymentId?: string;
    },
  ) {
    return this.paymentsService.handleWebhook(
      body.transactionId || body.transaction_id || '',
      body.data || body.paymentId,
    );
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
