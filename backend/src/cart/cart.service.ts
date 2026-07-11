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
import { UsersService } from '../users/users.service';
import { MailService } from '../mail/mail.service';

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
  ) {}

  /** Renvoie le panier de l'utilisateur, peuplé et nettoyé des lignes orphelines. */
  async getCart(userId: string) {
    let cart = await this.cartModel
      .findOne({ user: userId })
      .populate('items.product')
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
        }))
      : [];

    const incoming = await this.normalize(guestItems);

    for (const inc of incoming) {
      const match = current.find(
        (c) =>
          String(c.product ?? '') === String(inc.product ?? '') &&
          String(c.service ?? '') === String(inc.service ?? ''),
      );
      if (match) match.quantity += inc.quantity;
      else current.push(inc);
    }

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

  // ─── Relance « panier abandonné » ───────────────────────────────────
  /**
   * Toutes les 15 min : relance (une seule fois) les paniers non vides,
   * rattachés à un compte avec email, inactifs depuis ≥ 1h et ≤ 25h
   * (au-delà on considère que c'est trop tard), et pas encore relancés.
   */
  @Cron(CronExpression.EVERY_30_MINUTES)
  async sendAbandonedCartReminders(): Promise<void> {
    // Fonctionnalité en place mais désactivée tant que l'envoi d'emails n'est
    // pas activé (MAIL_ENABLED=true). On sort immédiatement sans toucher la base.
    if (!this.mail.isEnabled()) return;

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
      .populate('items.product')
      .populate('items.service')
      .limit(100); // garde-fou : on traite par lots

    if (!carts.length) return;
    this.logger.log(`Panier abandonné : ${carts.length} à relancer.`);

    for (const cart of carts) {
      try {
        const user = await this.users
          .findById(String(cart.user))
          .catch(() => null);
        if (!user?.email) continue;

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

        await this.mail.sendAbandonedCart(user.email, {
          firstName: user.firstName,
          items,
        });

        // Marque comme relancé : ne sera plus jamais repris (sauf modif du panier).
        await this.cartModel.updateOne(
          { _id: cart._id },
          { $set: { abandonedNotifiedAt: new Date() } },
        );
      } catch (err) {
        this.logger.error(
          `Relance panier ${String(cart._id)} échouée : ${(err as Error).message}`,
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

    const [validProducts, validServices] = await Promise.all([
      productIds.length
        ? this.productModel.find({ _id: { $in: productIds } }).distinct('_id')
        : [],
      serviceIds.length
        ? this.serviceModel.find({ _id: { $in: serviceIds } }).distinct('_id')
        : [],
    ]);
    const validProductSet = new Set(validProducts.map(String));
    const validServiceSet = new Set(validServices.map(String));

    const out: NormalizedItem[] = [];
    for (const it of items) {
      const qty = Math.max(1, Math.floor(it.quantity || 1));
      if (it.product && validProductSet.has(String(it.product))) {
        // On ne fusionne PAS une ligne ballon (répartition de couleurs propre) :
        // chaque configuration reste une ligne distincte.
        const existing = it.balloonBreakdown
          ? undefined
          : out.find(
              (o) => String(o.product) === String(it.product) && !o.balloonBreakdown,
            );
        if (existing) existing.quantity += qty;
        else
          out.push({
            product: new Types.ObjectId(it.product),
            quantity: qty,
            selectedOptions: it.selectedOptions,
            ...(it.balloonSize ? { balloonSize: it.balloonSize } : {}),
            ...(it.balloonBreakdown ? { balloonBreakdown: it.balloonBreakdown } : {}),
          });
      } else if (it.service && validServiceSet.has(String(it.service))) {
        out.push({
          service: new Types.ObjectId(it.service),
          quantity: qty,
          selectedOptions: it.selectedOptions,
        });
      }
    }
    return out;
  }
}
