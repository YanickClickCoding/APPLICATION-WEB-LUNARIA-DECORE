import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type BalloonColorDocument = BalloonColor & Document;

/**
 * Catalogue de couleurs de ballons réutilisables : enregistrées une fois par
 * l'admin, elles sont proposées ensuite à la création de n'importe quel produit
 * ballon (nom + code hexadécimal pour la pastille visuelle).
 */
@Schema({ timestamps: true })
export class BalloonColor {
  @Prop({ required: true, unique: true }) name: string;
  // Code couleur hexadécimal (#RRGGBB) pour la pastille de la palette.
  @Prop({ required: true }) hex: string;
}

export const BalloonColorSchema = SchemaFactory.createForClass(BalloonColor);
