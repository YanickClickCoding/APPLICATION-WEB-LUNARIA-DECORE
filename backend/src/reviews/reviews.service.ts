import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Review } from '../common/schemas/review.schema';
import { Order, OrderDocument } from '../common/schemas/order.schema';
import { Product, ProductDocument } from '../common/schemas/product.schema';
import { NotificationsService } from '../notifications/notifications.service';

type ReviewDoc = Review & { _id: string };

interface CreateReviewInput {
  orderId?: string;
  rating?: number;
  title?: string;
  comment?: string;
}

@Injectable()
export class ReviewsService {
  constructor(
    @InjectModel(Review.name) private reviewModel: Model<ReviewDoc>,
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    private notifications: NotificationsService,
  ) {}

  /**
   * Crée un avis « achat vérifié » : le client doit posséder la commande ET
   * celle-ci doit être livrée. Un seul avis par commande.
   */
  async create(userId: string, data: CreateReviewInput) {
    const rating = Number(data.rating);
    if (!rating || rating < 1 || rating > 5) {
      throw new BadRequestException('Note invalide (1 à 5).');
    }
    const comment = (data.comment ?? '').trim();
    if (comment.length < 3) {
      throw new BadRequestException('Le commentaire est trop court.');
    }
    if (!data.orderId || !Types.ObjectId.isValid(data.orderId)) {
      throw new BadRequestException('Commande invalide.');
    }

    const order = await this.orderModel.findById(data.orderId);
    if (!order) throw new NotFoundException('Commande introuvable.');
    if (String(order.client) !== userId) {
      throw new ForbiddenException("Cette commande ne vous appartient pas.");
    }
    if (order.status !== 'LIVRE') {
      throw new BadRequestException(
        'Vous pourrez laisser un avis une fois la commande livrée.',
      );
    }

    // Un seul avis par commande.
    const existing = await this.reviewModel.findOne({ order: data.orderId });
    if (existing) {
      throw new BadRequestException('Vous avez déjà laissé un avis pour cette commande.');
    }

    const review = await this.reviewModel.create({
      client: userId,
      order: order._id,
      rating,
      title: data.title?.trim(),
      comment,
      status: 'EN_ATTENTE',
    });

    this.notifications
      .createForAdmins({
        type: 'NOUVEL_AVIS',
        title: 'Nouvel avis',
        body: `Un nouvel avis (${rating}★) est en attente de modération.`,
        link: '/admin/avis',
        data: { reviewId: String(review._id) },
        dedupeKey: `review-new:${String(review._id)}`,
      })
      .catch(() => {});

    return review;
  }

  /** Diagnostic : pour chaque commande notée, l'ID de ses produits + le statut
   *  de l'avis. Permet de voir si l'ID produit de la commande existe encore. */
  async diagnostic() {
    const reviews = await this.reviewModel.find().select('order status rating').lean().exec();
    const orderIds = reviews
      .map((r) => (r as { order?: unknown }).order)
      .filter(Boolean)
      .map((o) => String(o));
    const orders = await this.orderModel
      .find({ _id: { $in: orderIds } })
      .select('_id orderNumber items')
      .lean()
      .exec();
    return {
      reviews: reviews.map((r) => ({
        order: String((r as { order?: unknown }).order),
        status: (r as { status?: string }).status,
        rating: (r as { rating?: number }).rating,
      })),
      orders: orders.map((o) => ({
        _id: String(o._id),
        orderNumber: (o as { orderNumber?: string }).orderNumber,
        productIds: ((o.items as { product?: unknown }[]) ?? []).map((it) =>
          it.product ? String(it.product) : null,
        ),
      })),
    };
  }

  /** Admin : tous les avis (modération). */
  findAll() {
    return this.reviewModel
      .find()
      .populate('client', 'firstName lastName')
      .populate('product', 'name')
      .populate('service', 'name')
      .populate('order', 'orderNumber')
      .sort({ createdAt: -1 })
      .exec();
  }

  /** Public : avis approuvés récents (pour l'accueil / témoignages). */
  findApprovedPublic(limit = 6) {
    return this.reviewModel
      .find({ status: 'APPROUVE' })
      .populate('client', 'firstName lastName avatar')
      .sort({ approvedAt: -1, createdAt: -1 })
      .limit(limit)
      .exec();
  }

  /** Les avis d'un client (pour savoir ce qu'il a déjà noté). */
  findMine(userId: string) {
    return this.reviewModel
      .find({ client: userId })
      .populate('order', 'orderNumber')
      .sort({ createdAt: -1 })
      .exec();
  }

