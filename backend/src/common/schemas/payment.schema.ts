import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type PaymentDocument = Payment & Document;

@Schema({ timestamps: true })
export class Payment {
  @Prop({ required: true, unique: true }) paymentNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  client: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Order' }) order: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'DecorationPlanning' })
  planning: Types.ObjectId;
  @Prop({ required: true }) amount: number;
  @Prop({ default: 'XOF' }) currency: string;
  // SASPAY est le canal en ligne (agrégateur Mobile Money : MTN, Moov,
  // Celtiis). CASH = paiement à la livraison / sur place, encaissé et confirmé
  // par l'admin. KKIAPAY (ancien agrégateur), MTN_MOMO et MOOV_MONEY sont
  // conservés pour ne pas invalider les paiements historiques.
  @Prop({
    enum: ['SASPAY', 'KKIAPAY', 'CASH', 'MTN_MOMO', 'MOOV_MONEY'],
    required: true,
  })
  method: string;
  @Prop({ enum: ['COMMANDE', 'ACOMPTE', 'SOLDE'], required: true })
  type: string;
  @Prop({
    enum: ['EN_ATTENTE', 'EN_COURS', 'CONFIRME', 'ECHOUE', 'REMBOURSE'],
    default: 'EN_ATTENTE',
  })
  status: string;
  @Prop() phone: string;
  // Réseau Mobile Money SasPay choisi (mtn_bj, moov_bj, celtiis_bj).
  @Prop() network: string;
  // Identifiants SasPay de CHAQUE tentative (une demande renvoyée = un nouvel
  // id). Le webhook et la vérification retrouvent le paiement par ces ids,
  // jamais en devinant : une tentative ancienne validée tardivement est donc
  // bien rattachée au bon paiement.
  @Prop({ type: [String], default: undefined }) providerRefs: string[];
  @Prop() lastAttemptAt: Date;
  @Prop() transactionId: string;
  @Prop() externalRef: string;
  @Prop({ type: Object }) metadata: object;
  @Prop() paidAt: Date;
  @Prop() failReason: string;
  // Jeton unique encodé dans le QR code d'un paiement CASH : l'admin le scanne
  // en boutique pour confirmer l'encaissement (sans exposer l'id du paiement).
  @Prop({ index: true }) confirmToken: string;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);
PaymentSchema.index({ client: 1, createdAt: -1 });
PaymentSchema.index({ transactionId: 1 });
PaymentSchema.index({ providerRefs: 1 });
// Anti-rejeu : une même transaction KKiaPay ne peut confirmer qu'UN SEUL
// paiement. Sans cet index, un client ayant payé une fois X FCFA pouvait
// rejouer le même transactionId pour faire valider gratuitement d'autres
// commandes de même montant. Index partiel : ne concerne que les paiements
// CONFIRMÉS portant un transactionId (les espèces n'en ont pas). C'est le
// garde-fou ultime, y compris contre deux requêtes strictement simultanées.
PaymentSchema.index(
  { transactionId: 1, status: 1 },
  {
    unique: true,
    name: 'uniq_confirmed_transaction',
    partialFilterExpression: {
      status: 'CONFIRME',
      transactionId: { $type: 'string' },
    },
  },
);
