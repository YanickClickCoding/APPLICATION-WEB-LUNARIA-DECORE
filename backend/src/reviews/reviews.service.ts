import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Review } from '../common/schemas/review.schema';
import { NotificationsService } from '../notifications/notifications.service';

type ReviewDoc = Review & { _id: string };

@Injectable()
export class ReviewsService {
  constructor(
    @InjectModel(Review.name) private reviewModel: Model<ReviewDoc>,
    private notifications: NotificationsService,
  ) {}

  async create(userId: string, data: Partial<Review>) {
    const review = await this.reviewModel.create({
      ...data,
      client: userId,
      status: 'EN_ATTENTE',
    });

    // Notifie les admins : nouvel avis à modérer.
    const rating = (data as { rating?: number }).rating;
    this.notifications
      .createForAdmins({
        type: 'NOUVEL_AVIS',
        title: 'Nouvel avis',
        body: `Un nouvel avis${rating ? ` (${rating}★)` : ''} est en attente de modération.`,
        link: '/admin/reviews',
        data: { reviewId: String(review._id) },
        dedupeKey: `review-new:${String(review._id)}`,
      })
      .catch(() => {});

    return review;
  }

  findAll() {
    return this.reviewModel
      .find()
      .populate('client', 'firstName lastName')
      .populate('product', 'name')
      .populate('service', 'name')
      .sort({ createdAt: -1 })
      .exec();
  }

  findByProduct(productId: string) {
    return this.reviewModel
      .find({ product: productId, status: 'APPROUVE' })
      .populate('client', 'firstName lastName avatar')
      .sort({ createdAt: -1 })
      .exec();
  }

  async approve(id: string) {
    const r = await this.reviewModel.findByIdAndUpdate(
      id,
      { status: 'APPROUVE', approvedAt: new Date() },
      { new: true },
    );
    if (!r) throw new NotFoundException();
    return r;
  }

  async remove(id: string) {
    const r = await this.reviewModel.findByIdAndDelete(id);
    if (!r) throw new NotFoundException();
    return { deleted: true };
  }
}