  /**
   * Commandes livrées du client n'ayant pas encore d'avis → le front sait sur
   * lesquelles proposer « Donner mon avis ».
   */
  async reviewableOrderIds(userId: string): Promise<string[]> {
    const delivered = await this.orderModel
      .find({ client: userId, status: 'LIVRE' })
      .select('_id')
      .exec();
    if (!delivered.length) return [];
    const reviewed = await this.reviewModel
      .find({ client: userId, order: { $ne: null } })
      .select('order')
      .exec();
    const reviewedSet = new Set(reviewed.map((r) => String((r as { order?: unknown }).order)));
    return delivered
      .map((o) => String(o._id))
      .filter((id) => !reviewedSet.has(id));
  }

  /**
   * Avis approuvés portant sur un produit : ce sont les avis approuvés dont la
   * commande contient ce produit (les avis sont liés à la commande, pas
   * directement au produit).
   */
  async findByProduct(productId: string) {
    const orderIds = await this.orderIdsContainingProduct(productId);
    if (!orderIds.length) return [];
    const reviews = await this.reviewModel
      .find({ order: { $in: orderIds }, status: 'APPROUVE' })
      .populate('client', 'firstName lastName avatar')
      .sort({ approvedAt: -1, createdAt: -1 })
      .exec();
    // Auto-réparation : on aligne la note stockée du produit sur les avis réels
    // (rattrape les avis approuvés avant la mise en place du recalcul).
    this.recalcRatingsForProduct(productId).catch(() => {});
    return reviews;
  }

  async approve(id: string) {
    const r = await this.reviewModel.findByIdAndUpdate(
      id,
      { status: 'APPROUVE', approvedAt: new Date() },
      { new: true },
    );
    if (!r) throw new NotFoundException();
    // Répercute la note sur chaque produit de la commande notée.
    if ((r as { order?: unknown }).order) {
      await this.recalcRatingsForOrder(String((r as { order?: unknown }).order));
    }
    return r;
  }

  async remove(id: string) {
    const r = await this.reviewModel.findByIdAndDelete(id);
    if (!r) throw new NotFoundException();
    // Un avis supprimé ne doit plus compter : on recalcule les produits liés.
    if ((r as { order?: unknown }).order) {
      await this.recalcRatingsForOrder(String((r as { order?: unknown }).order));
    }
    return { deleted: true };
  }

  // ─── Notes produits ─────────────────────────────────────────────────

  /** IDs des commandes contenant un produit donné. On charge les commandes qui
   *  ont un avis (peu nombreuses) et on compare items.product EN MÉMOIRE en
   *  string : robuste quel que soit le type stocké (ObjectId ou chaîne). */
  private async orderIdsContainingProduct(productId: string): Promise<string[]> {
    if (!productId) return [];
    // Uniquement les commandes réellement notées (limite le volume).
    const reviewedOrderIds = await this.reviewModel
      .find({ order: { $ne: null } })
      .distinct('order')
      .exec();
    if (!reviewedOrderIds.length) return [];
    const orders = await this.orderModel
      .find({ _id: { $in: reviewedOrderIds } })
      .select('_id items')
      .lean()
      .exec();
    const target = String(productId);
    return orders
      .filter((o) =>
        ((o.items as { product?: unknown }[]) ?? []).some(
          (it) => it.product && String(it.product) === target,
        ),
      )
      .map((o) => String(o._id));
  }

  /** Recalcule average/count de chaque produit de la commande à partir des
   *  avis APPROUVÉS des commandes qui contiennent ce produit. */
  private async recalcRatingsForOrder(orderId: string) {
    const order = await this.orderModel.findById(orderId).select('items').exec();
    if (!order) return;
    const productIds = ((order.items as { product?: Types.ObjectId }[]) ?? [])
      .map((it) => it.product)
      .filter(Boolean) as Types.ObjectId[];
    for (const pid of productIds) {
      await this.recalcRatingsForProduct(String(pid));
    }
  }

  private async recalcRatingsForProduct(productId: string) {
    const orderIds = await this.orderIdsContainingProduct(productId);
    const reviews = await this.reviewModel
      .find({ order: { $in: orderIds }, status: 'APPROUVE' })
      .select('rating')
      .exec();
    const count = reviews.length;
    const average = count
      ? Math.round((reviews.reduce((s, r) => s + (r.rating ?? 0), 0) / count) * 10) / 10
      : 0;
    await this.productModel
      .findByIdAndUpdate(productId, { $set: { ratings: { average, count } } })
      .exec();
  }
}
