import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import { Cart, CartDocument } from '../common/schemas/cart.schema';
import { Product, ProductDocument } from '../common/schemas/product.schema';
import {
  DecorationService,
  DecorationServiceDocument,
} from '../common/schemas/decoration-service.schema';
import { CartItemDto } from './dto/cart-item.dto';
import { PUBLIC_EXCLUDE } from '../products/products.service';
import { UsersService } from '../users/users.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';

/** Ligne de panier normalisée (références + quantité), avant persistance. */
interface NormalizedItem {
  product?: Types.ObjectId;
  service?: Types.ObjectId;
  quantity: number;
  selectedOptions?: string[];
  balloonSize?: string;
  balloonBreakdown?: Record<string, number>;
}

@Injectable()
export class CartService {
  private readonly logger = new Logger(CartService.name);

  constructor(
    @InjectModel(Cart.name) private cartModel: Model<CartDocument>,
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @InjectModel(DecorationService.name)
    private serviceModel: Model<DecorationServiceDocument>,
    private users: UsersService,
    private mail: MailService,
    private notifications: NotificationsService,
  ) {}

  /** Renvoie le panier de l'utilisateur, peuplé et nettoyé des lignes orphelines. */
  async getCart(userId: string) {
    let cart = await this.cartModel
      .findOne({ user: userId })
      .populate({ path: 'items.product', select: PUBLIC_EXCLUDE })
      .populate('items.service');

    if (!cart) {
      cart = await this.cartModel.create({ user: userId, items: [] });
      return cart;
    }

    // Filtre les lignes dont le produit/service a disparu (cohérence post-reseed)
    const items = (cart.items as any[]).filter(
      (it) => it.product || it.service,
    );
    if (items.length !== (cart.items as any[]).length) {
      cart.items = items;
      await cart.save();
    }
    return cart;
  }

  /** Remplace intégralement les lignes du panier (sync depuis le front). */
  async setCart(userId: string, items: CartItemDto[]) {
    const normalized = await this.normalize(items);
    await this.cartModel.findOneAndUpdate(
      { user: userId },
      {
        // Le panier change → on réarme la relance (nouveau cycle possible).
        $set: { items: normalized, abandonedNotifiedAt: null },
        $setOnInsert: { user: userId },
      },
      { upsert: true, new: true },
    );
    return this.getCart(userId);
  }

  /** Fusionne un panier invité dans celui du compte (additionne les quantités). */
  async merge(userId: string, guestItems: CartItemDto[]) {
    const cart = await this.cartModel.findOne({ user: userId });
    const current: NormalizedItem[] = cart
      ? (cart.items as any[]).map((it) => ({
          product: it.product,
          service: it.service,
          quantity: it.quantity,
          selectedOptions: it.selectedOptions,
          // Sans ces champs, une ligne ballon perdait sa répartition à la fusion.
          ...(it.balloonSize ? { balloonSize: it.balloonSize } : {}),
          ...(it.balloonBreakdown
            ? { balloonBreakdown: it.balloonBreakdown }
            : {}),
        }))
      : [];

    const incoming = await this.normalize(guestItems);

    for (const inc of incoming) {
      // Une ligne ballon (répartition propre) ne se fusionne jamais.
      const match = inc.balloonBreakdown
        ? undefined
        : current.find(
            (c) =>
              !c.balloonBreakdown &&
              String(c.product ?? '') === String(inc.product ?? '') &&
              String(c.service ?? '') === String(inc.service ?? ''),
          );
      if (match) match.quantity += inc.quantity;
      else current.push(inc);
    }
    // Les quantités additionnées ne doivent pas dépasser le stock.
    this.capToStock(
      current,
      await this.productStocks(
        current.filter((c) => c.product).map((c) => c.product),
      ),
    );

    await this.cartModel.findOneAndUpdate(
      { user: userId },
      { $set: { items: current }, $setOnInsert: { user: userId } },
      { upsert: true, new: true },
    );
    return this.getCart(userId);
  }

  async clear(userId: string) {
    await this.cartModel.findOneAndUpdate(
      { user: userId },
      // Panier vidé (souvent après commande) : plus rien à relancer.
      { $set: { items: [], abandonedNotifiedAt: null } },
      { upsert: true },
    );
    return this.getCart(userId);
  }

