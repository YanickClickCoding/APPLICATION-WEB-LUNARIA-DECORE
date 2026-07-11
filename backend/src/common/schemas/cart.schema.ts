import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type CartDocument = Cart & Document;

@Schema({ timestamps: true })
export class Cart {
  @Prop({ type: Types.ObjectId, ref: 'User' }) user: Types.ObjectId;
  @Prop() sessionId: string;
  @Prop([
    {
      product: { type: Types.ObjectId, ref: 'Product' },
      service: { type: Types.ObjectId, ref: 'DecorationService' },
      quantity: { type: Number, default: 1 },
      price: Number,
      selectedOptions: [String],
      balloonSize: { type: String, default: undefined },
      balloonBreakdown: { type: Object, default: undefined },
    },
  ])
  items: object[];
  @Prop({ default: 0 }) total: number;
  @Prop({ type: Date, expires: 604800 }) expiresAt: Date; // TTL 7j pour paniers anonymes
  // Horodatage de la relance « panier abandonné » déjà envoyée : garantit qu'on
  // ne relance qu'une seule fois. Remis à null quand le panier est vidé/commandé.
  @Prop({ type: Date, default: null }) abandonedNotifiedAt: Date | null;
}

export const CartSchema = SchemaFactory.createForClass(Cart);
