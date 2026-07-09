import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type DeliverySettingsDocument = DeliverySettings & Document;

/**
 * Réglages GLOBAUX de la tarification de livraison (document unique / singleton,
 * repéré par `key: 'default'`). L'admin y règle le prix du carburant et les
 * bornes du tarif ; toute modification réajuste immédiatement le calcul de
 * toutes les zones (voir DeliveryZone).
 */
@Schema({ timestamps: true })
export class DeliverySettings {
  /** Clé du singleton — toujours 'default'. */
  @Prop({ required: true, unique: true, default: 'default' }) key: string;

  /** Prix courant du litre d'essence en FCFA (réglable par l'admin). */
  @Prop({ required: true, min: 0, default: 650 }) fuelPricePerLiter: number;

  /** Plancher du tarif de livraison en FCFA (0 = pas de plancher). */
  @Prop({ required: true, min: 0, default: 0 }) minFee: number;

  /** Plafond du tarif de livraison en FCFA. */
  @Prop({ required: true, min: 0, default: 2000 }) maxFee: number;

  /** Pas d'arrondi du tarif calculé, en FCFA (ex. 50 → arrondi à la dizaine). */
  @Prop({ required: true, min: 1, default: 50 }) roundStep: number;
}

export const DeliverySettingsSchema =
  SchemaFactory.createForClass(DeliverySettings);
