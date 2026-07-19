import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  StockMovement,
  StockMovementDocument,
  StockMovementType,
} from '../common/schemas/stock-movement.schema';
import { Product, ProductDocument } from '../common/schemas/product.schema';

interface MovementInput {
  product: string;
  type: StockMovementType;
  quantity: number;
  reason?: string;
  supplier?: string;
}

@Injectable()
export class StockService {
  constructor(
    @InjectModel(StockMovement.name)
    private movementModel: Model<StockMovementDocument>,
    @InjectModel(Product.name)
    private productModel: Model<ProductDocument>,
  ) {}

  /** Enregistre un mouvement de stock et met à jour le stock du produit. */
  async createMovement(input: MovementInput) {
    const qty = Number(input.quantity);
    if (!qty || qty <= 0) {
      throw new BadRequestException('La quantité doit être supérieure à 0');
    }

    const product = await this.productModel.findById(input.product);
    if (!product) throw new NotFoundException('Produit introuvable');

    // Les ballons ont un stock DÉTAILLÉ par couleur × taille (stockByColor) : un
    // mouvement global sur le total désynchroniserait le détail. On l'interdit —
    // leur stock se règle dans « Modifier le produit » (grille par couleur).
    if (product.productType === 'BALLOON') {
      throw new BadRequestException(
        'Le stock des ballons se règle par couleur et par taille dans « Modifier le produit ».',
      );
    }

    let newStock = product.stock ?? 0;
    if (input.type === 'IN') newStock += qty;
    else if (input.type === 'OUT') newStock -= qty;
    else if (input.type === 'ADJUST') newStock = qty; // valeur absolue d'inventaire
    else throw new BadRequestException('Type de mouvement invalide');

    if (newStock < 0) {
      throw new BadRequestException('Le stock ne peut pas être négatif');
    }

    product.stock = newStock;
    await product.save();

    return this.movementModel.create({
      product: input.product,
      type: input.type,
      quantity: qty,
      resultingStock: newStock,
      reason: input.reason,
      supplier: input.supplier || undefined,
    });
  }

  /** Historique des mouvements (optionnellement filtré par produit). */
  findMovements(productId?: string) {
    const filter = productId ? { product: productId } : {};
    return this.movementModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('product', 'name')
      .populate('supplier', 'name')
      .exec();
  }

  /** Produits dont le stock est au niveau ou sous le seuil d'alerte. */
  async findLowStock() {
    const products = await this.productModel
      .find({ isArchived: { $ne: true } })
      .select('name stock lowStockThreshold')
      .exec();
    return products.filter(
      (p) => (p.stock ?? 0) <= (p.lowStockThreshold ?? 5),
    );
  }

  /**
   * Alertes de stock pour la cloche/le modal admin, en deux groupes :
   * - `outOfStock` : produits épuisés (stock 0 ; pour un ballon, < 12 = plus une
   *   seule douzaine possible).
   * - `lowStock` : produits pas épuisés mais au niveau/sous le seuil d'alerte.
   * On ignore les produits archivés. Le champ `stock` est déjà le total (pour un
   * ballon = somme des stocks par couleur, maintenu à chaque commande).
   */
  async findStockAlerts() {
    const products = await this.productModel
      .find({ isArchived: { $ne: true } })
      .select('name slug stock lowStockThreshold productType images')
      .exec();

    const DOZEN = 12;
    const outOfStock: ProductDocument[] = [];
    const lowStock: ProductDocument[] = [];

    for (const p of products) {
      const stock = p.stock ?? 0;
      const threshold = p.lowStockThreshold ?? 5;
      // Rupture : 0 partout ; pour un ballon, moins d'une douzaine dispo.
      const empty = p.productType === 'BALLOON' ? stock < DOZEN : stock <= 0;
      if (empty) {
        outOfStock.push(p);
      } else if (stock <= threshold) {
        lowStock.push(p);
      }
    }
    return { outOfStock, lowStock };
  }
}
