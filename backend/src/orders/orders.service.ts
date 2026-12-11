import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { randomInt } from 'crypto';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  TransactionService,
  isDuplicateKeyError,
} from '../common/transaction/transaction.service';
import { refMatch } from '../common/ref-match';
import { Order, OrderDocument } from '../common/schemas/order.schema';
import { Product, ProductDocument } from '../common/schemas/product.schema';
import { Payment, PaymentDocument } from '../common/schemas/payment.schema';
import {
  DecorationService,
  DecorationServiceDocument,
} from '../common/schemas/decoration-service.schema';
import { MessagingGateway } from '../messaging/messaging.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { DeliveryZonesService } from '../delivery-zones/delivery-zones.service';
import { PromosService } from '../promos/promos.service';
import { CreateOrderDto, OrderItemDto } from './dto/create-order.dto';

/** Supplément forfaitaire de la prestation d'installation (montage sur site). */
export const INSTALLATION_SURCHARGE = 7000;

/**
 * Délai laissé pour payer EN LIGNE une commande avant son annulation
 * automatique (le stock réservé et le code promo sont alors libérés).
 */
export const UNPAID_ORDER_TTL_MS = 2 * 60 * 60 * 1000;
/** Un paiement en ligne touché depuis moins de 30 min est peut-être en cours. */
const PAYMENT_IN_PROGRESS_MS = 30 * 60 * 1000;

