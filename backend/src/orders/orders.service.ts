import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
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

@Injectable()
export class OrdersService {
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
    }[],
    quantity: number,
  ): { price: number; size: string; cleaned: Record<string, number> } {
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
    return { price: Number(size.price) || 0, size: size.name, cleaned };
  }

  /**
   * Ajuste le stock des produits ballon d'une commande, PAR COULEUR et par
   * taille. `sign = -1` retire (à la commande), `sign = +1` remet (annulation).
   * Le champ `stock` total est mis à jour en parallèle pour rester cohérent avec
   * l'affichage global. À la restauration, on ne dépasse évidemment jamais : on
   * remet exactement ce qui avait été commandé.
   */
  private async adjustBalloonStock(
    items: Array<Record<string, unknown>>,
    sign: 1 | -1,
  ) {
    const ops: Promise<unknown>[] = [];
    for (const item of items) {
      const size = item.balloonSize as string | undefined;
      const breakdown = item.balloonBreakdown as
        | Record<string, number>
        | undefined;
      if (!item.product || !size || !breakdown) continue;
      const inc: Record<string, number> = {};
      let total = 0;
      for (const [color, raw] of Object.entries(breakdown)) {
        const n = Math.trunc(Number(raw)) || 0;
        if (n <= 0) continue;
        inc[`balloonSizes.$.stockByColor.${color}`] = sign * n;
        total += n;
      }
      if (total <= 0) continue;
      inc['balloonSizes.$.stock'] = sign * total;
      ops.push(
        this.productModel.updateOne(
          { _id: item.product, 'balloonSizes.name': size },
          { $inc: inc },
        ),
      );
    }
    if (ops.length) await Promise.all(ops);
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
          }
          return {
            product: p._id,
            name: p.name,
            price,
            // Coût d'achat FIGÉ au moment de la vente (cf. order.schema.ts).
            costPrice: Number(p.costPrice) || 0,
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

    // Remise : uniquement via un code promo validé serveur-side.
    // On valide PUIS on réserve l'usage AVANT de créer la commande : la
    // réservation (markUsed) est atomique et fait autorité sur le quota. Si
    // elle échoue, c'est qu'un autre client a pris le dernier usage entre-temps
    // — on refuse alors la remise plutôt que d'enregistrer une commande à prix
    // réduit sur un code épuisé.
    let discount = 0;
    let promoReserved = false;
    if (dto.promoCode) {
      const promo = await this.promos.validate(dto.promoCode, subtotal, userId);
      promoReserved = await this.promos.markUsed(dto.promoCode, userId);
      if (!promoReserved)
        throw new BadRequestException(
          "Ce code promo n'est plus disponible. Retirez-le pour continuer.",
        );
      discount = Math.min(Number(promo.discount) || 0, subtotal);
    }

    const total = Math.max(0, subtotal + deliveryFee - discount);
    // Bénéfice : la remise est supportée par le commerçant, elle vient donc en
    // déduction de la marge. Les frais de livraison sont exclus des deux côtés
    // (refacturés au client, ce n'est pas une marge commerciale).
    const profit = subtotal - discount - totalCost;

    const orderNumber = `LUN-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
    let order: OrderDocument;
    try {
      order = await this.orderModel.create({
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
        statusHistory: [{ status: 'EN_ATTENTE', date: new Date() }],
      });
    } catch (e) {
      // L'usage du code a été réservé juste avant : si la commande n'a pas pu
      // être créée, on le rend au client — sinon son code serait consommé sans
      // qu'aucune commande n'existe.
      if (promoReserved && dto.promoCode)
        await this.promos.releaseUse(dto.promoCode, userId).catch(() => {});
      throw e;
    }

    // Décrémente le stock des couleurs pour les produits ballon commandés
    // (réservation dès la commande).
    await this.adjustBalloonStock(priced, -1);

    // (l'usage du code promo a déjà été réservé atomiquement plus haut, avant
    // la création de la commande)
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
        body: `${clientName} · ${orderNumber} · ${total.toLocaleString('fr-FR')} FCFA`,
        link: '/admin/commandes',
        data: { orderId: String(order._id), orderNumber },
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

  async updateStatus(id: string, status: string, note?: string) {
    const order = await this.orderModel.findById(id);
    if (!order) throw new NotFoundException('Commande introuvable');

    // Annulation : on remet en stock ce qui avait été réservé à la commande
    // (ballons par couleur/taille), une seule fois.
    if (status === 'ANNULE' && !order.stockRestored) {
      await this.adjustBalloonStock(order.items as any[], 1);
      order.stockRestored = true;
    }

    // Pas de LIVRÉ sans paiement confirmé (cash encaissé OU en ligne validé).
    if (status === 'LIVRE') {
      const paid = await this.paymentModel.exists({
        order: order._id,
        status: 'CONFIRME',
      });
      if (!paid) {
        throw new BadRequestException(
          'Paiement non confirmé : encaissez le paiement (scan du QR en boutique pour les espèces) avant de marquer la commande livrée.',
        );
      }
    }

    order.status = status;
    order.statusHistory.push({ status, date: new Date(), note });
    await order.save();

    // Suivi temps réel : prévenir le client propriétaire de la commande.
    this.gateway.notifyOrderStatus(String(order.client), {
      orderId: String(order._id),
      status,
      orderNumber: order.orderNumber,
    });

    return order;
  }

  async cancel(id: string, userId: string) {
    const order = await this.orderModel.findById(id);
    if (!order) throw new NotFoundException('Commande introuvable');
    if (String(order.client) !== userId) throw new ForbiddenException();
    if (!['EN_ATTENTE', 'CONFIRME'].includes(order.status))
      throw new ForbiddenException(
        "Impossible d'annuler une commande en cours de livraison",
      );
    return this.updateStatus(id, 'ANNULE', 'Annulée par le client');
  }

  async linkPayment(orderId: string, paymentId: string) {
    return this.orderModel.findByIdAndUpdate(
      orderId,
      { payment: paymentId },
      { new: true },
    );
  }
}
