import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type NotificationDocument = Notification & Document;

@Schema({ timestamps: { createdAt: true, updatedAt: true } })
export class Notification {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  user: Types.ObjectId;
  @Prop({
    enum: [
      // ── Événements destinés au CLIENT ──
      'COMMANDE_CONFIRMEE',
      'COMMANDE_LIVREE',
      'PAIEMENT_CONFIRME',
      'PAIEMENT_ECHOUE',
      'DEVIS_RECU',
      'PLANNING_CONFIRME',
      'NOUVEAU_MESSAGE',
      'LIVRAISON_EN_ROUTE',
      // Commande en ligne non payée sous 2 h, annulée automatiquement.
      'COMMANDE_EXPIREE',
      // ── Événements destinés à l'ADMIN ──
      'NOUVELLE_COMMANDE',
      'NOUVEAU_PAIEMENT',
      'NOUVELLE_PLANIFICATION',
      'NOUVEL_AVIS',
      'NOUVEAU_CLIENT',
      'PANIER_ABANDONNE',
      // Bénéfice/perte réalisé sur une vente encaissée (renvoie vers la
      // facture de la commande dans Ventes → Facturation).
      'BENEFICE_VENTE',
      // Espèces à encaisser, demande d'événement modifiée par le client :
      // déjà émis par le code mais absents de cette liste → la validation
      // Mongoose les rejetait et la notification était perdue en silence.
      'PAIEMENT_CASH_A_ENCAISSER',
      'PLANIFICATION_MAJ',
      // Paiement reçu sur une commande annulée faute de paiement, sans stock
      // suffisant pour la réactiver : à servir autrement ou à rembourser.
      'PAIEMENT_COMMANDE_ANNULEE',
    ],
  })
  type: string;
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) body: string;
  @Prop({ type: Object }) data: object;
  // Lien interne vers la ressource concernée (ex: /admin/orders) pour le clic
  // depuis le centre de notifications.
  @Prop() link: string;
  @Prop({ default: false }) isRead: boolean;
  @Prop() readAt: Date;
  // Clé de regroupement : plusieurs événements sur la même ressource (ex.
  // plusieurs messages d'une même conversation, plusieurs mises à jour d'une
  // commande) partagent la même dedupeKey. Tant que la notif n'est pas lue, on
  // met à jour celle qui existe au lieu d'en créer une nouvelle → pas de doublons
  // qui s'entassent dans la cloche.
  @Prop() dedupeKey: string;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });
NotificationSchema.index({ user: 1, dedupeKey: 1, isRead: 1 });