/** Évènement « statut de commande » à émettre en temps réel APRÈS commit. */
export interface OrderStatusEvent {
  clientId: string;
  orderId: string;
  status: string;
  orderNumber: string;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @InjectModel(Payment.name) private paymentModel: Model<PaymentDocument>,
    @InjectModel(DecorationService.name)
    private serviceModel: Model<DecorationServiceDocument>,
    private gateway: MessagingGateway,
    private notifications: NotificationsService,
    private deliveryZones: DeliveryZonesService,
    private promos: PromosService,
    private tx: TransactionService,
  ) {}

  /**
   * Recalcule le montant de livraison côté serveur — NE JAMAIS faire confiance
   * au `deliveryFee` envoyé par le client (contournable). Le fee provient de la
   * zone (source de vérité) + éventuel supplément installation.
   *   - RETRAIT_BOUTIQUE : 0
   *   - DOMICILE : frais de la zone
   *   - INSTALLATION_SITE : frais de la zone + supplément installation
   */
  private async resolveDeliveryFee(dto: CreateOrderDto): Promise<number> {
    if (dto.deliveryType === 'RETRAIT_BOUTIQUE') return 0;

    if (!dto.deliveryZoneId)
      throw new BadRequestException('Zone de livraison requise.');
    const quote = await this.deliveryZones.quoteZone(dto.deliveryZoneId);

    if (dto.deliveryType === 'INSTALLATION_SITE')
      return quote.fee + INSTALLATION_SURCHARGE;
    return quote.fee;
  }

  /**
   * Re-résout chaque article depuis la base : prix, nom et image proviennent
   * du produit/service réel, JAMAIS du payload client (sinon un client peut
   * commander n'importe quoi à n'importe quel prix en modifiant la requête).
   */
  /** Nombre de ballons par douzaine. */
  private static readonly BALLOONS_PER_DOZEN = 12;

  /**
   * Résout et valide un produit ballon : taille choisie (prix + stock) et
   * répartition des couleurs. Règles :
   *  - la taille doit exister dans le produit ;
   *  - chaque couleur doit exister dans les couleurs du produit ;
   *  - la somme des ballons = 12 × (douzaines) et ≤ stock de la TAILLE ;
   * Renvoie le prix (par douzaine de la taille) et la répartition nettoyée.
   */
  private resolveBalloon(
    sizeName: string | undefined,
    breakdown: Record<string, number> | undefined,
    colors: string[],
    sizes: {
      name: string;
      price: number;
      stock: number;
      stockByColor?: Record<string, number>;
      packPrice?: number;
      packSize?: number;
    }[],
    quantity: number,
  ): {
    price: number;
    size: string;
    cleaned: Record<string, number>;
    dozenCost: number | null;
  } {
    const size = sizes.find((s) => s.name === sizeName);
    if (!size)
      throw new BadRequestException('Veuillez choisir une taille de ballon.');
    const expected = OrdersService.BALLOONS_PER_DOZEN * quantity;
    if (!breakdown || typeof breakdown !== 'object')
      throw new BadRequestException(
        'Veuillez répartir les ballons par couleur.',
      );
    const allowed = new Set(colors);
    // Stock disponible pour cette taille, PAR COULEUR (en ballons).
    const stockByColor = size.stockByColor ?? {};
    const cleaned: Record<string, number> = {};
    let sum = 0;
    for (const [color, raw] of Object.entries(breakdown)) {
      const n = Math.trunc(Number(raw));
      if (!Number.isFinite(n) || n < 0)
        throw new BadRequestException('Quantité de ballons invalide.');
      if (n === 0) continue;
      if (!allowed.has(color))
        throw new BadRequestException(`Couleur non disponible : ${color}.`);
      // Anti-fraude : on ne peut pas commander plus qu'il n'y a en stock POUR
      // CETTE COULEUR à cette taille.
      const colorStock = Number(stockByColor[color]) || 0;
      if (n > colorStock)
        throw new BadRequestException(
          `Stock insuffisant pour ${color} en taille ${size.name} (${colorStock} disponible(s)).`,
        );
      cleaned[color] = n;
      sum += n;
    }
    if (sum !== expected)
      throw new BadRequestException(
        `La répartition doit totaliser ${expected} ballon(s) (${quantity} douzaine(s)).`,
      );
    return {
      price: Number(size.price) || 0,
      size: size.name,
      cleaned,
      dozenCost: OrdersService.dozenCost(size),
    };
  }

  /**
   * Coût d'achat d'UNE douzaine d'une taille de ballon : la boutique achète
   * par paquet (ex. 100 ballons pour 1 200 F) et revend à la douzaine, donc
   * coût = prix du paquet / ballons du paquet × 12 (arrondi au franc).
   * null si le paquet n'est pas renseigné (coût inconnu).
   */
  static dozenCost(size: { packPrice?: number; packSize?: number }) {
    const price = Number(size.packPrice) || 0;
    const count = Number(size.packSize) || 0;
    if (price <= 0 || count <= 0) return null;
    return Math.round((price / count) * OrdersService.BALLOONS_PER_DOZEN);
  }

  /** Quantités de ballons d'un article, par couleur (> 0 uniquement). */
  private static balloonLines(item: Record<string, unknown>) {
    const size = item.balloonSize as string | undefined;
    const breakdown = item.balloonBreakdown as
      | Record<string, number>
      | undefined;
    if (!item.product || !size || !breakdown) return null;
    const lines: Array<[string, number]> = [];
    for (const [color, raw] of Object.entries(breakdown)) {
      const n = Math.trunc(Number(raw)) || 0;
      if (n > 0) lines.push([color, n]);
    }
    const total = lines.reduce((sum, [, n]) => sum + n, 0);
    const product = item.product as Types.ObjectId;
    return total > 0 ? { product, size, lines, total } : null;
  }

  /**
   * Ligne d'un produit STANDARD (ni ballon ni prestation) : produit + quantité.
   * Son stock est un simple compteur `stock` sur le produit.
   */
  private static standardLine(item: Record<string, unknown>) {
    if (!item.product || item.balloonBreakdown) return null;
    const quantity = Math.floor(Number(item.quantity) || 0);
    if (quantity <= 0) return null;
    return { product: item.product as Types.ObjectId, quantity };
  }

  /**
   * Réserve (décrémente) le stock des articles commandés — produits standard
   * ET ballons (ceux-ci par couleur et par taille) — PAR COULEUR et par
   * taille — de façon CONDITIONNELLE : la mise à jour ne s'applique que si le
   * stock de chaque couleur est encore suffisant au moment de l'écriture.
   *
   * Avant, le stock était vérifié à la lecture (priceItems) puis décrémenté
   * plus tard sans condition : deux commandes simultanées passaient toutes deux
   * le contrôle et le stock devenait négatif (survente). Ici, si une couleur a
   * été épuisée entre-temps, on lève une erreur → la transaction de création
   * est annulée en bloc (commande, code promo et stock déjà réservés).
   *
   * Séquentiel volontairement : les opérations d'une même session ne doivent
   * pas tourner en parallèle, et deux lignes du même produit doivent voir la
   * réservation de la précédente.
   */
  private async reserveStock(
    items: Array<Record<string, unknown>>,
    session: ClientSession | undefined,
  ) {
    for (const item of items) {
      // Produit standard : décrément CONDITIONNEL (stock ≥ quantité au moment
      // de l'écriture), même garantie anti-survente que pour les ballons.
      const std = OrdersService.standardLine(item);
      if (std) {
        const res = await this.productModel.updateOne(
          { _id: std.product, stock: { $gte: std.quantity } },
          { $inc: { stock: -std.quantity } },
          { session },
        );
        if (res.modifiedCount === 0) {
          const name = (item.name as string | undefined) ?? 'un article';
          throw new BadRequestException(
            `Stock insuffisant pour ${name} : il vient d'être commandé par un autre client. Actualisez votre panier et réessayez.`,
          );
        }
        continue;
      }
      const b = OrdersService.balloonLines(item);
      if (!b) continue;
      const elem: Record<string, unknown> = { name: b.size };
      const inc: Record<string, number> = { 'balloonSizes.$.stock': -b.total };
      for (const [color, n] of b.lines) {
        elem[`stockByColor.${color}`] = { $gte: n };
        inc[`balloonSizes.$.stockByColor.${color}`] = -n;
      }
      const res = await this.productModel.updateOne(
        { _id: b.product, balloonSizes: { $elemMatch: elem } },
        { $inc: inc },
        { session },
      );
      if (res.modifiedCount === 0) {
        const name = (item.name as string | undefined) ?? 'un article';
        throw new BadRequestException(
          `Stock insuffisant pour ${name} (taille ${b.size}) : il vient d'être commandé par un autre client. Actualisez votre panier et réessayez.`,
        );
      }
    }
  }

  /** Remet en stock exactement ce que la commande avait réservé (annulation). */
  private async restoreStock(
    items: Array<Record<string, unknown>>,
    session: ClientSession | undefined,
    includeStandard: boolean,
  ) {
    for (const item of items) {
      const std = OrdersService.standardLine(item);
      if (std) {
        if (!includeStandard) continue;
        await this.productModel.updateOne(
          { _id: std.product },
          { $inc: { stock: std.quantity } },
          { session },
        );
        continue;
      }
      const b = OrdersService.balloonLines(item);
      if (!b) continue;
      const inc: Record<string, number> = { 'balloonSizes.$.stock': b.total };
      for (const [color, n] of b.lines) {
        inc[`balloonSizes.$.stockByColor.${color}`] = n;
      }
      await this.productModel.updateOne(
        { _id: b.product, 'balloonSizes.name': b.size },
        { $inc: inc },
        { session },
      );
    }
  }

  /**
   * Lecture seule : le stock permet-il encore de réserver ces ballons ? (somme
   * des lignes par produit/taille/couleur). Sert avant une réservation qu'on ne
   * veut pas voir échouer au milieu d'une transaction de paiement.
   */
  private async canReserveStock(
    items: Array<Record<string, unknown>>,
    session: ClientSession | undefined,
  ) {
    // Produits standard : quantité totale demandée par produit ≤ stock.
    const stdNeed = new Map<string, number>();
    for (const item of items) {
      const std = OrdersService.standardLine(item);
      if (std) {
        const key = String(std.product);
        stdNeed.set(key, (stdNeed.get(key) ?? 0) + std.quantity);
      }
    }
    for (const [productId, n] of stdNeed) {
      const p = await this.productModel
        .findById(productId)
        .select('stock')
        .session(session ?? null)
        .lean();
      if (!p || (Number(p.stock) || 0) < n) return false;
    }
    const need = new Map<string, number>();
    for (const item of items) {
      const b = OrdersService.balloonLines(item);
      if (!b) continue;
      for (const [color, n] of b.lines) {
        const key = `${String(b.product)}|${b.size}|${color}`;
        need.set(key, (need.get(key) ?? 0) + n);
      }
    }
    for (const [key, n] of need) {
      const [productId, size, color] = key.split('|');
      const p = await this.productModel
        .findById(productId)
        .select('balloonSizes')
        .session(session ?? null)
        .lean();
      const sizes = p?.balloonSizes as
        | Array<{ name?: string; stockByColor?: Record<string, number> }>
        | undefined;
      const sz = sizes?.find((x) => x.name === size);
      if (!sz || (Number(sz.stockByColor?.[color]) || 0) < n) return false;
    }
    return true;
  }

  /**
   * Commandes EN LIGNE non payées : annulées automatiquement après
   * UNPAID_ORDER_TTL_MS (2 h). Sans cela, une commande abandonnée sur la page
   * de paiement gardait pour toujours le stock de ballons réservé et l'usage
   * du code promo. Ne sont PAS concernées :
   *  - les commandes à régler en espèces (trace de paiement CASH) : elles
   *    attendent normalement l'encaissement à la livraison / en boutique ;
   *  - une commande dont un paiement en ligne a bougé depuis moins de 30 min
   *    (fenêtre de paiement peut-être ouverte).
   * Chaque annulation passe par le chemin standard (transaction, remise en
   * stock et code promo une seule fois), puis prévient le client et l'admin.
   */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async expireUnpaidOrders(): Promise<number> {
    const cutoff = new Date(Date.now() - UNPAID_ORDER_TTL_MS);
    const candidates = await this.orderModel
      .find({ status: 'EN_ATTENTE', createdAt: { $lt: cutoff } })
      .select('_id')
      .limit(200)
      .lean();
    let expired = 0;
    for (const { _id } of candidates) {
      try {
        const evt = await this.tx.run(async (session) => {
          const order = await this.loadOrder(String(_id), session);
          if (order.status !== 'EN_ATTENTE') return null;
          const payments = await this.paymentModel
            .find({ order: refMatch(order._id) })
            .select('method status updatedAt')
            .session(session ?? null)
            .lean();
          const recent = Date.now() - PAYMENT_IN_PROGRESS_MS;
          const keep = payments.some(
            (p) =>
              p.status === 'CONFIRME' ||
              (p.method === 'CASH' && p.status !== 'ECHOUE') ||
              new Date((p as { updatedAt?: Date }).updatedAt ?? 0).getTime() >
                recent,
          );
          if (keep) return null;
          order.expiredUnpaid = true;
          return this.applyStatusInTx(
            session,
            order,
            'ANNULE',
            'Annulée automatiquement : paiement non reçu sous 2 h',
          );
        });
        if (!evt) continue;
        expired++;
        this.emitStatus(evt);
        this.notifications
          .createForUser(evt.clientId, {
            type: 'COMMANDE_EXPIREE',
            title: 'Commande annulée',
            body: `Votre commande ${evt.orderNumber} a été annulée car le paiement n'a pas été reçu. Vous pouvez la repasser à tout moment.`,
            link: `/compte/commandes/${evt.orderId}`,
            data: { orderId: evt.orderId, orderNumber: evt.orderNumber },
            dedupeKey: `order-expired:${evt.orderId}`,
          })
          .catch(() => {});
        this.notifications
          .createForAdmins({
            type: 'COMMANDE_EXPIREE',
            title: 'Commande non payée annulée',
            body: `${evt.orderNumber} : aucun paiement sous 2 h, stock et code promo libérés. Vous pouvez relancer le client.`,
            link: `/admin/commandes/${evt.orderId}`,
            data: { orderId: evt.orderId, orderNumber: evt.orderNumber },
            dedupeKey: `order-expired-admin:${evt.orderId}`,
          })
          .catch(() => {});
      } catch (err) {
        this.logger.error(
          `Expiration commande ${String(_id)} échouée : ${(err as Error).message}`,
        );
      }
    }
    if (expired)
      this.logger.log(`${expired} commande(s) non payée(s) annulée(s).`);
    return expired;
  }

  private async priceItems(items: OrderItemDto[]) {
    const priced = await Promise.all(
      items.map(async (item) => {
        const quantity = Math.trunc(Number(item.quantity));
        // Garde-fou : un id non valide ferait lever une CastError (500 opaque)
        // au lieu d'un message clair. On vérifie le format avant la requête.
        const ref = item.product ?? item.service;
        if (ref && !Types.ObjectId.isValid(ref))
          throw new BadRequestException('Article invalide dans le panier.');
        if (item.product) {
          const p = await this.productModel.findById(item.product);
          if (!p || p.isArchived || !p.isAvailable)
            throw new BadRequestException(
              "Un article de votre panier n'est plus disponible.",
            );
          // Produit type ballon : le prix vient de la TAILLE choisie (par
          // douzaine) ; on valide la répartition des couleurs (somme = 12×qté)
          // et le stock de la taille. Sinon, prix standard du produit.
          let price = p.price;
          let balloonSize: string | undefined;
          let balloonBreakdown: Record<string, number> | undefined;
          // Coût unitaire figé : prix d'achat du produit, ou pour un ballon le
          // coût d'une douzaine de la taille vendue (achat par paquet).
          let costPrice = Number(p.costPrice) || 0;
          if (p.productType === 'BALLOON') {
            const r = this.resolveBalloon(
              item.balloonSize,
              item.balloonBreakdown,
              p.balloonColors ?? [],
              p.balloonSizes ?? [],
              quantity,
            );
            price = r.price;
            balloonSize = r.size;
            balloonBreakdown = r.cleaned;
            // Paquet non renseigné : on garde l'ancien prix d'achat global
            // (produits créés avant l'achat par paquet).
            if (r.dozenCost != null) costPrice = r.dozenCost;
          } else if ((Number(p.stock) || 0) < quantity) {
            // Message clair avant la réservation (qui re-vérifie à l'écriture).
            const left = Math.max(0, Number(p.stock) || 0);
            throw new BadRequestException(
              left === 0
                ? `${p.name} est en rupture de stock.`
                : `Stock insuffisant pour ${p.name} : il en reste ${left}.`,
            );
          }
          return {
            product: p._id,
            name: p.name,
            price,
            // Coût d'achat FIGÉ au moment de la vente (cf. order.schema.ts).
            costPrice,
            quantity,
            image: p.images?.[0],
            selectedOptions: item.selectedOptions ?? [],
            ...(balloonSize ? { balloonSize } : {}),
            ...(balloonBreakdown ? { balloonBreakdown } : {}),
          };
        }
        if (item.service) {
          const s = await this.serviceModel.findById(item.service);
          if (!s || s.isArchived || !s.isAvailable)
            throw new BadRequestException(
              "Une prestation de votre panier n'est plus disponible.",
            );
          return {
            service: s._id,
            name: s.name,
            price: s.basePrice,
            // Une prestation n'a pas de coût d'achat de marchandise (c'est de
            // la main-d'œuvre) : coût 0, la marge est le prix entier. Ce n'est
            // donc PAS un coût « manquant », on ne la signale pas comme telle.
            costPrice: 0,
            quantity,
            image: s.images?.[0],
            selectedOptions: item.selectedOptions ?? [],
          };
        }
        throw new BadRequestException('Article invalide dans le panier.');
      }),
    );
    const subtotal = priced.reduce((sum, i) => sum + i.price * i.quantity, 0);
    // Coût total de la marchandise vendue (base du calcul de bénéfice).
    const totalCost = priced.reduce(
      (sum, i) => sum + (Number(i.costPrice) || 0) * i.quantity,
      0,
    );
    // Un PRODUIT sans coût renseigné rend le bénéfice surévalué : on le signale
    // pour l'afficher comme partiel. Une PRESTATION à coût 0 est normale (main
    // d'œuvre) et ne doit pas déclencher ce drapeau — d'où le test sur `product`.
    const profitIncomplete = priced.some(
      (i) => 'product' in i && !(Number(i.costPrice) > 0),
    );
    return { priced, subtotal, totalCost, profitIncomplete };
  }

  async create(userId: string, dto: CreateOrderDto) {
    // Sécurité : TOUS les montants sont recalculés serveur-side (articles,
    // sous-total, remise, frais). Les montants envoyés par le front sont ignorés.
    const deliveryFee = await this.resolveDeliveryFee(dto);
    const { priced, subtotal, totalCost, profitIncomplete } =
      await this.priceItems(dto.items);

    // Remise : uniquement via un code promo validé serveur-side. La validation
    // (lecture : dates, minimum, déjà utilisé) se fait ici pour échouer vite ;
    // la RÉSERVATION de l'usage (quota) se fait dans la transaction ci-dessous.
    let discount = 0;
    if (dto.promoCode) {
      const promo = await this.promos.validate(dto.promoCode, subtotal, userId);
      discount = Math.min(Number(promo.discount) || 0, subtotal);
    }

    const total = Math.max(0, subtotal + deliveryFee - discount);
    // Bénéfice : la remise est supportée par le commerçant, elle vient donc en
    // déduction de la marge. Les frais de livraison sont exclus des deux côtés
    // (refacturés au client, ce n'est pas une marge commerciale).
    const profit = subtotal - discount - totalCost;

    // Transaction ACID : réservation du code promo + création de la commande +
    // réservation du stock = tout ou rien. Si le stock manque ou que le code
    // vient d'être épuisé par un autre client, RIEN n'est écrit (avant, il
    // fallait « rendre » le code à la main et le stock pouvait passer négatif).
    // Nouvel essai si le numéro de commande tombe sur un numéro déjà pris.
    let order: OrderDocument | undefined;
    for (let attempt = 0; !order; attempt++) {
      const orderNumber = this.generateOrderNumber(attempt);
      try {
        order = await this.tx.run(async (session) => {
          if (dto.promoCode) {
            const reserved = await this.promos.markUsed(
              dto.promoCode,
              userId,
              session,
            );
            if (!reserved)
              throw new BadRequestException(
                "Ce code promo n'est plus disponible. Retirez-le pour continuer.",
              );
          }
          const [created] = await this.orderModel.create(
            [
              {
                client: userId,
                items: priced,
                deliveryAddress: dto.deliveryAddress,
                deliveryType: dto.deliveryType,
                deliveryZone: dto.deliveryZoneId || undefined,
                promoCode: dto.promoCode,
                notes: dto.notes,
                deliveryFee,
                subtotal,
                discount,
                total,
                totalCost,
                profit,
                profitIncomplete,
                orderNumber,
                standardStockReserved: true,
                statusHistory: [{ status: 'EN_ATTENTE', date: new Date() }],
              },
            ],
            { session },
          );
          await this.reserveStock(priced, session);
          return created;
        });
      } catch (e) {
        if (isDuplicateKeyError(e, 'orderNumber') && attempt < 4) continue;
        throw e;
      }
    }

    const populated = await order.populate(
      'client',
      'firstName lastName phone email',
    );

    // Notifie les admins : nouvelle commande (centre de notifications + temps réel).
    const client: any = populated.client;
    const clientName = client
      ? `${client.firstName ?? ''} ${client.lastName ?? ''}`.trim()
      : 'Un client';
    this.notifications
      .createForAdmins({
        type: 'NOUVELLE_COMMANDE',
        title: 'Nouvelle commande',
        body: `${clientName} · ${order.orderNumber} · ${total.toLocaleString('fr-FR')} FCFA`,
        link: '/admin/commandes',
        data: { orderId: String(order._id), orderNumber: order.orderNumber },
        dedupeKey: `order-new:${String(order._id)}`,
      })
      .catch(() => {});

    return populated;
  }

  async findByClient(userId: string, page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const total = await this.orderModel.countDocuments({ client: userId });
    const data = await this.orderModel
      .find({ client: userId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('payment')
      .exec();
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findAll(page = 1, limit = 20, status?: string, search?: string) {
    const query: Record<string, unknown> = {};
    if (status) query.status = status;
    if (search?.trim()) {
      // Recherche par numéro de commande (échappe les caractères regex — anti-injection).
      const safe = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.orderNumber = { $regex: safe, $options: 'i' };
    }
    const skip = (page - 1) * limit;
    const total = await this.orderModel.countDocuments(query);
    const data = await this.orderModel
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('client', 'firstName lastName phone')
      .populate('payment')
      .exec();
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findById(id: string, userId?: string) {
    const order = await this.orderModel
      .findById(id)
      .populate('client', 'firstName lastName phone email')
      .populate('payment')
      .populate('delivery');
    if (!order) throw new NotFoundException('Commande introuvable');
    if (userId && String(order.client['_id']) !== userId)
      throw new ForbiddenException('Accès refusé');
    return order;
  }

  /**
   * Numéro de commande lisible (LUN-AAAA-12345). Le 1er essai garde la forme
   * historique (5 derniers chiffres de l'horodatage) ; en cas de collision avec
   * un numéro existant (index unique), les essais suivants tirent au hasard.
   */
  private generateOrderNumber(attempt: number) {
    const digits =
      attempt === 0
        ? String(Date.now()).slice(-5)
        : String(randomInt(0, 100_000)).padStart(5, '0');
    return `LUN-${new Date().getFullYear()}-${digits}`;
  }

  /**
   * Lecture d'une commande DANS la transaction d'un service appelant
   * (paiements). Non peuplée : `client` est l'ObjectId.
   */
  findByIdInTx(id: string, session: ClientSession | undefined) {
    return this.loadOrder(id, session);
  }

  /** Charge une commande dans la session courante (id invalide → 404). */
  private async loadOrder(id: string, session: ClientSession | undefined) {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Commande introuvable');
    const order = await this.orderModel.findById(id).session(session ?? null);
    if (!order) throw new NotFoundException('Commande introuvable');
    return order;
  }

  /**
   * Applique un changement de statut DANS la transaction en cours.
   * Renvoie l'évènement temps réel à émettre une fois la transaction validée.
   */
  private async applyStatusInTx(
    session: ClientSession | undefined,
    order: OrderDocument,
    status: string,
    note?: string,
  ): Promise<OrderStatusEvent> {
    // Pas de LIVRÉ sans paiement confirmé (cash encaissé OU en ligne validé).
    if (status === 'LIVRE') {
      // refMatch : un paiement en ligne référence la commande en chaîne, un
      // encaissement admin en ObjectId (champs Mixed) → on cherche les deux.
      const paid = await this.paymentModel
        .exists({ order: refMatch(order._id), status: 'CONFIRME' })
        .session(session ?? null);
      if (!paid) {
        throw new BadRequestException(
          'Paiement non confirmé : encaissez le paiement (scan du QR en boutique pour les espèces) avant de marquer la commande livrée.',
        );
      }
    }

    // Annulation : on remet en stock ce que la commande avait réservé, UNE
    // SEULE FOIS. Le drapeau est « réclamé » par une mise à jour conditionnelle
    // atomique : deux annulations simultanées ne peuvent plus restituer le
    // stock deux fois (avant : lecture du drapeau puis écriture = course).
    if (status === 'ANNULE') {
      const claimed = await this.orderModel.updateOne(
        { _id: order._id, stockRestored: { $ne: true } },
        { $set: { stockRestored: true } },
        { session },
      );
      if (claimed.modifiedCount > 0) {
        await this.restoreStock(
          order.items as Array<Record<string, unknown>>,
          session,
          order.standardStockReserved === true,
        );
        // Le code promo consommé par cette commande redevient utilisable
        // (même garantie « une seule fois » que la remise en stock).
        if (order.promoCode)
          await this.promos.release(
            order.promoCode,
            String(order.client),
            session,
          );
      }
      order.stockRestored = true;
    }

    order.status = status;
    order.statusHistory.push({ status, date: new Date(), note });
    await order.save({ session });

    return {
      clientId: String(order.client),
      orderId: String(order._id),
      status,
      orderNumber: order.orderNumber,
    };
  }

  /** Suivi temps réel : prévient le client propriétaire (à appeler APRÈS commit). */
  emitStatus(evt: OrderStatusEvent | null | undefined) {
    if (!evt) return;
    this.gateway.notifyOrderStatus(evt.clientId, {
      orderId: evt.orderId,
      status: evt.status,
      orderNumber: evt.orderNumber,
    });
  }

  async updateStatus(id: string, status: string, note?: string) {
    const { order, evt } = await this.tx.run(async (session) => {
      const order = await this.loadOrder(id, session);
      const evt = await this.applyStatusInTx(session, order, status, note);
      return { order, evt };
    });
    this.emitStatus(evt);
    return order;
  }

  async cancel(id: string, userId: string) {
    // Contrôles ET annulation dans la même transaction : la commande ne peut
    // pas changer de statut (paiement confirmé, expédition…) entre les deux.
    const { order, evt } = await this.tx.run(async (session) => {
      const order = await this.loadOrder(id, session);
      if (String(order.client) !== userId) throw new ForbiddenException();
      if (!['EN_ATTENTE', 'CONFIRME'].includes(order.status))
        throw new ForbiddenException(
          "Impossible d'annuler une commande en cours de livraison",
        );
      const evt = await this.applyStatusInTx(
        session,
        order,
        'ANNULE',
        'Annulée par le client',
      );
      return { order, evt };
    });
    this.emitStatus(evt);
    return order;
  }

  /**
   * Rattache un paiement confirmé à sa commande et passe celle-ci à CONFIRME —
   * DANS la transaction de confirmation du paiement (tout ou rien). Ne touche
   * au statut que s'il est encore EN_ATTENTE : jamais d'écrasement d'un statut
   * plus avancé ni de « résurrection » d'une commande annulée.
   * Renvoie l'évènement temps réel à émettre après commit (ou null).
   */
  async markPaidInTx(
    orderId: string,
    paymentId: Types.ObjectId,
    method: string,
    session: ClientSession | undefined,
  ): Promise<OrderStatusEvent | null> {
    const order = await this.orderModel
      .findById(orderId)
      .session(session ?? null);
    if (!order) return null;
    order.payment = paymentId;
    let evt: OrderStatusEvent | null = null;

    // Paiement arrivé APRÈS l'annulation automatique (client parti puis revenu
    // payer, ou confirmation KKiaPay tardive) : l'argent est encaissé, on
    // réactive la commande si le stock le permet encore, sinon l'admin doit
    // décider (servir autrement ou rembourser). Le stock est vérifié AVANT la
    // réservation : une erreur ici annulerait la confirmation du paiement.
    if (order.status === 'ANNULE' && order.expiredUnpaid) {
      const items = order.items as Array<Record<string, unknown>>;
      if (await this.canReserveStock(items, session)) {
        await this.reserveStock(items, session);
        order.stockRestored = false;
        order.standardStockReserved = true;
        order.expiredUnpaid = false;
        order.status = 'EN_ATTENTE'; // passe à CONFIRME juste en dessous
        order.statusHistory.push({
          status: 'EN_ATTENTE',
          date: new Date(),
          note: 'Réactivée : paiement reçu après l’annulation automatique',
        });
      } else {
        this.notifications
          .createForAdmins({
            type: 'PAIEMENT_COMMANDE_ANNULEE',
            title: 'Paiement sur une commande annulée',
            body: `${order.orderNumber} : payée après son annulation automatique, mais le stock n'est plus disponible. À servir autrement ou à rembourser.`,
            link: `/admin/commandes/${String(order._id)}`,
            data: {
              orderId: String(order._id),
              orderNumber: order.orderNumber,
            },
            dedupeKey: `order-paid-after-expiry:${String(order._id)}`,
          })
          .catch(() => {});
      }
    }

    if (order.status === 'EN_ATTENTE') {
      order.status = 'CONFIRME';
      order.statusHistory.push({
        status: 'CONFIRME',
        date: new Date(),
        note:
          method === 'CASH'
            ? 'Paiement en espèces encaissé'
            : 'Paiement en ligne confirmé',
      });
      evt = {
        clientId: String(order.client),
        orderId: String(order._id),
        status: 'CONFIRME',
        orderNumber: order.orderNumber,
      };
    }
    await order.save({ session });
    return evt;
  }
}
