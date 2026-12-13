import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { randomBytes, randomUUID } from 'crypto';
import { Payment, PaymentDocument } from '../common/schemas/payment.schema';
import {
  DecorationPlanning,
  PlanningDocument,
} from '../common/schemas/planning.schema';
import {
  TransactionService,
  isDuplicateKeyError,
} from '../common/transaction/transaction.service';
import { refMatch } from '../common/ref-match';
import { OrdersService, OrderStatusEvent } from '../orders/orders.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { MailService } from '../mail/mail.service';
import { MessagingGateway } from '../messaging/messaging.gateway';
import { InitiatePaymentDto } from './dto/initiate-payment.dto';
import { SaspayInitiateDto } from './dto/saspay-initiate.dto';
import {
  NETWORK_LABELS,
  SaspayClient,
  SaspayError,
  type SaspayNetwork,
  type SaspayTransaction,
  type SoftpayResult,
} from './saspay.client';

/** Part minimale du devis à verser pour réserver l'événement (acompte). */
export const PLANNING_DEPOSIT_RATE = 0.3;

/** Délai minimal entre deux envois de demande au même numéro / réseau. */
const RESEND_COOLDOWN_MS = 20_000;
/** Montant minimum accepté par SasPay (XOF). */
const SASPAY_MIN_AMOUNT = 200;

/** Message renvoyé quand un transactionId déjà utilisé est rejoué. */
const REPLAY_MESSAGE =
  'Cette transaction a déjà servi à confirmer un autre paiement.';

/** Statuts depuis lesquels un paiement ne peut plus être confirmé. */
const FINAL_STATUSES = ['CONFIRME', 'REMBOURSE'];

/** Effets temps réel d'une confirmation, à déclencher APRÈS commit. */
interface ConfirmationEffects {
  order: OrderStatusEvent | null;
  planning: {
    planningId: string;
    clientId: string;
    planningNumber: string;
  } | null;
}

/** Résultat d'une confirmation transactionnelle. */
interface ConfirmationResult {
  payment: PaymentDocument;
  effects: ConfirmationEffects;
}

