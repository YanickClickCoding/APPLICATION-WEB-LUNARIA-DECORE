import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ProductDocument = Product & Document;

@Schema({ timestamps: true })
export class Product {
  @Prop({ required: true }) name: string;
  @Prop({ required: true, unique: true }) slug: string;
  @Prop({ required: true }) description: string;
  @Prop() shortDescription: string;
  @Prop({ required: true }) price: number;
  @Prop() comparePrice: number;
  // Prix d'achat unitaire (ce que la marchandise COÛTE au commerçant). Sert au
  // calcul du bénéfice : marge = price - costPrice. Jamais exposé au client —
  // les routes publiques l'excluent explicitement (cf. products.service.ts).
  // 0 ou non renseigné = coût inconnu : la vente est alors comptée sans marge
  // plutôt qu'avec un bénéfice égal au prix de vente, qui serait faux.
  @Prop({ default: 0 }) costPrice: number;
  @Prop([String]) images: string[];
  // Type de produit : 'STANDARD' (défaut) ou 'BALLOON'. Un produit BALLOON est
  // vendu PAR DOUZAINE. Le prix ET le stock dépendent de la TAILLE choisie ; le
  // client compose ensuite la répartition des 12 ballons parmi les couleurs.
  @Prop({ enum: ['STANDARD', 'BALLOON'], default: 'STANDARD' })
  productType: string;
  // Couleurs proposées pour un produit BALLOON (juste des noms — la couleur
  // n'affecte ni le prix ni le stock). Ex. ['Rose', 'Bleu', 'Or'].
  @Prop({ type: [String], default: [] }) balloonColors: string[];
  // Tailles d'un produit BALLOON : chacune a SON prix par douzaine et son stock
  // DÉTAILLÉ PAR COULEUR (en nombre de ballons). Le stock d'une taille pour une
  // couleur donnée diminue à la commande. `description` (optionnelle) affiche un
  // texte spécifique à la taille sur la fiche (ex. « Ø 80 cm »). Le champ `stock`
  // (total, en ballons) est conservé pour rétrocompat/affichage global mais la
  // source de vérité est `stockByColor` (Map couleur → ballons).
  // Ex. [{ name: 'Grand', price: 3500, stockByColor: { Or: 36, Bleu: 120 } }].
  @Prop({
    type: [
      {
        name: String,
        price: Number,
        stock: { type: Number, default: 0 },
        description: String,
        stockByColor: { type: Object, default: {} },
        // Achat PAR PAQUET (ex. 100 ballons pour 1 200 F), revente à la
        // douzaine : coût d'une douzaine = packPrice / packSize × 12. Données
        // internes, jamais exposées au client (cf. PUBLIC_EXCLUDE).
        packPrice: { type: Number, default: 0 },
        packSize: { type: Number, default: 0 },
        // Paquets achetés pour cette taille : prix payé, nombre de ballons et
        // répartition par couleur (1 couleur, ou plusieurs pour un paquet
        // assorti). packPrice / packSize = leurs totaux (coût moyen pondéré).
        packs: {
          type: [
            {
              _id: false,
              price: { type: Number, default: 0 },
              count: { type: Number, default: 0 },
              colors: { type: Object, default: {} },
            },
          ],
          default: [],
        },
      },
    ],
    default: [],
  })
  balloonSizes: {
    name: string;
    price: number;
    stock: number;
    description?: string;
    stockByColor?: Record<string, number>;
    packPrice?: number;
    packSize?: number;
    packs?: { price: number; count: number; colors: Record<string, number> }[];
  }[];
  // Catégorie principale (rétrocompat) + appartenance à plusieurs familles
  @Prop({ type: Types.ObjectId, ref: 'Category' }) category: Types.ObjectId;
  @Prop({ type: [{ type: Types.ObjectId, ref: 'Category' }], default: [] })
  categories: Types.ObjectId[];
  @Prop([String]) tags: string[];
  @Prop({ default: 0 }) stock: number;
  @Prop({ default: 5 }) lowStockThreshold: number;
  @Prop({ type: Types.ObjectId, ref: 'Supplier' }) supplier: Types.ObjectId;
  @Prop({ default: true }) isAvailable: boolean;
  @Prop({ default: false }) isFeatured: boolean;
  @Prop({ default: false }) isArchived: boolean;
  @Prop({
    type: {
      average: { type: Number, default: 0 },
      count: { type: Number, default: 0 },
    },
    default: () => ({ average: 0, count: 0 }),
  })
  ratings: { average: number; count: number };
}

export const ProductSchema = SchemaFactory.createForClass(Product);
ProductSchema.index({ name: 'text', description: 'text', tags: 'text' });
ProductSchema.index({ category: 1, isAvailable: 1 });
ProductSchema.index({ categories: 1, isAvailable: 1 });
