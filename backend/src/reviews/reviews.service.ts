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

  /** TEMP diagnostic : commandes notées, leurs items (id+nom), + le produit Fleures. */
  async diagnostic() {
    const reviews = await this.reviewModel.find().select('order status').lean().exec();
    const orderIds = reviews
      .map((r) => (r as { order?: unknown }).order)
      .filter(Boolean)
      .map((o) => String(o));
    const orders = await this.orderModel
      .find({ _id: { $in: orderIds } })
      .select('_id orderNumber items')
      .lean()
      .exec();
    // Ce que orderIdsContainingProduct trouve pour Fleures + les avis matchés.
    const fleuresId = '6a4c88820d345e1129239b97';
    const matchedOrderIds = await this.orderIdsContainingProduct(fleuresId);
    const matchedReviews = await this.reviewModel
      .find({ order: { $in: matchedOrderIds }, status: 'APPROUVE' })
      .select('comment status order')
      .lean()
      .exec();
    return {
      reviewCount: reviews.length,
      matchedOrderIds,
      matchedReviewsCount: matchedReviews.length,
      matchedReviews: matchedReviews.map((r) => ({
        comment: (r as { comment?: string }).comment,
        order: String((r as { order?: unknown }).order),
      })),
      reviewOrders: reviews.map((r) => String((r as { order?: unknown }).order)),
      orders: orders.map((o) => ({
        orderNumber: (o as { orderNumber?: string }).orderNumber,
        items: ((o.items as { product?: unknown; name?: string }[]) ?? []).map((it) => ({
          productId: it.product ? String(it.product) : null,
          name: it.name,
        })),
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

  /** IDs des commandes contenant un produit donné. On matche par ID (ObjectId
   *  ou string) MAIS AUSSI par NOM de produit (items.name) : le nom survit à un
   *  re-seed qui régénère les IDs, contrairement à l'ID stocké dans la commande.
   *  On compare en mémoire pour être insensible au type. */
  private async orderIdsContainingProduct(productId: string): Promise<string[]> {
    if (!productId) return [];
    // Nom du produit courant (pour matcher les commandes passées avant un re-seed).
    const product = await this.productModel.findById(productId).select('name').lean().exec();
    const productName = (product as { name?: string })?.name?.trim().toLowerCase();

    const reviewedOrderIds = await this.reviewModel
      .find({ order: { $ne: null } })
      .distinct('order')
      .exec();
    if (!reviewedOrderIds.length) return [];
    const orders = await this.orderModel
      .find({ _id: { $in: reviewedOrderIds.map((o) => String(o)) } })
      .select('_id items')
      .lean()
      .exec();

    const targetId = String(productId);
    return orders
      .filter((o) =>
        ((o.items as { product?: unknown; name?: string }[]) ?? []).some((it) => {
          if (it.product && String(it.product) === targetId) return true;
          if (productName && it.name && it.name.trim().toLowerCase() === productName) return true;
          return false;
        }),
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
