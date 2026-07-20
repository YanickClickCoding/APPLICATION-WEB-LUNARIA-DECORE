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
}

export const OrderSchema = SchemaFactory.createForClass(Order);
OrderSchema.index({ client: 1, createdAt: -1 });
OrderSchema.index({ status: 1 });
