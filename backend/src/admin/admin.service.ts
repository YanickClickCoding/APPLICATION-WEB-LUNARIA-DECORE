import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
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
      this.convModel
        .aggregate([
          { $project: { unread: { $objectToArray: '$unreadCount' } } },
          { $unwind: '$unread' },
          { $match: { 'unread.v': { $gt: 0 } } },
          { $count: 'total' },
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
    };
  }

  // Recherche transversale (admin) : produits, clients, commandes, services, articles de blog.
  // Regex insensible à la casse plutôt que $text — on veut du "contient" tolérant sur peu de résultats,
  // pas un index texte complet sur chaque collection.
  async search(query: string) {
    const q = query.trim();
    if (!q) {
      return { products: [], clients: [], orders: [], services: [], blogPosts: [] };
    }
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

    const [products, clients, orders, services, blogPosts] = await Promise.all([
      this.productModel
        .find({ name: rx, isArchived: false })
        .select('name slug images price')
        .limit(SEARCH_LIMIT)
        .exec(),
      this.userModel
        .find({ role: 'CLIENT', $or: [{ firstName: rx }, { lastName: rx }, { email: rx }, { phone: rx }] })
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
