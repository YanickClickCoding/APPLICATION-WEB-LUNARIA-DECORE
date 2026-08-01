import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model, Types } from 'mongoose';
import { randomBytes } from 'crypto';
// Le SDK n'expose pas ses types via package.json → import CommonJS.
import { kkiapay } from '@kkiapay-org/nodejs-sdk';
import { Payment, PaymentDocument } from '../common/schemas/payment.schema';
import {
  DecorationPlanning,
  PlanningDocument,
} from '../common/schemas/planning.schema';
import { OrdersService } from '../orders/orders.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { MailService } from '../mail/mail.service';
import { MessagingGateway } from '../messaging/messaging.gateway';
import { InitiatePaymentDto } from './dto/initiate-payment.dto';

/** Part minimale du devis à verser pour réserver l'événement (acompte). */
export const PLANNING_DEPOSIT_RATE = 0.3;

/** Forme (partielle) de la réponse de vérification KKiaPay. */
interface KkiapayVerification {
  status: string; // 'SUCCESS' attendu en cas de succès
  amount: number;
  transactionId?: string;
  reason?: string | { code?: string };
  fees?: number;
  source?: string;
}

@Injectable()
export class PaymentsService {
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
      // vérifié plusieurs fois (retry KKiaPay, double confirmation espèces).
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

  /**
   * Quand un paiement est confirmé, on confirme aussi la commande liée :
   * on rattache le paiement et on passe la commande à CONFIRME — mais seulement
   * si elle est encore EN_ATTENTE, pour ne jamais écraser un statut plus avancé
   * (préparation, livraison…) ni « ressusciter » une commande annulée.
   */
  private async confirmLinkedOrder(payment: PaymentDocument) {
    if (!payment.order) return;
    const orderId = String(payment.order);
    try {
      await this.orders.linkPayment(orderId, String(payment._id));
      const order = await this.orders.findById(orderId);
      if (order.status === 'EN_ATTENTE') {
        await this.orders.updateStatus(
          orderId,
          'CONFIRME',
          'Paiement en ligne confirmé',
        );
      }
    } catch {
      /* La confirmation du paiement reste valable même si la commande est
         introuvable : on ne fait pas échouer le paiement pour autant. */
    }
  }

  /**
   * Quand un paiement de planification est confirmé : on cumule le montant sur
   * le devis (paidAmount), on rattache le paiement, et on confirme la
   * planification (passage à CONFIRME) — sans jamais écraser un statut plus
   * avancé (en cours, terminé) ni ressusciter un devis annulé/refusé.
   */
  private async confirmLinkedPlanning(payment: PaymentDocument) {
    if (!payment.planning) return;
    const planningId = String(payment.planning);
    try {
      const planning = await this.planningModel.findById(planningId);
      if (!planning) return;
      // Idempotence : ne recompte pas deux fois le même paiement.
      const already = String(planning.payment) === String(payment._id);
      if (!already) {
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
          note: 'Acompte réglé en ligne',
        });
      }
      await planning.save();

