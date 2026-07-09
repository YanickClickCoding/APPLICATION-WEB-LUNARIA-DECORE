import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BlogPost, BlogPostDocument } from '../common/schemas/blog-post.schema';

interface FindAllFilter {
  page?: number;
  limit?: number;
  search?: string;
}

@Injectable()
export class BlogService {
  constructor(
    @InjectModel(BlogPost.name) private postModel: Model<BlogPostDocument>,
  ) {}

  private toSlug(title: string) {
    return (
      title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') +
      '-' +
      Date.now()
    );
  }

  // Liste publique : uniquement les articles publiés.
  async findPublished(filter: FindAllFilter = {}) {
    const { page = 1, limit = 9, search } = filter;
    const query: Record<string, unknown> = { isPublished: true };
    if (search) {
      // Recherche partielle « contient » (insensible casse) au lieu de $text
      // (mots entiers). Caractères regex échappés (anti-injection).
      const safe = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = { $regex: safe, $options: 'i' };
      query.$or = [{ title: rx }, { excerpt: rx }, { content: rx }, { tags: rx }];
    }

    const total = await this.postModel.countDocuments(query);
    const data = await this.postModel
      .find(query)
      .sort({ publishedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .exec();

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findBySlug(slug: string) {
    const post = await this.postModel.findOne({ slug, isPublished: true });
    if (!post) throw new NotFoundException('Article introuvable');
    return post;
  }

  // Liste admin : tous les articles, publiés ou non.
  findAllAdmin() {
    return this.postModel.find().sort({ createdAt: -1 }).exec();
  }

  async findByIdAdmin(id: string) {
    const post = await this.postModel.findById(id);
    if (!post) throw new NotFoundException('Article introuvable');
    return post;
  }

  create(data: Partial<BlogPost>) {
    const slug = this.toSlug(data.title ?? '');
    const publishedAt = data.isPublished ? new Date() : undefined;
    return this.postModel.create({ ...data, slug, publishedAt });
  }

  async update(id: string, data: Partial<BlogPost>) {
    const existing = await this.postModel.findById(id);
    if (!existing) throw new NotFoundException('Article introuvable');

    // Passage de brouillon à publié : fixe la date de publication une seule fois.
    const publishedAt =
      data.isPublished && !existing.isPublished ? new Date() : undefined;

    const post = await this.postModel.findByIdAndUpdate(
      id,
      { $set: { ...data, ...(publishedAt ? { publishedAt } : {}) } },
      { new: true },
    );
    if (!post) throw new NotFoundException('Article introuvable');
    return post;
  }

  async remove(id: string) {
    const post = await this.postModel.findByIdAndDelete(id);
    if (!post) throw new NotFoundException('Article introuvable');
    return { deleted: true };
  }
}
