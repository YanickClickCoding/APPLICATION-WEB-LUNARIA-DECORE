import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type OrderDocument = Order & Document;

@Schema({ timestamps: true })
export class Order {
  @Prop({ required: true, unique: true }) orderNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  client: Types.ObjectId;
  @Prop([
    {
      product: { type: Types.ObjectId, ref: 'Product' },
      service: { type: Types.ObjectId, ref: 'DecorationService' },
      name: String,
      price: Number,
      // Coût d'achat unitaire FIGÉ au moment de la commande. Indispensable :
      // sans copie, un changement ultérieur du prix d'achat du produit
      // réécrirait le bénéfice de toutes les ventes passées. L'historique doit
      // rester le reflet des conditions réelles du jour de la vente.
      costPrice: { type: Number, default: 0 },
      quantity: Number,
      image: String,
      selectedOptions: [String],
      // Produit type ballon : taille choisie (nom) + répartition des ballons par
      // couleur, ex. { "Rouge": 6, "Bleu": 4, "Or": 2 }. Aide l'admin à préparer.
      balloonSize: { type: String, default: undefined },
      balloonBreakdown: { type: Object, default: undefined },
    },
  ])
  items: object[];
  @Prop({ required: true }) subtotal: number;
  @Prop({ default: 0 }) deliveryFee: number;
  @Prop({ default: 0 }) discount: number;
  @Prop({ required: true }) total: number;
  // ── Rentabilité (calculée serveur à la création, jamais envoyée par le front) ──
  // Coût total de la marchandise vendue (somme des costPrice × quantité).
  @Prop({ default: 0 }) totalCost: number;
  // Bénéfice = subtotal - discount - totalCost. Les frais de livraison sont
  // EXCLUS des deux côtés : ils sont refacturés au client, pas une marge.
  @Prop({ default: 0 }) profit: number;
  // Vrai si au moins un article vendu n'avait pas de coût d'achat renseigné :
  // le bénéfice affiché est alors surévalué et doit être signalé comme partiel
  // plutôt que présenté comme un chiffre fiable.
  @Prop({ default: false }) profitIncomplete: boolean;
  @Prop() promoCode: string;
  @Prop({
    enum: [
      'EN_ATTENTE',
      'CONFIRME',
      'EN_PREPARATION',
      'PRET',
      'EN_LIVRAISON',
      'LIVRE',
      'ANNULE',
    ],
    default: 'EN_ATTENTE',
  })
  status: string;
  @Prop({ type: Object }) deliveryAddress: object;
  @Prop({ enum: ['DOMICILE', 'RETRAIT_BOUTIQUE', 'INSTALLATION_SITE'] })
  deliveryType: string;
  @Prop({ type: Types.ObjectId, ref: 'DeliveryZone' })
  deliveryZone: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Payment' }) payment: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Delivery' }) delivery: Types.ObjectId;
  @Prop() notes: string;
  @Prop([{ status: String, date: Date, note: String }]) statusHistory: object[];
  // Vrai une fois que le stock a été remis suite à une annulation : évite une
  // double restauration si la commande est ré-annulée / re-sauvegardée.
  @Prop({ default: false }) stockRestored: boolean;
  // Vrai si la commande a décrémenté le stock de ses produits STANDARD (depuis
  // le 07/12/2026 ; avant, seuls les ballons l'étaient). Une commande plus
  // ancienne annulée ne doit pas « rendre » un stock qu'elle n'a jamais pris.
  @Prop({ default: false }) standardStockReserved: boolean;
  // Annulée automatiquement faute de paiement en ligne dans le délai (cf.
  // OrdersService.expireUnpaidOrders). Si le paiement arrive malgré tout
  // ensuite, la commande est réactivée (stock disponible) ou signalée à l'admin.
  @Prop({ default: false }) expiredUnpaid: boolean;
}

export const OrderSchema = SchemaFactory.createForClass(Order);
OrderSchema.index({ client: 1, createdAt: -1 });
OrderSchema.index({ status: 1 });
OrderSchema.index({ status: 1, createdAt: 1 });