      // Temps réel : si l'acompte a fait passer le devis à CONFIRME, on prévient
      // le client (sa page de suivi) ET les admins, comme un changement de statut.
      if (confirmedNow) {
        const evt = {
          planningId: String(planning._id),
          status: 'CONFIRME',
          planningNumber: planning.planningNumber,
        };
        this.gateway.notifyPlanningStatus(String(planning.client), evt);
        this.gateway.notifyAdmins('planning_status', evt);
        this.notifications
          .createForUser(String(planning.client), {
            type: 'PLANNING_CONFIRME',
            title: 'Événement confirmé',
            body: `${planning.planningNumber} · date réservée`,
            link: `/compte/planification/${String(planning._id)}`,
            data: { planningId: String(planning._id) },
            dedupeKey: `planning-confirmed:${String(planning._id)}`,
          })
          .catch(() => {});
      }
    } catch {
      /* Le paiement reste valable même si la planification est introuvable. */
    }
  }

  /** Client KKiaPay configuré depuis l'environnement. */
  private kkiaClient() {
    return kkiapay({
      publickey: this.config.get<string>('KKIAPAY_PUBLIC_KEY') as string,
      privatekey: this.config.get<string>('KKIAPAY_PRIVATE_KEY') as string,
      secretkey: this.config.get<string>('KKIAPAY_SECRET_KEY') as string,
      sandbox: this.config.get('KKIAPAY_SANDBOX', 'true') !== 'false',
    });
  }

  // ─── 1. Initialisation : crée le paiement en attente ──────────────
  /**
   * Prépare un paiement KKiaPay. On NE débite pas ici : le widget côté front
   * s'en charge. On crée une trace `EN_ATTENTE` et on renvoie au front de quoi
   * ouvrir le widget (montant, référence interne, clé publique, sandbox).
   *
   * Sécurité : le montant N'EST JAMAIS pris du client. Il est dérivé de la
   * commande (order.total) ou borné par le devis de planification — sinon un
   * client pouvait initier un paiement de 100 F pour une commande de 100 000 F
   * et la faire confirmer (verify compare au montant du paiement, pas de la
   * commande). La propriété de la commande/planification est aussi vérifiée.
   */
  /**
   * Dérive le montant à payer (commande OU planification), côté serveur, avec
   * toutes les vérifications de propriété/statut. Partagé par le paiement en
   * ligne (KKiaPay) et le paiement cash — le montant n'est JAMAIS pris du client.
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
      const alreadyPaid = await this.paymentModel.exists({
        order: order._id,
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

  async initiateKkiapay(userId: string, dto: InitiatePaymentDto) {
    const amount = await this.resolvePayableAmount(userId, dto);
    if (!amount || amount <= 0) {
      throw new BadRequestException('Montant invalide');
    }

    // Anti-doublon : chaque ouverture du widget appelait initiate → une nouvelle
    // trace EN_ATTENTE à CHAQUE clic (des dizaines de doublons pour une même
    // commande jamais payée). On réutilise la trace EN_ATTENTE existante (même
    // client + même commande/planification + KKIAPAY) au lieu d'en recréer une,
    // comme le fait déjà le paiement cash. Le montant est resynchronisé au cas
    // où il aurait changé entre deux tentatives.
    const existing = await this.paymentModel.findOne({
      client: userId,
      order: dto.orderId ?? null,
      planning: dto.planningId ?? null,
      method: 'KKIAPAY',
      status: 'EN_ATTENTE',
    });
    if (existing) {
      if (Number(existing.amount) !== amount) {
        existing.amount = amount;
        await existing.save();
      }
      return {
        paymentId: String(existing._id),
        reference: existing.externalRef,
        amount,
        publicKey: this.config.get<string>('KKIAPAY_PUBLIC_KEY'),
        sandbox: this.config.get('KKIAPAY_SANDBOX', 'true') !== 'false',
      };
    }

    const externalRef = `LUN-KKIA-${Date.now()}`;
    const payment = await this.paymentModel.create({
      client: userId,
      order: dto.orderId,
      planning: dto.planningId,
      amount,
      method: 'KKIAPAY',
      type: dto.type,
      phone: dto.phone,
      externalRef,
      paymentNumber: externalRef,
      status: 'EN_ATTENTE',
    });

    return {
      paymentId: String(payment._id),
      reference: externalRef,
      amount,
      publicKey: this.config.get<string>('KKIAPAY_PUBLIC_KEY'),
      sandbox: this.config.get('KKIAPAY_SANDBOX', 'true') !== 'false',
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
      client: userId,
      order: dto.orderId ?? null,
      planning: dto.planningId ?? null,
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

    const ref = `LUN-CASH-${Date.now()}`;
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
    const payment = await this.paymentModel.findOne({
      confirmToken: token,
      method: 'CASH',
    });
    if (!payment) throw new NotFoundException('QR de paiement invalide.');
    if (payment.status === 'CONFIRME') {
      return { alreadyConfirmed: true, paymentId: String(payment._id) };
    }
    payment.status = 'CONFIRME';
    payment.paidAt = new Date();
    await payment.save();
    await this.confirmLinkedOrder(payment);
    await this.confirmLinkedPlanning(payment);
    // Notifie comme une vente en ligne : paiement reçu + bénéfice réalisé.
    await this.notifyPaymentConfirmed(payment);
    return {
      confirmed: true,
      paymentId: String(payment._id),
      amount: payment.amount,
    };
  }

  // ─── 2. Vérification serveur (source de vérité anti-fraude) ───────
  /**
   * Appelée après que le widget a renvoyé un transactionId. On interroge
   * KKiaPay pour confirmer le statut ET le montant : on ne se fie jamais au
   * front. Le montant vérifié doit correspondre au montant attendu en base.
   */
  async verifyKkiapay(
    paymentId: string,
    transactionId: string,
    userId?: string,
  ) {
    const payment = await this.paymentModel.findById(paymentId);
    if (!payment) throw new NotFoundException('Paiement introuvable');

    // Défense en profondeur : le client ne peut vérifier que SON paiement (la
    // vérif KKiaPay + contrôle du montant restent la sécurité principale, mais
    // on évite qu'un client manipule le paiement d'un autre).
    if (userId && String(payment.client) !== userId)
      throw new ForbiddenException('Accès refusé');

    // Idempotence : si déjà confirmé, on renvoie l'état courant sans re-vérifier.
    if (payment.status === 'CONFIRME') return payment;

    let verification: KkiapayVerification;
    try {
      verification = (await this.kkiaClient().verify(
        transactionId,
      )) as KkiapayVerification;
    } catch (err) {
      payment.status = 'ECHOUE';
      payment.failReason = `Vérification KKiaPay impossible: ${(err as Error).message}`;
      await payment.save();
      throw new BadRequestException('Vérification du paiement impossible');
    }

    const isSuccess = String(verification?.status).toUpperCase() === 'SUCCESS';
    const amountOk = Number(verification?.amount) === Number(payment.amount);

    if (isSuccess && amountOk) {
      payment.status = 'CONFIRME';
      payment.transactionId = transactionId;
      payment.paidAt = new Date();
      payment.metadata = verification;
    } else {
      payment.status = 'ECHOUE';
      payment.failReason = !isSuccess
        ? `Statut KKiaPay: ${verification?.status}`
        : `Montant incohérent: attendu ${payment.amount}, reçu ${verification?.amount}`;
    }
    await payment.save();

    if (payment.status !== 'CONFIRME') {
      throw new BadRequestException(
        payment.failReason || 'Paiement non confirmé',
      );
    }
    await this.confirmLinkedOrder(payment);
    await this.confirmLinkedPlanning(payment);
    await this.notifyPaymentConfirmed(payment);
    return payment;
  }

  // ─── 3. Webhook KKiaPay (filet de sécurité serveur→serveur) ───────
  /**
   * KKiaPay appelle cette route avec un transactionId et le `data` (notre
   * paymentId/externalRef) transmis à l'ouverture du widget. On retrouve le
   * paiement de façon non ambiguë via cette référence — jamais en devinant
   * "le plus récent en attente", ce qui permettrait à un attaquant de faire
   * confirmer le paiement d'un autre client en rejouant un transactionId.
   */
  async handleWebhook(transactionId: string, paymentRef?: string) {
    if (!transactionId) return { ok: false };

    let target = await this.paymentModel.findOne({ transactionId });
    if (!target && paymentRef) {
      target =
        (await this.paymentModel.findById(paymentRef).catch(() => null)) ??
        (await this.paymentModel.findOne({ externalRef: paymentRef }));
    }
    if (!target) return { ok: false };
    if (target.status === 'CONFIRME') return { ok: true };

    try {
      const v = (await this.kkiaClient().verify(
        transactionId,
      )) as KkiapayVerification;
      if (
        String(v?.status).toUpperCase() === 'SUCCESS' &&
        Number(v?.amount) === Number(target.amount)
      ) {
        target.status = 'CONFIRME';
        target.transactionId = transactionId;
        target.paidAt = new Date();
        target.metadata = v;
        await target.save();
        await this.confirmLinkedOrder(target);
        await this.confirmLinkedPlanning(target);
        await this.notifyPaymentConfirmed(target);
      }
    } catch {
      /* on laisse le paiement en attente : la vérif front aura le dernier mot */
    }
    return { ok: true };
  }

  async getById(id: string, userId?: string) {
    const payment = await this.paymentModel.findById(id);
    if (!payment) throw new NotFoundException('Paiement introuvable');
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
    const payment = await this.paymentModel.findById(id);
    if (!payment) throw new NotFoundException('Paiement introuvable');
    payment.status = 'CONFIRME';
    payment.paidAt = new Date();
    await payment.save();
    await this.confirmLinkedOrder(payment);
    await this.confirmLinkedPlanning(payment);
    // Une vente encaissée à la main doit notifier comme une vente en ligne
    // (paiement reçu + bénéfice réalisé). Sans cet appel, les encaissements
    // espèces ne remontaient jamais dans la cloche.
    await this.notifyPaymentConfirmed(payment);
    return payment;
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
    const order = await this.orders.findById(orderId);
    if (order.status === 'ANNULE')
      throw new BadRequestException('Cette commande a été annulée.');

    // Déjà payée → on renvoie le paiement confirmé existant (idempotent).
    const confirmed = await this.paymentModel.findOne({
      order: order._id,
      status: 'CONFIRME',
    });
    if (confirmed) return confirmed;

    const amount = Number(order.total) || 0;
    if (amount <= 0)
      throw new BadRequestException('Montant de commande invalide.');

    // Réutilise une trace CASH en attente (créée au checkout) si elle existe,
    // sinon on en crée une. On confirme dans les deux cas.
    let payment = await this.paymentModel.findOne({
      order: order._id,
      method: 'CASH',
      status: 'EN_ATTENTE',
    });
    if (!payment) {
      const ref = `LUN-CASH-${Date.now()}`;
      payment = await this.paymentModel.create({
        client: order.client['_id'] ?? order.client,
        order: order._id,
        amount,
        method: 'CASH',
        type: 'COMMANDE',
        externalRef: ref,
        paymentNumber: ref,
        status: 'EN_ATTENTE',
      });
    } else if (Number(payment.amount) !== amount) {
      // Resynchronise le montant si le total a changé depuis le checkout.
      payment.amount = amount;
    }

    payment.status = 'CONFIRME';
    payment.paidAt = new Date();
    await payment.save();
    await this.confirmLinkedOrder(payment);
    // Notifie comme une vente en ligne : paiement reçu + bénéfice réalisé.
    await this.notifyPaymentConfirmed(payment);
    return payment;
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
    const planning = await this.planningModel.findById(planningId);
    if (!planning) throw new NotFoundException('Planification introuvable');
    // On n'encaisse QU'APRÈS acceptation du devis par le client (comme le
    // paiement en ligne). Tant que le devis est seulement envoyé / en attente,
    // il n'y a rien à encaisser.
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
        alreadyPaid: true,
        planningId: String(planning._id),
        paidAmount: paid,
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
    let payment = await this.paymentModel.findOne({
      planning: planning._id,
      method: 'CASH',
      status: 'EN_ATTENTE',
    });
    if (!payment) {
      const ref = `LUN-CASH-${Date.now()}`;
      payment = await this.paymentModel.create({
        client: planning.client,
        planning: planning._id,
        amount,
        method: 'CASH',
        type,
        externalRef: ref,
        paymentNumber: ref,
        status: 'EN_ATTENTE',
      });
    } else if (Number(payment.amount) !== amount) {
      payment.amount = amount;
    }

    payment.status = 'CONFIRME';
    payment.paidAt = new Date();
    await payment.save();
    await this.confirmLinkedPlanning(payment);
    // Notifie l'encaissement. `notifyProfit` ne fait rien ici : une
    // planification n'a pas de coût de marchandise (il sort tôt, sans `order`).
    await this.notifyPaymentConfirmed(payment);
    return payment;
  }

  async refund(id: string) {
    const payment = await this.paymentModel.findById(id);
    if (!payment) throw new NotFoundException('Paiement introuvable');
    // Remboursement réel côté KKiaPay si on a un transactionId
    if (payment.transactionId) {
      try {
        await this.kkiaClient().refund(payment.transactionId);
      } catch (err) {
        throw new BadRequestException(
          `Remboursement KKiaPay refusé: ${(err as Error).message}`,
        );
      }
    }
    payment.status = 'REMBOURSE';
    return payment.save();
  }
}
