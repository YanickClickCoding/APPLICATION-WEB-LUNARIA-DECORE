import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, isValidObjectId } from 'mongoose';
import { Product, ProductDocument } from '../common/schemas/product.schema';
import { Category, CategoryDocument } from '../common/schemas/category.schema';

type SortKey = 'popular' | 'price-asc' | 'price-desc' | 'recent';

interface ProductFilter {
  category?: string;
  search?: string;
  minPrice?: number;
  maxPrice?: number;
  page?: number;
  limit?: number;
  sort?: SortKey;
}

// Champs JAMAIS exposés sur les routes PUBLIQUES (catalogue, fiche produit).
// `costPrice` est une donnée commerciale interne : le diffuser révélerait la
// marge à n'importe quel visiteur — et à la concurrence. Les routes admin, qui
// n'appliquent pas ce filtre, continuent de le voir.
export const PUBLIC_EXCLUDE =
  '-costPrice -balloonSizes.packPrice -balloonSizes.packSize -balloonSizes.packs';

const SORT_MAP: Record<SortKey, Record<string, 1 | -1>> = {
  popular: { isFeatured: -1, 'ratings.average': -1, createdAt: -1 },
  'price-asc': { price: 1 },
  'price-desc': { price: -1 },
  recent: { createdAt: -1 },
};

@Injectable()
export class ProductsService {
  constructor(
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @InjectModel(Category.name)
    private categoryModel: Model<CategoryDocument>,
  ) {}

  // Résout un slug de catégorie en ObjectId ; renvoie null si déjà un id ou introuvable
  private async resolveCategorySlug(
    value: string,
  ): Promise<Types.ObjectId | null> {
    if (isValidObjectId(value)) return null;
    const cat = await this.categoryModel.findOne({ slug: value }).select('_id');
    return cat ? cat._id : null;
  }

  /**
   * @param isAdmin true depuis les routes admin : conserve `costPrice` dans la
   * réponse et lève le filtre « disponible » (l'admin doit voir et pouvoir
   * rééditer ses produits en rupture). Les archivés restent exclus.
   */
  async findAll(filter: ProductFilter = {}, isAdmin = false) {
    const { category, search, minPrice, maxPrice, sort = 'popular' } = filter;
    // Les query params arrivent en string ("0", "1"...) : on normalise en entiers
    // sûrs. Sans ça, page=0 donnait skip((0-1)*12)=skip(-12) → MongoDB renvoyait 500.
    // Le front pagine à partir de 0 ; on ramène tout à une base 1 côté skip.
    const page = Math.max(1, Number(filter.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filter.limit) || 12));
    // La boutique ne montre que les produits en vente ; l'admin voit aussi les
    // indisponibles (rupture) pour les gérer. Les produits ARCHIVÉS (= supprimés
    // via la poubelle) sont exclus partout : avant, l'admin les voyait encore,
    // si bien que la suppression semblait ne rien faire. Ils restent en base
    // pour l'historique des commandes.
    const query: Record<string, unknown> = isAdmin
      ? { isArchived: { $ne: true } }
      : { isArchived: false, isAvailable: true };

