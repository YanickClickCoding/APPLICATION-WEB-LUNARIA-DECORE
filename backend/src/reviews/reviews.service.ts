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
import {
  DecorationPlanning,
  PlanningDocument,
} from '../common/schemas/planning.schema';
import {
  DecorationService,
  DecorationServiceDocument,
} from '../common/schemas/decoration-service.schema';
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
    @InjectModel(DecorationPlanning.name)
    private planningModel: Model<PlanningDocument>,
    @InjectModel(DecorationService.name)
    private serviceModel: Model<DecorationServiceDocument>,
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

  /**
   * Crée un avis sur un ÉVÉNEMENT (planification) : le client doit posséder
   * l'événement ET celui-ci doit être TERMINÉ. Un seul avis par événement.
   * L'avis part en modération (EN_ATTENTE) comme pour les produits.
   */
  async createForService(
    userId: string,
    data: { planningId?: string; rating?: number; title?: string; comment?: string },
  ) {
    const rating = Number(data.rating);
    if (!rating || rating < 1 || rating > 5)
      throw new BadRequestException('Note invalide (1 à 5).');
    const comment = (data.comment ?? '').trim();
    if (comment.length < 3)
      throw new BadRequestException('Le commentaire est trop court.');
    if (!data.planningId || !Types.ObjectId.isValid(data.planningId))
      throw new BadRequestException('Événement invalide.');

    const planning = await this.planningModel.findById(data.planningId);
    if (!planning) throw new NotFoundException('Événement introuvable.');
    if (String(planning.client) !== userId)
      throw new ForbiddenException("Cet événement ne vous appartient pas.");
    if (planning.status !== 'TERMINE')
      throw new BadRequestException(
        "Vous pourrez laisser un avis une fois l'événement terminé.",
      );

    const existing = await this.reviewModel.findOne({ planning: planning._id });
    if (existing)
      throw new BadRequestException('Vous avez déjà laissé un avis pour cet événement.');

    const review = await this.reviewModel.create({
      client: userId,
      planning: planning._id,
      // Rattache le service concerné s'il est connu (sinon avis d'événement seul).
      service: planning.service ?? undefined,
      rating,
      title: data.title?.trim(),
      comment,
      status: 'EN_ATTENTE',
    });

    this.notifications
      .createForAdmins({
        type: 'NOUVEL_AVIS',
        title: 'Nouvel avis',
        body: `Un nouvel avis (${rating}★) sur un événement est en attente de modération.`,
        link: '/admin/avis',
        data: { reviewId: String(review._id) },
        dedupeKey: `review-new:${String(review._id)}`,
      })
      .catch(() => {});

    return review;
  }

  /**
   * Événements TERMINÉS du client encore notables (pas d'avis déjà déposé) →
   * pour afficher le bouton « Donner mon avis » sur « Mes événements ».
   */
  async reviewablePlannings(userId: string): Promise<string[]> {
    const done = await this.planningModel
      .find({ client: new Types.ObjectId(userId), status: 'TERMINE' })
      .select('_id')
      .exec();
    if (!done.length) return [];
    const reviewed = await this.reviewModel
      .find({ planning: { $ne: null }, client: new Types.ObjectId(userId) })
      .select('planning')
      .exec();
    const reviewedSet = new Set(
      reviewed.map((r) => String((r as { planning?: unknown }).planning)),
    );
    return done
      .map((p) => String(p._id))
      .filter((id) => !reviewedSet.has(id));
  }

  /** Recalcule la note moyenne d'un service depuis ses avis approuvés. */
  private async recalcRatingsForService(serviceId: string) {
    if (!Types.ObjectId.isValid(serviceId)) return;
    const reviews = await this.reviewModel
      .find({ service: new Types.ObjectId(serviceId), status: 'APPROUVE' })
      .select('rating')
      .exec();
    const count = reviews.length;
    const average = count
      ? Math.round((reviews.reduce((s, r) => s + (r.rating ?? 0), 0) / count) * 10) / 10
      : 0;
    await this.serviceModel
      .findByIdAndUpdate(serviceId, { $set: { ratings: { average, count } } })
      .catch(() => {});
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

  /**
   * Public : avis approuvés pour l'accueil / témoignages. L'admin CHOISIT les
   * avis mis en avant (`featured`) : ils passent en PREMIER. S'il n'y en a pas
   * assez (ou aucun sélectionné), on complète avec les avis approuvés les plus
   * récents — la section n'est ainsi jamais vide.
   */
  async findApprovedPublic(limit = 6) {
    const featured = await this.reviewModel
      .find({ status: 'APPROUVE', featured: true })
      .populate('client', 'firstName lastName avatar')
      .sort({ approvedAt: -1, createdAt: -1 })
      .limit(limit)
      .exec();

    if (featured.length >= limit) return featured;

    // Complète avec des avis récents non déjà retenus.
    const excludeIds = featured.map((r) => r._id);
    const fillers = await this.reviewModel
      .find({ status: 'APPROUVE', _id: { $nin: excludeIds } })
      .populate('client', 'firstName lastName avatar')
      .sort({ approvedAt: -1, createdAt: -1 })
      .limit(limit - featured.length)
      .exec();

    return [...featured, ...fillers];
  }

  /** Nombre maximum d'avis mis en avant sur l'accueil (3 cartes de témoignages). */
  static readonly MAX_FEATURED = 3;

  /**
   * Admin : (dé)sélectionne un avis pour la vitrine d'accueil. On n'autorise la
   * mise en avant que d'un avis APPROUVÉ (un avis en attente/refusé ne doit pas
   * apparaître publiquement) et on PLAFONNE à MAX_FEATURED (3) : au-delà, il faut
   * d'abord en retirer un.
   */
  async setFeatured(id: string, featured: boolean) {
    const review = await this.reviewModel.findById(id);
    if (!review) throw new NotFoundException('Avis introuvable.');
    if (featured) {
      if (review.status !== 'APPROUVE') {
        throw new BadRequestException(
          "Seul un avis approuvé peut être mis en avant sur l'accueil.",
        );
      }
      // Ne compte que si l'avis n'est pas DÉJÀ à la une (re-clic idempotent).
      if (!review.featured) {
        const current = await this.reviewModel.countDocuments({ featured: true });
        if (current >= ReviewsService.MAX_FEATURED) {
          throw new BadRequestException(
            `Vous ne pouvez mettre en avant que ${ReviewsService.MAX_FEATURED} avis. Retirez-en un d'abord.`,
          );
        }
        // Un seul avis à la une PAR CLIENT : évite d'avoir 3 témoignages du même
        // utilisateur sur l'accueil (peu crédible).
        const sameClientFeatured = await this.reviewModel.exists({
          featured: true,
          client: review.client,
        });
        if (sameClientFeatured) {
          throw new BadRequestException(
            'Ce client a déjà un avis à la une. Un seul avis mis en avant par client.',
          );
        }
      }
    }
    review.featured = featured;
    await review.save();
    return review;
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
    // $in avec des ObjectId explicites : comparer des strings au champ ObjectId
    // `order` ne matchait pas (aucun avis retourné malgré des ids identiques).
    const orderOids = orderIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    const reviews = await this.reviewModel
      .find({ order: { $in: orderOids }, status: 'APPROUVE' })
      .populate('client', 'firstName lastName avatar')
      .sort({ approvedAt: -1, createdAt: -1 })
      .exec();
    // Auto-réparation : on aligne la note stockée du produit sur les avis réels
    // (rattrape les avis approuvés avant la mise en place du recalcul).
    this.recalcRatingsForProduct(productId).catch(() => {});
    return reviews;
  }

  /** Avis APPROUVÉS (modérés admin) d'un service de décoration. */
  async findByService(serviceId: string) {
    if (!Types.ObjectId.isValid(serviceId)) return [];
    const reviews = await this.reviewModel
      .find({ service: new Types.ObjectId(serviceId), status: 'APPROUVE' })
      .populate('client', 'firstName lastName avatar')
      .sort({ approvedAt: -1, createdAt: -1 })
      .exec();
    // Auto-réparation de la note stockée du service (avis approuvés réels).
    this.recalcRatingsForService(serviceId).catch(() => {});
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
    // Avis d'événement : répercute la note sur le service concerné.
    if ((r as { service?: unknown }).service) {
      await this.recalcRatingsForService(String((r as { service?: unknown }).service));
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
    if ((r as { service?: unknown }).service) {
      await this.recalcRatingsForService(String((r as { service?: unknown }).service));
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
    const orderOids = orderIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    const reviews = await this.reviewModel
      .find({ order: { $in: orderOids }, status: 'APPROUVE' })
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
