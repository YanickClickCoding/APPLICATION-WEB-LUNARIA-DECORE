import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../common/schemas/user.schema';
import { Order, OrderDocument } from '../common/schemas/order.schema';
import { Payment, PaymentDocument } from '../common/schemas/payment.schema';
import {
  DecorationPlanning,
  PlanningDocument,
} from '../common/schemas/planning.schema';
import {
  Conversation,
  ConversationDocument,
} from '../common/schemas/conversation.schema';
import { Delivery, DeliveryDocument } from '../common/schemas/delivery.schema';
import { Product, ProductDocument } from '../common/schemas/product.schema';
import {
  DecorationService,
  DecorationServiceDocument,
} from '../common/schemas/decoration-service.schema';
import { BlogPost, BlogPostDocument } from '../common/schemas/blog-post.schema';

const SEARCH_LIMIT = 5;

@Injectable()
export class AdminService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(Payment.name) private paymentModel: Model<PaymentDocument>,
    @InjectModel(DecorationPlanning.name)
    private planningModel: Model<PlanningDocument>,
    @InjectModel(Conversation.name)
    private convModel: Model<ConversationDocument>,
    @InjectModel(Delivery.name) private deliveryModel: Model<DeliveryDocument>,
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @InjectModel(DecorationService.name)
    private serviceModel: Model<DecorationServiceDocument>,
    @InjectModel(BlogPost.name) private blogPostModel: Model<BlogPostDocument>,
  ) {}

  async getStats() {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - 7);

    const [
      ordersTotal,
      ordersToday,
      ordersPending,
      revenueToday,
      revenueTotal,
      clientsTotal,
      clientsNew,
      planningPending,
      planningConfirmed,
      unreadMessages,
      deliveriesInProgress,
    ] = await Promise.all([
      this.orderModel.countDocuments(),
      this.orderModel.countDocuments({ createdAt: { $gte: todayStart } }),
      this.orderModel.countDocuments({ status: 'EN_ATTENTE' }),
      this.paymentModel
        .aggregate([
          { $match: { status: 'CONFIRME', paidAt: { $gte: todayStart } } },
          { $group: { _id: null, total: { $sum: '$amount' } } },
        ])
        .then((r) => r[0]?.total ?? 0),
      this.paymentModel
        .aggregate([
          { $match: { status: 'CONFIRME' } },
          { $group: { _id: null, total: { $sum: '$amount' } } },
        ])
        .then((r) => r[0]?.total ?? 0),
      this.userModel.countDocuments({ role: 'CLIENT' }),
      this.userModel.countDocuments({
        role: 'CLIENT',
        createdAt: { $gte: weekStart },
      }),
      this.planningModel.countDocuments({ status: 'EN_ATTENTE' }),
      this.planningModel.countDocuments({ status: 'CONFIRME' }),
      // Messages clients non lus par l'admin : même source que la pastille du
      // menu (GET /conversations/unread). L'ancien champ `unreadCount` n'est
      // plus alimenté par la messagerie → la tuile affichait toujours 0.
      this.convModel
        .aggregate<{ total: number }>([
          { $match: { isArchived: false } },
          { $group: { _id: null, total: { $sum: '$adminUnread' } } },
        ])
        .then((r) => r[0]?.total ?? 0),
      this.deliveryModel.countDocuments({
        status: { $in: ['ASSIGNE', 'RECUPERE', 'EN_ROUTE'] },
      }),
    ]);

    return {
      orders: {
        total: ordersTotal,
        today: ordersToday,
        pending: ordersPending,
      },
      revenue: { today: revenueToday, total: revenueTotal },
      clients: { total: clientsTotal, new: clientsNew },
      planning: { pending: planningPending, confirmed: planningConfirmed },
      messages: { unread: unreadMessages },
      deliveries: { inProgress: deliveriesInProgress },
      // Rentabilité du jour et cumulée, pour le tableau de bord.
      profit: await this.getProfitSummary(todayStart),
    };
  }

  /**
   * Identifiants des commandes RÉELLEMENT encaissées (au moins un paiement
   * CONFIRME). La rentabilité ne se calcule que sur l'argent rentré : une
   * commande créée mais jamais payée ne doit pas gonfler le bénéfice.
   * @param since ne garde que les paiements confirmés depuis cette date.
   */
  private async paidOrderIds(since?: Date): Promise<Types.ObjectId[]> {
    const rows = await this.paymentModel
      .aggregate<{ _id: Types.ObjectId }>([
        {
          $match: {
            status: 'CONFIRME',
            order: { $ne: null },
            ...(since ? { paidAt: { $gte: since } } : {}),
          },
        },
        { $group: { _id: '$order' } },
      ])
      .exec();
    // `order` est un champ Mixed : selon le chemin de paiement, il contient un
    // ObjectId OU sa chaîne. `find` convertit tout seul, mais pas `aggregate` :
    // les totaux de Facturation ignoraient les commandes stockées en chaîne
    // (cartes à 2 000 F pour un tableau à 58 200 F). On normalise en ObjectId.
    const seen = new Set<string>();
    const ids: Types.ObjectId[] = [];
    for (const r of rows) {
      const key = String(r._id);
      if (!Types.ObjectId.isValid(key) || seen.has(key)) continue;
      seen.add(key);
      ids.push(new Types.ObjectId(key));
    }
    return ids;
  }

  /** Totaux de rentabilité (CA, coût, bénéfice, marge) du jour et au total. */
  private async getProfitSummary(todayStart: Date) {
    const sum = async (since?: Date) => {
      const ids = await this.paidOrderIds(since);
      if (!ids.length)
        return {
          revenue: 0,
          cost: 0,
          profit: 0,
          margin: 0,
          orders: 0,
          incomplete: 0,
        };
      const r = await this.orderModel
        .aggregate<{
          revenue: number;
          cost: number;
          profit: number;
          orders: number;
          incomplete: number;
        }>([
          { $match: { _id: { $in: ids }, status: { $ne: 'ANNULE' } } },
          {
            $group: {
              _id: null,
              // CA hors livraison (les frais sont refacturés, pas une marge).
              revenue: {
                $sum: {
                  $subtract: ['$subtotal', { $ifNull: ['$discount', 0] }],
                },
              },
              cost: { $sum: { $ifNull: ['$totalCost', 0] } },
              profit: { $sum: { $ifNull: ['$profit', 0] } },
              orders: { $sum: 1 },
              incomplete: { $sum: { $cond: ['$profitIncomplete', 1, 0] } },
            },
          },
        ])
        .exec();
      const g = r[0] ?? {
        revenue: 0,
        cost: 0,
        profit: 0,
        orders: 0,
        incomplete: 0,
      };
      return {
        ...g,
        margin: g.revenue > 0 ? Math.round((g.profit / g.revenue) * 100) : 0,
      };
    };
    const [today, total] = await Promise.all([sum(todayStart), sum()]);
    return { today, total };
  }

  /**
   * Facturation : liste des ventes encaissées sur une période, avec marge.
   * `from`/`to` en ISO (optionnels) ; par défaut tout l'historique.
   */
  async getBilling(params: {
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(params.limit) || 25));
    const from = params.from ? new Date(params.from) : undefined;
    const to = params.to ? new Date(params.to) : undefined;
    // Borne de fin INCLUSIVE : une date seule (2026-08-01) vaut minuit, ce qui
    // exclurait toute la journée. On pousse à la fin du jour demandé.
    if (to) to.setHours(23, 59, 59, 999);

    const ids = await this.paidOrderIds(from);
    const match: Record<string, unknown> = {
      _id: { $in: ids },
      status: { $ne: 'ANNULE' },
      ...(to ? { createdAt: { $lte: to } } : {}),
    };

    const [rows, totalCount, totals] = await Promise.all([
      this.orderModel
        .find(match)
        .populate('client', 'firstName lastName')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      this.orderModel.countDocuments(match),
      this.orderModel
        .aggregate<{
          revenue: number;
          cost: number;
          profit: number;
          incomplete: number;
        }>([
          { $match: match },
          {
            $group: {
              _id: null,
              revenue: {
                $sum: {
                  $subtract: ['$subtotal', { $ifNull: ['$discount', 0] }],
                },
              },
              cost: { $sum: { $ifNull: ['$totalCost', 0] } },
              profit: { $sum: { $ifNull: ['$profit', 0] } },
              incomplete: { $sum: { $cond: ['$profitIncomplete', 1, 0] } },
            },
          },
        ])
        .exec(),
    ]);

    const g = totals[0] ?? { revenue: 0, cost: 0, profit: 0, incomplete: 0 };
    return {
      data: rows,
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit),
      summary: {
        ...g,
        orders: totalCount,
        margin: g.revenue > 0 ? Math.round((g.profit / g.revenue) * 100) : 0,
      },
    };
  }

  /**
   * Rentabilité par PRODUIT sur la période : quels articles rapportent le plus.
   * On repart des lignes de commande (costPrice figé à la vente), pas du
   * produit courant — sinon un changement de prix fausserait l'historique.
   */
  async getProductProfitability(params: {
    from?: string;
    to?: string;
    limit?: number;
  }) {
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 20));
    const from = params.from ? new Date(params.from) : undefined;
    const to = params.to ? new Date(params.to) : undefined;
    if (to) to.setHours(23, 59, 59, 999);

    const ids = await this.paidOrderIds(from);
    return this.orderModel
      .aggregate([
        {
          $match: {
            _id: { $in: ids },
            status: { $ne: 'ANNULE' },
            ...(to ? { createdAt: { $lte: to } } : {}),
          },
        },
        { $unwind: '$items' },
        // Les prestations n'ont pas de coût de marchandise : on ne garde que
        // les vraies lignes produit pour ce classement.
        { $match: { 'items.product': { $ne: null } } },
        {
          $group: {
            _id: '$items.product',
            name: { $first: '$items.name' },
            image: { $first: '$items.image' },
            quantity: { $sum: '$items.quantity' },
            revenue: {
              $sum: { $multiply: ['$items.price', '$items.quantity'] },
            },
            cost: {
              $sum: {
                $multiply: [
                  { $ifNull: ['$items.costPrice', 0] },
                  '$items.quantity',
                ],
              },
            },
            // Une ligne sans coût rend le bénéfice du produit surévalué.
            missingCost: {
              $sum: {
                $cond: [
                  { $gt: [{ $ifNull: ['$items.costPrice', 0] }, 0] },
                  0,
                  1,
                ],
              },
            },
          },
        },
        { $addFields: { profit: { $subtract: ['$revenue', '$cost'] } } },
        {
          $addFields: {
            margin: {
              $cond: [
                { $gt: ['$revenue', 0] },
                {
                  $round: [
                    { $multiply: [{ $divide: ['$profit', '$revenue'] }, 100] },
                    0,
                  ],
                },
                0,
              ],
            },
          },
        },
        { $sort: { profit: -1 } },
        { $limit: limit },
      ])
      .exec();
  }

  // Recherche transversale (admin) : produits, clients, commandes, services, articles de blog.
  // Regex insensible à la casse plutôt que $text — on veut du "contient" tolérant sur peu de résultats,
  // pas un index texte complet sur chaque collection.
  async search(query: string) {
    const q = query.trim();
    if (!q) {
      return {
        products: [],
        clients: [],
        orders: [],
        services: [],
        blogPosts: [],
      };
    }
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

    const [products, clients, orders, services, blogPosts] = await Promise.all([
      this.productModel
        .find({ name: rx, isArchived: false })
        .select('name slug images price')
        .limit(SEARCH_LIMIT)
        .exec(),
      this.userModel
        .find({
          role: 'CLIENT',
          $or: [
            { firstName: rx },
            { lastName: rx },
            { email: rx },
            { phone: rx },
          ],
        })
        .select('firstName lastName email phone')
        .limit(SEARCH_LIMIT)
        .exec(),
      this.orderModel
        .find({ orderNumber: rx })
        .select('orderNumber total status')
        .limit(SEARCH_LIMIT)
        .exec(),
      this.serviceModel
        .find({ name: rx })
        .select('name slug images basePrice')
        .limit(SEARCH_LIMIT)
        .exec(),
      this.blogPostModel
        .find({ title: rx })
        .select('title slug isPublished')
        .limit(SEARCH_LIMIT)
        .exec(),
    ]);

    return { products, clients, orders, services, blogPosts };
  }

  // Chiffre d'affaires confirmé, agrégé par jour, sur les N derniers jours
  // (bornes incluses). Les jours sans paiement sont complétés à 0 pour que
  // le graphe garde un pas régulier au lieu de "sauter" les jours vides.
  async getRevenueTrend(days = 30) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (days - 1));

    const rows = await this.paymentModel.aggregate([
      { $match: { status: 'CONFIRME', paidAt: { $gte: start } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$paidAt' } },
          total: { $sum: '$amount' },
        },
      },
    ]);
    const byDay = new Map(rows.map((r) => [r._id, r.total]));

    const result: { date: string; total: number }[] = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const key = d.toISOString().slice(0, 10);
      result.push({ date: key, total: byDay.get(key) ?? 0 });
    }
    return result;
  }
}
