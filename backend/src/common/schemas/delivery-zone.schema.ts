import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type DeliveryZoneDocument = DeliveryZone & Document;

/**
 * Zone de livraison sélectionnable par le client au checkout.
 *
 * Le tarif final n'est PAS stocké : il est recalculé à la volée à partir de
 * `baseFee` (tarif de base propre à la zone) + le coût du carburant
 * (`litersEstimate` × prix du litre défini globalement dans DeliverySettings),
 * puis borné par les min/max globaux. Ainsi une hausse du prix de l'essence
 * réajuste toutes les zones d'un coup, sans toucher chaque zone.
 */
@Schema({ timestamps: true })
export class DeliveryZone {
  /** Nom affiché de la zone, ex. « Fidjrossè », « Akpakpa — Avotrou ». */
  @Prop({ required: true, trim: true }) name: string;

  /**
   * Termes de recherche supplémentaires (quartiers regroupés, variantes
   * d'orthographe). Alimente l'autocomplétion en plus de `name`.
   */
  @Prop({ type: [String], default: [] }) aliases: string[];

  /** Tarif de base de la zone en FCFA (avant carburant), ex. 500, 700, 1000. */
  @Prop({ required: true, min: 0 }) baseFee: number;

  /**
   * Litres de carburant estimés pour l'aller-retour de cette zone.
   * Coût carburant = litersEstimate × prix du litre (DeliverySettings).
   */
  @Prop({ default: 0, min: 0 }) litersEstimate: number;

  /** Zone masquée = non proposée au client (mais conservée en base). */
  @Prop({ default: true }) isActive: boolean;

  @Prop({ default: 0 }) order: number;
}

export const DeliveryZoneSchema = SchemaFactory.createForClass(DeliveryZone);
DeliveryZoneSchema.index({ name: 'text', aliases: 'text' });
DeliveryZoneSchema.index({ isActive: 1, order: 1 });