  // ─── Panier abandonné : alerte l'admin (+ email client si activé) ────────
  /**
   * Toutes les 30 min : repère (une seule fois) les paniers non vides,
   * rattachés à un compte, inactifs depuis ≥ 1h et ≤ 25h (au-delà, trop tard),
   * et pas encore traités.
   *
   * Comportement voulu (budget email limité) : on NOTIFIE L'ADMIN via la cloche
   * — l'admin relancera le client lui-même (email/WhatsApp manuel). L'email
   * automatique au client n'est envoyé QUE si l'envoi d'emails est activé
   * (MAIL_ENABLED) ; sinon on se contente de l'alerte admin. La notification
   * admin ne dépend donc PAS de MAIL_ENABLED : elle fonctionne dès maintenant.
   */
  @Cron(CronExpression.EVERY_30_MINUTES)
  async sendAbandonedCartReminders(): Promise<void> {
    const now = Date.now();
    const oneHourAgo = new Date(now - 1 * 60 * 60 * 1000);
    const cutoff = new Date(now - 25 * 60 * 60 * 1000);

    const carts = await this.cartModel
      .find({
        user: { $ne: null },
        'items.0': { $exists: true }, // au moins une ligne
        abandonedNotifiedAt: null,
        updatedAt: { $lte: oneHourAgo, $gte: cutoff },
      })
      .populate({ path: 'items.product', select: PUBLIC_EXCLUDE })
      .populate('items.service')
      .limit(100); // garde-fou : on traite par lots

    if (!carts.length) return;
    this.logger.log(`Panier abandonné : ${carts.length} à signaler.`);

    for (const cart of carts) {
      try {
        const user = await this.users
          .findById(String(cart.user))
          .catch(() => null);
        if (!user) continue;

        const items = (cart.items as any[])
          .map((it) => {
            const entity = it.product || it.service;
            if (!entity) return null;
            return {
              name: entity.name as string,
              quantity: it.quantity ?? 1,
              price: it.price ?? entity.price ?? entity.basePrice ?? 0,
            };
          })
          .filter(Boolean) as {
          name: string;
          quantity: number;
          price: number;
        }[];
        if (!items.length) continue;

        const nbArticles = items.reduce((n, it) => n + (it.quantity || 1), 0);
        const contact = user.phone || user.email || '';

        // 1) Alerte ADMIN (toujours) : l'admin relance le client manuellement.
        await this.notifications
          .createForAdmins({
            type: 'PANIER_ABANDONNE',
            title: 'Panier abandonné',
            body: `${user.firstName} ${user.lastName ?? ''} · ${nbArticles} article${nbArticles > 1 ? 's' : ''}${contact ? ` · ${contact}` : ''}`,
            link: '/admin/clients',
            data: {
              userId: String(user._id),
              cartId: String(cart._id),
              items,
            },
            // Un seul rappel par panier abandonné (pas de spam si le panier
            // reste inchangé d'un passage de cron à l'autre).
            dedupeKey: `abandoned-cart:${String(cart._id)}`,
          })
          .catch((err) =>
            this.logger.error(
              `Alerte admin panier ${String(cart._id)} échouée : ${(err as Error).message}`,
            ),
          );

        // 2) Email client : UNIQUEMENT si l'envoi d'emails est activé (budget).
        //    Le code d'email est laissé intact, simplement conditionné.
        if (this.mail.isEnabled() && user.email) {
          await this.mail
            .sendAbandonedCart(user.email, { firstName: user.firstName, items })
            .catch(() => {});
        }

        // Marque comme traité : ne sera plus repris (sauf modification du panier,
        // qui remet abandonedNotifiedAt à null → nouvelle alerte possible).
        await this.cartModel.updateOne(
          { _id: cart._id },
          { $set: { abandonedNotifiedAt: new Date() } },
        );
      } catch (err) {
        this.logger.error(
          `Traitement panier abandonné ${String(cart._id)} échoué : ${(err as Error).message}`,
        );
      }
    }
  }

  /**
   * Transforme les DTO en lignes valides : ne garde que les produits/services
   * qui existent réellement, agrège les doublons.
   */
  private async normalize(items: CartItemDto[]): Promise<NormalizedItem[]> {
    if (!items?.length) return [];

    const productIds = items
      .filter((i) => i.product)
      .map((i) => i.product as string);
    const serviceIds = items
      .filter((i) => i.service)
      .map((i) => i.service as string);

    const [stocks, validServices] = await Promise.all([
      this.productStocks(productIds),
      serviceIds.length
        ? this.serviceModel.find({ _id: { $in: serviceIds } }).distinct('_id')
        : [],
    ]);
    const validServiceSet = new Set(validServices.map(String));

    const out: NormalizedItem[] = [];
    for (const it of items) {
      const qty = Math.max(1, Math.floor(it.quantity || 1));
      if (it.product && stocks.has(String(it.product))) {
        // On ne fusionne PAS une ligne ballon (répartition de couleurs propre) :
        // chaque configuration reste une ligne distincte.
        const existing = it.balloonBreakdown
          ? undefined
          : out.find(
              (o) =>
                String(o.product) === String(it.product) && !o.balloonBreakdown,
            );
        if (existing) existing.quantity += qty;
        else
          out.push({
            product: new Types.ObjectId(it.product),
            quantity: qty,
            selectedOptions: it.selectedOptions,
            ...(it.balloonSize ? { balloonSize: it.balloonSize } : {}),
            ...(it.balloonBreakdown
              ? { balloonBreakdown: it.balloonBreakdown }
              : {}),
          });
      } else if (it.service && validServiceSet.has(String(it.service))) {
        out.push({
          service: new Types.ObjectId(it.service),
          quantity: qty,
          selectedOptions: it.selectedOptions,
        });
      }
    }
    return this.capToStock(out, stocks);
  }

  /** Stock de chaque produit existant (id → stock). */
  private async productStocks(
    ids: (string | Types.ObjectId | undefined)[],
  ): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    const rows = await this.productModel
      .find({ _id: { $in: ids.filter(Boolean).map(String) } })
      .select('stock')
      .lean<{ _id: Types.ObjectId; stock?: number }[]>();
    return new Map(rows.map((r) => [String(r._id), Number(r.stock) || 0]));
  }

  /**
   * Plafonne la quantité d'un produit standard à son stock : le panier ne
   * peut pas contenir plus que ce qui est disponible. Les lignes ballon
   * (stock par couleur, vérifié à la commande) ne sont pas concernées. Une
   * ligne en rupture garde 1 article pour que le client voie qu'elle l'est.
   */
  private capToStock(
    items: NormalizedItem[],
    stocks: Map<string, number>,
  ): NormalizedItem[] {
    for (const it of items) {
      if (!it.product || it.balloonBreakdown) continue;
      const stock = stocks.get(String(it.product));
      if (stock !== undefined)
        it.quantity = Math.max(1, Math.min(it.quantity, stock));
    }
    return items;
  }
}