/** Référence interne unique (l'horodatage seul collisionne sous charge). */
function makeRef(prefix: string) {
  return `${prefix}-${Date.now()}-${randomBytes(3).toString('hex')}`;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger('Paiements');
  constructor(
    @InjectModel(Payment.name) private paymentModel: Model<PaymentDocument>,
    @InjectModel(DecorationPlanning.name)
    private planningModel: Model<PlanningDocument>,
    private config: ConfigService,
    private orders: OrdersService,
    private notifications: NotificationsService,
    private users: UsersService,
    private mail: MailService,
    private gateway: MessagingGateway,
    private tx: TransactionService,
    private saspay: SaspayClient,
  ) {}

  /**
   * Notifie (une seule fois) l'admin d'un paiement reçu et le client que son
   * paiement est confirmé. Tolérant aux erreurs : ne bloque jamais le paiement.
   */
  private async notifyPaymentConfirmed(payment: PaymentDocument) {
    const amount = Number(payment.amount).toLocaleString('fr-FR');
    // Admin : nouveau paiement reçu
    this.notifications
      .createForAdmins({
        type: 'NOUVEAU_PAIEMENT',
        title: 'Paiement reçu',
        body: `${amount} FCFA · ${payment.type ?? 'Paiement'} confirmé`,
        link: '/admin/paiements',
        data: {
          paymentId: String(payment._id),
          orderId: String(payment.order ?? ''),
        },
        dedupeKey: `payment-new:${String(payment._id)}`,
      })
      .catch(() => {});
    // Admin : bénéfice de la vente (une notif par admin, chacune avec son
    // propre état « lu » — cf. notifyProfit).
    this.notifyProfit(payment).catch(() => {});
    // Client : son paiement est confirmé
    if (payment.client) {
      this.notifications
        .createForUser(String(payment.client), {
          type: 'PAIEMENT_CONFIRME',
          title: 'Paiement confirmé',
          body: `Votre paiement de ${amount} FCFA a bien été reçu. Merci !`,
          link: '/compte/commandes',
          data: {
            paymentId: String(payment._id),
            orderId: String(payment.order ?? ''),
          },
          dedupeKey: `payment-confirmed:${String(payment._id)}`,
        })
        .catch(() => {});

      // Reçu par email (non bloquant). On récupère l'email/prénom du client et,
      // si disponible, le numéro de la commande liée.
      this.sendReceiptEmail(payment).catch(() => {});
    }
  }

  /**
   * Notifie les admins du bénéfice réalisé sur une vente encaissée.
   *
   * Une notification est créée PAR admin (createForAdmins) : chacun a son propre
   * état lu/non-lu, donc l'ouverture par l'un ne la fait pas disparaître chez
   * les autres — c'est le comportement attendu.
   *
   * Ne concerne que les paiements de COMMANDE : un acompte de planification
   * porte sur un devis d'événement, qui n'a pas de coût de marchandise.
   */
  private async notifyProfit(payment: PaymentDocument) {
    if (!payment.order) return;
    const order = await this.orders
      .findById(String(payment.order))
      .catch(() => null);
    if (!order) return;

    const profit = Number(order.profit) || 0;
    const revenue = Number(order.subtotal) - Number(order.discount ?? 0);
    // Marge en % du chiffre d'affaires réalisé (hors livraison).
    const margin = revenue > 0 ? Math.round((profit / revenue) * 100) : 0;
    const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');
    const perte = profit < 0;

    await this.notifications.createForAdmins({
      type: 'BENEFICE_VENTE',
      title: perte
        ? `Perte sur ${order.orderNumber}`
        : `Bénéfice sur ${order.orderNumber}`,
      // Le drapeau `profitIncomplete` est explicite : sans coût d'achat sur
      // certains articles, le chiffre est surévalué. Mieux vaut l'annoncer que
      // laisser croire à un bénéfice exact.
      body: order.profitIncomplete
        ? `${perte ? '−' : '+'}${fmt(Math.abs(profit))} FCFA (partiel : prix d'achat manquant sur un article)`
        : `${perte ? '−' : '+'}${fmt(Math.abs(profit))} FCFA · marge ${margin} %`,
      link: `/admin/facturation?commande=${String(order._id)}`,
      data: {
        orderId: String(order._id),
        orderNumber: order.orderNumber,
        profit,
        margin,
        incomplete: !!order.profitIncomplete,
      },
      // Une seule notif de bénéfice par commande, même si le paiement est
      // vérifié plusieurs fois (webhook + page de paiement, double confirmation espèces).
      dedupeKey: `order-profit:${String(order._id)}`,
    });
  }

  /** Envoie le reçu de paiement au client. Tolérant : n'interrompt jamais le flux. */
  private async sendReceiptEmail(payment: PaymentDocument) {
    const user = await this.users
      .findById(String(payment.client))
      .catch(() => null);
    if (!user?.email) return;

    let orderNumber = String(payment.order ?? '');
    try {
      if (payment.order) {
        const order = await this.orders.findById(String(payment.order));
        orderNumber = order?.orderNumber || orderNumber;
      }
    } catch {
      /* pas grave : on garde l'identifiant brut */
    }

    await this.mail.sendPaymentReceipt(user.email, {
      firstName: user.firstName,
      orderNumber: orderNumber || '—',
      amount: Number(payment.amount),
    });
  }

  // ─── Noyau transactionnel de confirmation ─────────────────────────
  //
  // TOUS les chemins qui passent un paiement à CONFIRME (vérif SasPay,
  // webhook, QR espèces, confirmation manuelle, encaissement depuis la fiche
  // commande / planification) passent par ces méthodes, dans une transaction
  // ACID : paiement + commande + devis sont écrits ensemble ou pas du tout.

  /**
   * « Réclame » la confirmation d'un paiement de façon atomique : la mise à
   * jour ne s'applique que si le paiement n'est pas déjà CONFIRME/REMBOURSE.
   * Deux confirmations simultanées du même paiement → une seule gagne (l'autre
   * reçoit null). Avant : lecture du statut puis écriture = les deux passaient,
   * et l'acompte d'un devis pouvait être compté deux fois.
   *
   * Anti-rejeu : si un transactionId est fourni, on vérifie (après écriture,
   * dans la transaction) qu'aucun AUTRE paiement confirmé ne le porte déjà ;
   * sinon on lève une erreur → rollback. L'index unique partiel
   * `uniq_confirmed_transaction` couvre en plus le cas strictement simultané.
   */
  private async claimConfirmation(
    session: ClientSession | undefined,
    filter: Record<string, unknown>,
    set: Record<string, unknown> = {},
  ): Promise<PaymentDocument | null> {
    const payment = await this.paymentModel.findOneAndUpdate(
      { ...filter, status: { $nin: FINAL_STATUSES } },
      {
        $set: { ...set, status: 'CONFIRME', paidAt: new Date() },
        $unset: { failReason: 1 },
      },
      { returnDocument: 'after', session },
    );
    if (!payment) return null;

    const transactionId = set.transactionId as string | undefined;
    if (transactionId) {
      const uses = await this.paymentModel
        .countDocuments({ transactionId, status: 'CONFIRME' })
        .session(session ?? null);
      if (uses > 1) throw new BadRequestException(REPLAY_MESSAGE);
    }
    return payment;
  }

  /**
   * Répercute un paiement confirmé sur la commande et/ou le devis liés, DANS la
   * transaction. Une erreur ici annule aussi la confirmation du paiement
   * (avant, ces erreurs étaient avalées : paiement confirmé mais commande
   * restée « en attente »).
   */
  private async applyLinkedInTx(
    session: ClientSession | undefined,
    payment: PaymentDocument,
  ): Promise<ConfirmationEffects> {
    const order = payment.order
      ? await this.orders.markPaidInTx(
          String(payment.order),
          payment._id,
          payment.method,
          session,
        )
      : null;
    const planning = payment.planning
      ? await this.applyPlanningPaymentInTx(session, payment)
      : null;
    return { order, planning };
  }

  /**
   * Cumule le montant sur le devis (paidAmount), rattache le paiement et
   * confirme la planification (DEVIS_ACCEPTE → CONFIRME) — sans jamais écraser
   * un statut plus avancé ni ressusciter un devis annulé/refusé. Le paiement
   * n'est confirmé qu'une seule fois (claimConfirmation), donc le montant
   * n'est cumulé qu'une seule fois.
   */
  private async applyPlanningPaymentInTx(
    session: ClientSession | undefined,
    payment: PaymentDocument,
  ): Promise<ConfirmationEffects['planning']> {
    const planning = await this.planningModel
      .findById(payment.planning)
      .session(session ?? null);
    if (!planning) return null;
    // Ceinture et bretelles : ne recompte pas un paiement déjà rattaché.
    if (String(planning.payment) !== String(payment._id)) {
      planning.paidAmount =
        (Number(planning.paidAmount) || 0) + Number(payment.amount);
    }
    planning.payment = payment._id;
    const confirmedNow = planning.status === 'DEVIS_ACCEPTE';
    if (confirmedNow) {
      planning.status = 'CONFIRME';
      planning.statusHistory.push({
        status: 'CONFIRME',
        date: new Date(),
        note:
          payment.method === 'CASH'
            ? 'Acompte réglé en espèces'
            : 'Acompte réglé en ligne',
      });
    }
    await planning.save({ session });
    return confirmedNow
      ? {
          planningId: String(planning._id),
          clientId: String(planning.client),
          planningNumber: planning.planningNumber,
        }
      : null;
  }

  /**
   * Confirme dans une transaction le paiement désigné par `filter` et
   * répercute sur commande/devis. Renvoie null si le paiement était déjà
   * confirmé/remboursé (aucune écriture). Les erreurs « clé dupliquée » sur
   * transactionId (rejeu strictement simultané) sont traduites en REPLAY.
   */
  private async confirmInTx(
    filter: Record<string, unknown>,
    set: Record<string, unknown> = {},
  ): Promise<ConfirmationResult | null> {
    try {
      return await this.tx.run(async (session) => {
        const payment = await this.claimConfirmation(session, filter, set);
        if (!payment) return null;
        const effects = await this.applyLinkedInTx(session, payment);
        return { payment, effects };
      });
    } catch (err) {
      if (isDuplicateKeyError(err, 'transactionId'))
        throw new BadRequestException(REPLAY_MESSAGE);
      throw err;
    }
  }

  /**
   * Effets de bord d'une confirmation, APRÈS commit uniquement (la fonction de
   * transaction pouvant être rejouée) : temps réel commande/devis, notifs,
   * reçu par email.
   */
  private async afterConfirmed(result: ConfirmationResult) {
    this.orders.emitStatus(result.effects.order);
    const p = result.effects.planning;
    if (p) {
      const evt = {
        planningId: p.planningId,
        status: 'CONFIRME',
        planningNumber: p.planningNumber,
      };
      this.gateway.notifyPlanningStatus(p.clientId, evt);
      this.gateway.notifyAdmins('planning_status', evt);
      this.notifications
        .createForUser(p.clientId, {
          type: 'PLANNING_CONFIRME',
          title: 'Événement confirmé',
          body: `${p.planningNumber} · date réservée`,
          link: `/compte/planification/${p.planningId}`,
          data: { planningId: p.planningId },
          dedupeKey: `planning-confirmed:${p.planningId}`,
        })
        .catch(() => {});
    }
    await this.notifyPaymentConfirmed(result.payment);
  }

  /**
   * Marque un paiement en échec — sans JAMAIS rétrograder un paiement déjà
   * confirmé/remboursé (avant : une vérification ratée concurrente pouvait
   * repasser un paiement confirmé en ECHOUE).
   */
  private async markFailed(paymentId: Types.ObjectId, reason: string) {
    await this.paymentModel.updateOne(
      { _id: paymentId, status: { $nin: FINAL_STATUSES } },
      { $set: { status: 'ECHOUE', failReason: reason } },
    );
  }

  /** Paiement introuvable (ou id mal formé) → 404 clair, pas de CastError 500. */
  private async loadPayment(id: string) {
    if (typeof id !== 'string' || !Types.ObjectId.isValid(id))
      throw new NotFoundException('Paiement introuvable');
    const payment = await this.paymentModel.findById(id);
    if (!payment) throw new NotFoundException('Paiement introuvable');
    return payment;
  }

  /**
   * Portée « même client + même commande/devis » pour retrouver une trace en
   * attente, tolérante aux deux formes de référence (chaîne / ObjectId).
   */
  private pendingScope(userId: string, dto: InitiatePaymentDto) {
    return {
      client: refMatch(userId),
      order: dto.orderId ? refMatch(dto.orderId) : null,
      planning: dto.planningId ? refMatch(dto.planningId) : null,
    };
  }

  /**
   * Dérive le montant à payer (commande OU planification), côté serveur, avec
   * toutes les vérifications de propriété/statut. Partagé par le paiement en
   * ligne (SasPay) et le paiement cash — le montant n'est JAMAIS pris du client.
   */
  private async resolvePayableAmount(
    userId: string,
    dto: InitiatePaymentDto,
  ): Promise<number> {
    if (dto.orderId) {
      // findById(id, userId) vérifie que la commande appartient bien au client.
      const order = await this.orders.findById(dto.orderId, userId);
      if (order.status === 'ANNULE')
        throw new BadRequestException('Cette commande a été annulée.');
      // refMatch : sans lui, un paiement en ligne (order stocké en chaîne)
      // n'était pas vu → on pouvait repayer une commande déjà payée.
      const alreadyPaid = await this.paymentModel.exists({
        order: refMatch(order._id),
        status: 'CONFIRME',
      });
      if (alreadyPaid)
        throw new BadRequestException('Cette commande est déjà payée.');
      return Number(order.total);
    }
    if (dto.planningId) {
      const planning = await this.planningModel.findById(dto.planningId);
      if (!planning) throw new NotFoundException('Planification introuvable');
      if (String(planning.client) !== userId)
        throw new ForbiddenException('Accès refusé');
      const quoteAmount = Number(planning.quote?.amount) || 0;
      if (quoteAmount <= 0)
        throw new BadRequestException(
          'Aucun devis à payer pour cette planification.',
        );
      // On ne paie qu'un devis ACCEPTÉ (ou déjà en cours de règlement). Refuse
      // un devis simplement envoyé/refusé/annulé.
      if (!['DEVIS_ACCEPTE', 'CONFIRME', 'EN_COURS'].includes(planning.status))
        throw new BadRequestException(
          "Ce devis doit d'abord être accepté avant paiement.",
        );
      const paid = Number(planning.paidAmount) || 0;
      const remaining = Math.max(0, quoteAmount - paid);
      if (remaining <= 0)
        throw new BadRequestException('Ce devis est déjà entièrement réglé.');
      // Montant par défaut = acompte (30 % du devis) borné au solde restant ;
      // sinon montant demandé, jamais au-delà du solde.
      const deposit = Math.min(
        Math.round(quoteAmount * PLANNING_DEPOSIT_RATE),
        remaining,
      );
      const asked = Number(dto.amount) || deposit;
      return Math.min(asked, remaining);
    }
    throw new BadRequestException('Commande ou planification requise.');
  }

  // ─── 1. Paiement Mobile Money SasPay ──────────────────────────────
  //
  // Parcours : le client choisit son réseau (MTN, Moov, Celtiis) et son numéro
  // → le serveur demande à SasPay d'envoyer la demande de paiement sur ce
  // téléphone → le client la valide avec son code secret → la page interroge
  // checkSaspay() jusqu'au résultat ; le webhook signé sert de filet de
  // sécurité si la page est fermée. Le succès n'est JAMAIS cru sur parole :
  // il est toujours relu auprès de SasPay (verify) avant confirmation.

  /**
   * Envoie (ou renvoie) la demande de paiement Mobile Money.
   *
   * Sécurité : montant dérivé serveur (resolvePayableAmount), propriété de la
   * commande / du devis vérifiée, clé d'idempotence par tentative. Une seule
   * trace SASPAY par commande/devis (réutilisée d'une tentative à l'autre).
   * Avant de renvoyer une demande, on vérifie que la précédente n'a pas été
   * payée entre-temps : jamais deux débits pour une même commande.
   */
  async initiateSaspay(userId: string, dto: SaspayInitiateDto) {
    if (!this.saspay.configured)
      throw new ServiceUnavailableException(
        'Le paiement en ligne est momentanément indisponible. Réessayez plus tard ou contactez-nous.',
      );
    const amount = await this.resolvePayableAmount(userId, dto);
    if (!amount || amount <= 0)
      throw new BadRequestException('Montant invalide');
    // Minimum imposé par SasPay : refusé ici avec un message clair plutôt
    // qu'un échec renvoyé par le prestataire après coup.
    if (amount < SASPAY_MIN_AMOUNT)
      throw new BadRequestException(
        `Le paiement Mobile Money n'est possible qu'à partir de ${SASPAY_MIN_AMOUNT} F.`,
      );

    let payment: PaymentDocument | null = await this.paymentModel.findOne({
      ...this.pendingScope(userId, dto),
      method: 'SASPAY',
      status: { $in: ['EN_ATTENTE', 'ECHOUE'] },
    });

    if (payment?.providerRefs?.length) {
      // La tentative précédente a peut-être abouti (client qui a validé puis
      // recliqué « Renvoyer ») : on la confirme au lieu de redébiter.
      const state = await this.syncSaspay(payment);
      if (state.status === 'CONFIRME') return this.saspayView(state.payment);
      payment = state.payment;
      // Anti-rafale : une demande vient de partir sur le même numéro/réseau.
      const recent =
        payment.status === 'EN_ATTENTE' &&
        payment.lastAttemptAt &&
        Date.now() - payment.lastAttemptAt.getTime() < RESEND_COOLDOWN_MS &&
        payment.phone === dto.phone &&
        payment.network === dto.network;
      if (recent) return this.saspayView(payment);
    }

    if (!payment) {
      const ref = makeRef('LUN-SAS');
      payment = await this.paymentModel.create({
        client: userId,
        order: dto.orderId,
        planning: dto.planningId,
        amount,
        method: 'SASPAY',
        type: dto.type,
        phone: dto.phone,
        network: dto.network,
        externalRef: ref,
        paymentNumber: ref,
        status: 'EN_ATTENTE',
      });
    }

    const user = await this.users.findById(userId).catch(() => null);
    const description = dto.orderId
      ? 'Commande LUNARIA Décoration'
      : dto.type === 'SOLDE'
        ? 'Solde événement LUNARIA Décoration'
        : 'Acompte événement LUNARIA Décoration';

    let result: SoftpayResult;
    try {
      result = await this.saspay.softpay(
        {
          amount,
          network: dto.network,
          phone: dto.phone,
          description,
          customer: {
            ...(user?.email && !user.isGuest ? { email: user.email } : {}),
            // Prénom par défaut « Client » d'un invité : inutile chez SasPay.
            ...(user?.firstName &&
            !(user.isGuest && user.firstName === 'Client')
              ? { first_name: user.firstName }
              : {}),
            ...(user?.lastName ? { last_name: user.lastName } : {}),
          },
          returnUrl: this.returnUrl(String(payment._id)),
        },
        randomUUID(),
      );
    } catch (err) {
      if (err instanceof SaspayError) {
        if (err.httpStatus >= 500)
          throw new ServiceUnavailableException(err.message);
        throw new BadRequestException(err.message);
      }
      throw err;
    }

    const updated = await this.paymentModel.findOneAndUpdate(
      { _id: payment._id, status: { $nin: FINAL_STATUSES } },
      {
        $set: {
          status: 'EN_ATTENTE',
          amount,
          phone: dto.phone,
          network: dto.network,
          lastAttemptAt: new Date(),
        },
        $unset: { failReason: 1 },
        $push: { providerRefs: result.id },
      },
      { returnDocument: 'after' },
    );
    if (!updated)
      return this.saspayView(await this.loadPayment(String(payment._id)));
    return this.saspayView(updated, result.checkout_url || undefined);
  }

  /**
   * État d'un paiement SasPay pour la page de paiement (appelé en boucle) :
   * relit le statut réel chez SasPay tant qu'il est en attente.
   */
  async checkSaspay(paymentId: string, userId?: string) {
    const payment = await this.loadPayment(paymentId);
    if (userId && String(payment.client) !== userId)
      throw new ForbiddenException('Accès refusé');
    if (payment.method !== 'SASPAY')
      throw new BadRequestException('Ce paiement ne se règle pas en ligne.');
    const state = await this.syncSaspay(payment);
    return this.saspayView(state.payment);
  }

  /**
   * Webhook SasPay (serveur → serveur), signé HMAC-SHA256. Le contenu n'est
   * qu'un signal : le paiement est retrouvé par l'id SasPay enregistré à
   * l'envoi (jamais deviné) puis son statut est RELU auprès de SasPay.
   * Une erreur technique remonte en 5xx pour que SasPay relivre plus tard.
   */
  handleSaspayWebhook(
    rawBody: Buffer | undefined,
    headers: { signature?: string; timestamp?: string },
    body: { event?: string; data?: { id?: string } },
  ) {
    const event = String(body?.event ?? '');
    const id = body?.data?.id;
    const signed = this.saspay.verifyWebhook(
      rawBody,
      headers.signature,
      headers.timestamp,
    );
    // Événement sans effet chez nous (webhook.test, vérification lancée par
    // SasPay à la réactivation, retraits…) : on répond 200 même si la
    // signature ne correspond pas, pour que l'adresse soit jugée « en ligne ».
    // Aucune action n'est faite : seuls les événements transaction.* avec une
    // signature valide touchent aux paiements.
    if (!event.startsWith('transaction.') || typeof id !== 'string' || !id)
      return { ok: true };
    if (!signed) throw new UnauthorizedException('Signature invalide');
    // Accusé de réception IMMÉDIAT : SasPay coupe chaque livraison au bout de
    // 15 s et désactive le webhook après des échecs répétés. Or la
    // synchronisation interroge SasPay (jusqu'à 5 tentatives, 20 s chacune
    // au pire). Elle se fait donc après la réponse ; si elle échoue, le
    // suivi de la page de paiement (polling) prend le relais.
    setImmediate(() => {
      void this.processSaspayWebhook(id).catch((err: unknown) =>
        this.logger.error(
          `Webhook SasPay ${event} ${id} : ${err instanceof Error ? err.message : String(err)}`,
        ),
      );
    });
    return { ok: true };
  }

  private async processSaspayWebhook(id: string) {
    const payment = await this.paymentModel.findOne({
      providerRefs: id,
      method: 'SASPAY',
    });
    if (!payment) return;
    await this.syncSaspay(payment);
  }

  /**
   * Cœur de la synchronisation : interroge SasPay sur les tentatives (la plus
   * récente d'abord). Un SUCCESS au bon montant confirme le paiement dans une
   * transaction ACID (commande / devis compris) ; un échec définitif de la
   * dernière tentative le marque ECHOUE avec la raison. Sinon, il reste en
   * attente.
   */
  private async syncSaspay(
    payment: PaymentDocument,
  ): Promise<{ status: string; payment: PaymentDocument }> {
    if (payment.status === 'CONFIRME' || payment.status === 'REMBOURSE')
      return { status: payment.status, payment };
    const refs = [...(payment.providerRefs ?? [])].reverse().slice(0, 5);
    if (!refs.length) return { status: payment.status, payment };

    let latest: SaspayTransaction | null = null;
    for (const ref of refs) {
      let tx: SaspayTransaction;
      try {
        tx = await this.saspay.verify(ref);
      } catch {
        // SasPay injoignable : on garde l'état courant, on réessaiera.
        continue;
      }
      latest ??= tx;
      if (String(tx.status).toUpperCase() !== 'SUCCESS') continue;

      if (!this.saspayAmountMatches(tx, Number(payment.amount))) {
        await this.markFailed(
          payment._id,
          `Montant incohérent : attendu ${payment.amount}, SasPay ${tx.amount ?? tx.net_amount}`,
        );
        return {
          status: 'ECHOUE',
          payment: await this.loadPayment(String(payment._id)),
        };
      }
      let result: ConfirmationResult | null;
      try {
        result = await this.confirmInTx(
          { _id: payment._id },
          { transactionId: tx.id, metadata: tx },
        );
      } catch (err) {
        // Transaction SasPay déjà utilisée par un AUTRE paiement : refus net,
        // tracé en échec (ne doit jamais arriver, les ids étant propres à
        // chaque tentative — garde-fou anti-rejeu).
        if (
          err instanceof BadRequestException &&
          err.message === REPLAY_MESSAGE
        ) {
          await this.markFailed(payment._id, REPLAY_MESSAGE);
          const failed = await this.loadPayment(String(payment._id));
          return { status: failed.status, payment: failed };
        }
        throw err;
      }
      if (result) await this.afterConfirmed(result);
      const fresh = await this.loadPayment(String(payment._id));
      return { status: fresh.status, payment: fresh };
    }

    const s = String(latest?.status ?? '').toUpperCase();
    if (latest && (s === 'FAILED' || s === 'CANCELLED')) {
      await this.markFailed(
        payment._id,
        typeof latest.message === 'string' && latest.message
          ? latest.message
          : 'Paiement refusé ou annulé sur le téléphone.',
      );
      const fresh = await this.loadPayment(String(payment._id));
      return { status: fresh.status, payment: fresh };
    }
    return { status: payment.status, payment };
  }

  /**
   * Le montant encaissé doit correspondre au montant attendu. Selon le mode
   * de frais SasPay, le montant de base figure dans `amount` ou `net_amount`
   * (`charged` = ce que le payeur a réellement versé, frais compris).
   */
  private saspayAmountMatches(tx: SaspayTransaction, expected: number) {
    return [tx.amount, tx.net_amount, tx.charged]
      .filter((v) => v !== undefined && v !== null && v !== '')
      .some((v) => Math.round(Number(v)) === Math.round(expected));
  }

  /** URL de retour (réseaux qui redirigent vers une page de paiement). */
  private returnUrl(paymentId: string) {
    const front = (this.config.get<string>('FRONTEND_URL') ?? '')
      .split(',')
      .map((u) => u.trim())
      .find((u) => u.startsWith('https://'));
    return front
      ? `${front.replace(/\/$/, '')}/paiement/${paymentId}`
      : undefined;
  }

  /** Vue renvoyée au front : jamais les détails bruts SasPay. */
  private saspayView(payment: PaymentDocument, checkoutUrl?: string) {
    const network = payment.network as SaspayNetwork | undefined;
    return {
      paymentId: String(payment._id),
      status: payment.status,
      amount: payment.amount,
      type: payment.type,
      order: payment.order ? String(payment.order) : undefined,
      planning: payment.planning ? String(payment.planning) : undefined,
      phone: payment.phone,
      network,
      networkLabel: network ? NETWORK_LABELS[network] : undefined,
      failReason: payment.status === 'ECHOUE' ? payment.failReason : undefined,
      checkoutUrl,
      sandbox: this.saspay.sandbox,
    };
  }

  // ─── 1 bis. Paiement CASH : trace EN_ATTENTE, encaissé par l'admin ────
  /**
   * Le client choisit de régler en espèces (livraison / sur place). On crée une
   * trace de paiement `CASH` `EN_ATTENTE` : rien n'est débité, la commande /
   * planification n'est PAS encore confirmée. L'admin confirmera l'encaissement
   * réel (endpoint /:id/confirm), ce qui déclenchera la confirmation liée.
   */
  async initiateCash(userId: string, dto: InitiatePaymentDto) {
    const amount = await this.resolvePayableAmount(userId, dto);
    if (!amount || amount <= 0) {
      throw new BadRequestException('Montant invalide');
    }

    // Un seul paiement cash en attente par commande/devis (évite les doublons
    // si le client reclique). On renvoie l'existant le cas échéant.
    const existing = await this.paymentModel.findOne({
      ...this.pendingScope(userId, dto),
      method: 'CASH',
      status: 'EN_ATTENTE',
    });
    if (existing) {
      // Garantit un token même sur une trace créée avant cette fonctionnalité.
      if (!existing.confirmToken) {
        existing.confirmToken = randomBytes(24).toString('hex');
        await existing.save();
      }
      return {
        paymentId: String(existing._id),
        amount: existing.amount,
        method: 'CASH',
        confirmToken: existing.confirmToken,
      };
    }

    const ref = makeRef('LUN-CASH');
    const confirmToken = randomBytes(24).toString('hex');
    const payment = await this.paymentModel.create({
      client: userId,
      order: dto.orderId,
      planning: dto.planningId,
      amount,
      method: 'CASH',
      type: dto.type,
      externalRef: ref,
      paymentNumber: ref,
      status: 'EN_ATTENTE',
      confirmToken,
    });

    // Notifie les admins qu'un encaissement cash est à réaliser.
    this.notifications
      .createForAdmins({
        type: 'PAIEMENT_CASH_A_ENCAISSER',
        title: 'Paiement en espèces à encaisser',
        body: `${amount.toLocaleString('fr-FR')} F · ${dto.orderId ? 'commande' : 'événement'}`,
        link: '/admin/paiements',
        data: {
          paymentId: String(payment._id),
          orderId: dto.orderId,
          planningId: dto.planningId,
        },
        dedupeKey: `cash-pending:${String(payment._id)}`,
      })
      .catch(() => {});

    return {
      paymentId: String(payment._id),
      amount,
      method: 'CASH',
      confirmToken,
    };
  }

  // ─── 1 ter. Confirmation CASH par SCAN du QR (admin en boutique) ──────
  /**
   * Détails d'un paiement cash à partir du jeton du QR (pour l'écran de
   * confirmation admin). Ne renvoie que l'essentiel.
   */
  async getCashByToken(token: string) {
    const payment = await this.paymentModel
      .findOne({ confirmToken: token, method: 'CASH' })
      .populate('client', 'firstName lastName phone')
      .populate('order', 'orderNumber')
      .populate('planning', 'planningNumber eventType');
    if (!payment) throw new NotFoundException('QR de paiement invalide.');
    return {
      paymentId: String(payment._id),
      amount: payment.amount,
      type: payment.type,
      status: payment.status,
      client: payment.client,
      order: payment.order,
      planning: payment.planning,
      alreadyConfirmed: payment.status === 'CONFIRME',
    };
  }

  /** Confirme l'encaissement cash via le jeton du QR (admin en boutique). */
  async confirmCashByToken(token: string) {
    if (typeof token !== 'string' || !token)
      throw new NotFoundException('QR de paiement invalide.');
    const payment = await this.paymentModel.findOne({
      confirmToken: token,
      method: 'CASH',
    });
    if (!payment) throw new NotFoundException('QR de paiement invalide.');
    if (payment.status === 'REMBOURSE')
      throw new BadRequestException('Ce paiement a été remboursé.');

    // Réclamation atomique : deux scans simultanés du même QR → un seul
    // encaissement (et une seule notification).
    const result = await this.confirmInTx({
      _id: payment._id,
      method: 'CASH',
    });
    if (!result) {
      return { alreadyConfirmed: true, paymentId: String(payment._id) };
    }
    // Notifie comme une vente en ligne : paiement reçu + bénéfice réalisé.
    await this.afterConfirmed(result);
    return {
      confirmed: true,
      paymentId: String(result.payment._id),
      amount: result.payment.amount,
    };
  }

  async getById(id: string, userId?: string) {
    const payment = await this.loadPayment(id);
    if (userId && String(payment.client) !== userId)
      throw new ForbiddenException('Accès refusé');
    return payment;
  }

  async getHistory(userId: string) {
    return this.paymentModel
      .find({ client: userId })
      .sort({ createdAt: -1 })
      .exec();
  }

  // ─── Admin ────────────────────────────────────────────────────
  async findAll(page = 1, limit = 20, status?: string, method?: string) {
    const query: Record<string, unknown> = {};
    if (status) query.status = status;
    // 'ONLINE' = tout sauf espèces ; 'CASH' = espèces ; sinon méthode exacte.
    if (method === 'ONLINE') query.method = { $ne: 'CASH' };
    else if (method) query.method = method;
    const skip = (page - 1) * limit;
    const total = await this.paymentModel.countDocuments(query);
    const data = await this.paymentModel
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('client', 'firstName lastName phone')
      .populate('order', 'orderNumber')
      .exec();
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getAdminStats() {
    const [byStatus, confirmedTotal] = await Promise.all([
      this.paymentModel.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.paymentModel
        .aggregate([
          { $match: { status: 'CONFIRME' } },
          { $group: { _id: null, total: { $sum: '$amount' } } },
        ])
        .then((r) => r[0]?.total ?? 0),
    ]);

    const pending =
      byStatus
        .filter((s) => ['EN_ATTENTE', 'EN_COURS'].includes(s._id))
        .reduce((sum, s) => sum + s.count, 0) ?? 0;

    return {
      collected: confirmedTotal,
      pending,
    };
  }

  async confirmManual(id: string) {
    const payment = await this.loadPayment(id);
    if (payment.status === 'REMBOURSE')
      throw new BadRequestException(
        'Ce paiement a été remboursé : il ne peut plus être confirmé.',
      );
    // Idempotent : un double clic admin ne re-confirme ni ne re-notifie.
    const result = await this.confirmInTx({ _id: payment._id });
    if (!result) return this.paymentModel.findById(payment._id);
    // Une vente encaissée à la main doit notifier comme une vente en ligne
    // (paiement reçu + bénéfice réalisé). Sans cet appel, les encaissements
    // espèces ne remontaient jamais dans la cloche.
    await this.afterConfirmed(result);
    return result.payment;
  }

  // ─── Encaissement CASH direct par l'admin (depuis la fiche commande) ──
  /**
   * L'admin encaisse des espèces pour une commande, directement depuis la fiche
   * commande (retrait boutique / livraison payée en main propre), SANS que le
   * client ait généré un QR au checkout. On crée (ou réutilise) une trace `CASH`
   * pour la commande et on la passe immédiatement à `CONFIRME` (l'admin a
   * l'argent en main), ce qui débloque le passage à « Livré ».
   *
   * Sécurité : montant TOUJOURS dérivé de `order.total` côté serveur (jamais du
   * client). Idempotent : si un paiement CONFIRMÉ existe déjà, on le renvoie tel
   * quel. Endpoint réservé aux admins (guard sur le contrôleur).
   */
  async recordCashForOrder(orderId: string) {
    if (!Types.ObjectId.isValid(orderId))
      throw new NotFoundException('Commande introuvable');

    // Tout se joue dans UNE transaction : relecture de la commande, contrôle
    // « déjà payée », création/réutilisation de la trace espèces, confirmation
    // et passage de la commande à CONFIRME. Deux clics admin simultanés
    // écrivent la même commande → conflit → l'un est rejoué, voit le paiement
    // déjà confirmé et le renvoie : jamais deux encaissements pour une commande.
    const outcome = await this.tx.run(async (session) => {
      const s = session ?? null;
      const order = await this.orders.findByIdInTx(orderId, session);
      if (order.status === 'ANNULE')
        throw new BadRequestException('Cette commande a été annulée.');

      // Déjà payée (en ligne OU espèces) → on renvoie le paiement confirmé
      // existant (idempotent). refMatch : sans lui, un paiement EN LIGNE
      // n'était pas vu et l'admin pouvait encaisser une 2e fois en espèces.
      const confirmed = await this.paymentModel
        .findOne({ order: refMatch(order._id), status: 'CONFIRME' })
        .session(s);
      if (confirmed) return { existing: confirmed, result: null };

      const amount = Number(order.total) || 0;
      if (amount <= 0)
        throw new BadRequestException('Montant de commande invalide.');

      // Réutilise une trace CASH en attente (créée au checkout) si elle
      // existe, sinon on en crée une. On confirme dans les deux cas, avec le
      // montant resynchronisé sur le total serveur.
      let pending = await this.paymentModel
        .findOne({
          order: refMatch(order._id),
          method: 'CASH',
          status: 'EN_ATTENTE',
        })
        .session(s);
      if (!pending) {
        const ref = makeRef('LUN-CASH');
        [pending] = await this.paymentModel.create(
          [
            {
              client: order.client,
              order: order._id,
              amount,
              method: 'CASH',
              type: 'COMMANDE',
              externalRef: ref,
              paymentNumber: ref,
              status: 'EN_ATTENTE',
            },
          ],
          { session },
        );
      }
      const payment = await this.claimConfirmation(
        session,
        { _id: pending._id },
        { amount },
      );
      if (!payment) throw new BadRequestException('Encaissement impossible.');
      const effects = await this.applyLinkedInTx(session, payment);
      return { existing: null, result: { payment, effects } };
    });

    if (outcome.existing) return outcome.existing;
    // Notifie comme une vente en ligne : paiement reçu + bénéfice réalisé.
    await this.afterConfirmed(outcome.result);
    return outcome.result.payment;
  }

  // ─── Encaissement CASH direct sur une planification (fiche admin) ─────
  /**
   * L'admin encaisse des espèces pour une planification (acompte, puis solde),
   * directement depuis la fiche admin, sans QR généré par le client. Crée (ou
   * réutilise une trace CASH en attente) un paiement CASH et le confirme, ce qui
   * cumule le montant sur le devis et débloque le passage à « Terminé ».
   *
   * Sécurité/robustesse : montant TOUJOURS dérivé du devis côté serveur (acompte
   * 30 % tant que rien n'est versé, sinon solde restant). Idempotent : si le
   * devis est déjà entièrement réglé (ex. le client a finalement payé EN LIGNE),
   * on ne crée rien et on renvoie l'état — l'encaissement espèces devient inutile.
   */
  async recordCashForPlanning(planningId: string) {
    if (!Types.ObjectId.isValid(planningId))
      throw new NotFoundException('Planification introuvable');

    // Calcul du montant ET encaissement dans la même transaction : le
    // « reste à payer » ne peut pas changer entre la lecture et l'écriture
    // (paiement en ligne concurrent, double clic) → pas de sur-encaissement.
    const outcome = await this.tx.run(async (session) => {
      const s = session ?? null;
      const planning = await this.planningModel.findById(planningId).session(s);
      if (!planning) throw new NotFoundException('Planification introuvable');
      // On n'encaisse QU'APRÈS acceptation du devis par le client (comme le
      // paiement en ligne). Tant que le devis est seulement envoyé / en
      // attente, il n'y a rien à encaisser.
      if (!['DEVIS_ACCEPTE', 'CONFIRME', 'EN_COURS'].includes(planning.status))
        throw new BadRequestException(
          "Le devis doit d'abord être accepté par le client avant tout encaissement.",
        );

      const quoteAmount = Number(planning.quote?.amount) || 0;
      if (quoteAmount <= 0)
        throw new BadRequestException(
          'Aucun devis à encaisser pour cette planification.',
        );

      const paid = Number(planning.paidAmount) || 0;
      const remaining = Math.max(0, quoteAmount - paid);
      // Déjà réglé (peut-être en ligne entre-temps) → rien à encaisser.
      if (remaining <= 0) {
        return {
          alreadyPaid: {
            alreadyPaid: true,
            planningId: String(planning._id),
            paidAmount: paid,
          },
          result: null,
        };
      }

      // Acompte 30 % tant que rien n'est versé ; sinon le solde restant.
      const deposit = Math.min(
        Math.round(quoteAmount * PLANNING_DEPOSIT_RATE),
        remaining,
      );
      const amount = paid === 0 ? deposit : remaining;
      const type = paid === 0 ? 'ACOMPTE' : 'SOLDE';

      // Réutilise une trace CASH en attente (créée au checkout) si elle existe.
      let pending = await this.paymentModel
        .findOne({
          planning: refMatch(planning._id),
          method: 'CASH',
          status: 'EN_ATTENTE',
        })
        .session(s);
      if (!pending) {
        const ref = makeRef('LUN-CASH');
        [pending] = await this.paymentModel.create(
          [
            {
              client: planning.client,
              planning: planning._id,
              amount,
              method: 'CASH',
              type,
              externalRef: ref,
              paymentNumber: ref,
              status: 'EN_ATTENTE',
            },
          ],
          { session },
        );
      }
      const payment = await this.claimConfirmation(
        session,
        { _id: pending._id },
        { amount, type },
      );
      if (!payment) throw new BadRequestException('Encaissement impossible.');
      const effects = await this.applyLinkedInTx(session, payment);
      return { alreadyPaid: null, result: { payment, effects } };
    });

    if (outcome.alreadyPaid) return outcome.alreadyPaid;
    // Notifie l'encaissement. `notifyProfit` ne fait rien ici : une
    // planification n'a pas de coût de marchandise (il sort tôt, sans `order`).
    await this.afterConfirmed(outcome.result);
    return outcome.result.payment;
  }

  /**
   * Remboursement : passage atomique CONFIRME → REMBOURSE (deux clics
   * simultanés ne remboursent pas deux fois).
   *
   * SasPay ne propose pas d'API de remboursement : le renvoi de l'argent se
   * fait depuis le tableau de bord SasPay (ou en espèces), et cette action
   * l'ENREGISTRE dans LUNARIA. Les anciens paiements KKiaPay ne sont plus
   * remboursables automatiquement non plus (SDK retiré) : même traitement.
   */
  async refund(id: string) {
    const current = await this.loadPayment(id);
    const claimed = await this.paymentModel.findOneAndUpdate(
      { _id: current._id, status: 'CONFIRME' },
      { $set: { status: 'REMBOURSE' } },
      { returnDocument: 'after' },
    );
    if (!claimed) {
      throw new BadRequestException(
        current.status === 'REMBOURSE'
          ? 'Ce paiement a déjà été remboursé.'
          : 'Seul un paiement confirmé peut être remboursé.',
      );
    }
    return claimed;
  }
}
