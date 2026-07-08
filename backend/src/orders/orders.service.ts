import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Order, OrderDocument } from '../common/schemas/order.schema';
import { MessagingGateway } from '../messaging/messaging.gateway';
import { NotificationsService } from '../notifications/notifications.service';

interface CreateOrderDto {
  userId: string;
  items: {
    product?: string;
    service?: string;
    name: string;
    price: number;
    quantity: number;
    image?: string;
  }[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryAddress: object;
  deliveryType: string;
  promoCode?: string;
  discount?: number;
  notes?: string;
}

@Injectable()
export class OrdersService {
  constructor(
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    private gateway: MessagingGateway,
    private notifications: NotificationsService,
  ) {}

  async create(dto: CreateOrderDto) {
    const orderNumber = `LUN-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
    const order = await this.orderModel.create({
      ...dto,
      client: dto.userId,
      orderNumber,
      statusHistory: [{ status: 'EN_ATTENTE', date: new Date() }],
    });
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
        body: `${clientName} · ${orderNumber} · ${dto.total.toLocaleString('fr-FR')} FCFA`,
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

  async findAll(page = 1, limit = 20, status?: string) {
    const query = status ? { status } : {};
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