    if (category) {
      // Un produit appartient à plusieurs familles : il matche si la catégorie
      // demandée est sa catégorie principale OU dans son tableau `categories`.
      // Accepte un ObjectId OU un slug (résolu en id ici).
      const resolved = await this.resolveCategorySlug(category);
      if (resolved) {
        // slug → id
        query.$or = [{ category: resolved }, { categories: resolved }];
      } else if (isValidObjectId(category)) {
        const values = [new Types.ObjectId(category), category];
        query.$or = [
          { category: { $in: values } },
          { categories: { $in: values } },
        ];
      } else {
        // slug inconnu → aucun résultat (évite l'erreur de cast)
        query._id = null;
      }
    }
    if (search) {
      // Recherche « contient » (partielle, insensible à la casse) plutôt que
      // $text (qui exige des MOTS entiers indexés → « rub » ne trouvait pas
      // « ruban »). On échappe les caractères spéciaux regex (anti-injection).
      const safe = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = { $regex: safe, $options: 'i' };
      const textOr = [
        { name: rx },
        { description: rx },
        { shortDescription: rx },
        { tags: rx },
      ];
      // Combine avec un éventuel $or de catégorie sans l'écraser.
      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: textOr }];
        delete query.$or;
      } else {
        query.$or = textOr;
      }
    }
    if (minPrice || maxPrice) {
      query.price = {
        ...(minPrice ? { $gte: minPrice } : {}),
        ...(maxPrice ? { $lte: maxPrice } : {}),
      };
    }

    const total = await this.productModel.countDocuments(query);
    const data = await this.productModel
      .find(query)
      .select(isAdmin ? '' : PUBLIC_EXCLUDE)
      .populate('category', 'name slug')
      .populate('categories', 'name slug')
      .sort(SORT_MAP[sort] ?? SORT_MAP.popular)
      .skip((page - 1) * limit)
      .limit(limit)
      .exec();

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  findFeatured() {
    // Les plus récemment ajoutés/mis en avant d'abord → un produit fraîchement
    // coché « Mis en avant » apparaît tout de suite en page d'accueil.
    return this.productModel
      .find({ isFeatured: true, isArchived: false, isAvailable: true })
      .select(PUBLIC_EXCLUDE)
      .populate('category', 'name slug')
      .populate('categories', 'name slug')
      .sort({ updatedAt: -1, createdAt: -1 })
      .limit(8)
      .exec();
  }

  async findBySlug(slug: string) {
    const product = await this.productModel
      .findOne({ slug })
      .select(PUBLIC_EXCLUDE)
      .populate('category');
    if (!product) throw new NotFoundException('Produit introuvable');
    return product;
  }

  /** @param isAdmin true = conserve `costPrice` (route admin uniquement). */
  async findById(id: string, isAdmin = false) {
    const product = await this.productModel
      .findById(id)
      .select(isAdmin ? '' : PUBLIC_EXCLUDE)
      .populate('category');
    if (!product) throw new NotFoundException('Produit introuvable');
    return product;
  }

  // Normalise category + categories[] en ObjectId (le front les envoie en string)
  private normalizeCategory<T extends Record<string, unknown>>(data: T): T {
    const out: Record<string, unknown> = { ...data };
    if (out.category && isValidObjectId(out.category)) {
      out.category = new Types.ObjectId(out.category as string);
    }
    if (Array.isArray(out.categories)) {
      const ids = (out.categories as unknown[])
        .filter((c) => isValidObjectId(c as string))
        .map((c) => new Types.ObjectId(c as string));
      out.categories = ids;
      // garantit que la catégorie principale fait partie des familles
      if (
        out.category &&
        !ids.some((x) => x.equals(out.category as Types.ObjectId))
      ) {
        out.categories = [out.category as Types.ObjectId, ...ids];
      }
    }
    return out as T;
  }

  /**
   * Pour un produit BALLOON, le stock global et le stock de chaque taille sont
   * DÉRIVÉS des stocks par couleur (stockByColor). On les recalcule ici pour que
   * la valeur soit toujours cohérente, quelle que soit la valeur envoyée par le
   * client (sinon le total pouvait rester à 0 → « Rupture » à tort).
   */
  private normalizeBalloonStock(data: Partial<Product>): Partial<Product> {
    if (data.productType !== 'BALLOON' || !Array.isArray(data.balloonSizes)) {
      return data;
    }
    let globalTotal = 0;
    const sizes = data.balloonSizes.map((s) => {
      const sbc = s.stockByColor ?? {};
      const sizeTotal = Object.values(sbc).reduce(
        (a, b) => a + (Math.max(0, Math.trunc(Number(b))) || 0),
        0,
      );
      globalTotal += sizeTotal;
      const nonNeg = (v: unknown) => Math.max(0, Math.trunc(Number(v)) || 0);
      // Paquets achetés : répartition par couleur nettoyée, nombre de ballons
      // = somme de la répartition (jamais un total incohérent).
      const packs = (Array.isArray(s.packs) ? s.packs : [])
        .slice(0, 500)
        .map((p) => {
          const colors: Record<string, number> = {};
          for (const [c, n] of Object.entries(p?.colors ?? {})) {
            const v = nonNeg(n);
            if (v > 0 && typeof c === 'string' && c.length <= 60) colors[c] = v;
          }
          const count = Object.values(colors).reduce((a, b) => a + b, 0);
          return { price: nonNeg(p?.price), count, colors };
        })
        .filter((p) => p.count > 0);
      // Avec des paquets, le coût d'achat est leur total (moyenne pondérée) ;
      // sinon on garde l'ancienne saisie unique prix / nombre.
      const packPrice = packs.length
        ? packs.reduce((a, p) => a + p.price, 0)
        : nonNeg(s.packPrice);
      const packSize = packs.length
        ? packs.reduce((a, p) => a + p.count, 0)
        : nonNeg(s.packSize);
      return { ...s, stock: sizeTotal, packs, packPrice, packSize };
    });
    return { ...data, balloonSizes: sizes, stock: globalTotal };
  }

  async create(data: Partial<Product>) {
    const slug = this.toSlug(data.name ?? '');
    return this.productModel.create(
      this.normalizeBalloonStock(this.normalizeCategory({ ...data, slug })),
    );
  }

  async update(id: string, data: Partial<Product>) {
    const product = await this.productModel
      .findByIdAndUpdate(
        id,
        {
          $set: this.normalizeBalloonStock(this.normalizeCategory({ ...data })),
        },
        { new: true },
      )
      .populate('category');
    if (!product) throw new NotFoundException('Produit introuvable');
    return product;
  }

  /** Répare les totaux de stock de TOUS les produits ballon (one-shot admin). */
  async recomputeBalloonStock() {
    const balloons = await this.productModel.find({ productType: 'BALLOON' });
    let fixed = 0;
    for (const p of balloons) {
      const normalized = this.normalizeBalloonStock({
        productType: 'BALLOON',
        balloonSizes: p.balloonSizes,
      });
      p.balloonSizes = normalized.balloonSizes as typeof p.balloonSizes;
      p.stock = normalized.stock ?? 0;
      await p.save();
      fixed++;
    }
    return { fixed };
  }

  /**
   * Action groupée sur plusieurs produits (sélection admin) : mise en vente /
   * retrait, mise en avant / retrait, suppression (= archivage, comme la
   * poubelle). Entrées non fiables : ids filtrés (ObjectId valides, max 200),
   * action dans une liste fermée.
   */
  async bulkAction(rawIds: unknown, rawAction: unknown) {
    const UPDATES: Record<string, Record<string, boolean>> = {
      available: { isAvailable: true },
      unavailable: { isAvailable: false },
      feature: { isFeatured: true },
      unfeature: { isFeatured: false },
      archive: { isArchived: true },
    };
    const action = typeof rawAction === 'string' ? rawAction : '';
    const update = UPDATES[action];
    if (!update) throw new BadRequestException('Action inconnue.');
    const ids = Array.isArray(rawIds)
      ? [
          ...new Set(
            rawIds.filter(
              (x): x is string => typeof x === 'string' && isValidObjectId(x),
            ),
          ),
        ]
      : [];
    if (!ids.length)
      throw new BadRequestException('Aucun produit sélectionné.');
    if (ids.length > 200)
      throw new BadRequestException('200 produits au maximum à la fois.');
    const res = await this.productModel.updateMany(
      {
        _id: { $in: ids.map((id) => new Types.ObjectId(id)) },
        isArchived: { $ne: true },
      },
      { $set: update },
    );
    return { action, matched: res.matchedCount, modified: res.modifiedCount };
  }

  async archive(id: string) {
    const product = await this.productModel.findByIdAndUpdate(
      id,
      { isArchived: true },
      { new: true },
    );
    if (!product) throw new NotFoundException('Produit introuvable');
    return product;
  }

  async updateRating(productId: string, newRating: number) {
    const product = await this.productModel.findById(productId);
    if (!product) return;
    const { average, count } = product.ratings;
    product.ratings.average = (average * count + newRating) / (count + 1);
    product.ratings.count = count + 1;
    return product.save();
  }

  private toSlug(name: string) {
    return (
      name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') +
      '-' +
      Date.now()
    );
  }
}
