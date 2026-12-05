import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type UserDocument = User & Document;

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true }) firstName: string;
  @Prop({ required: true }) lastName: string;
  @Prop({ unique: true, sparse: true }) email: string;
  // Unicité du téléphone : assurée par l'index partiel `uniq_phone_account`
  // (comptes complets uniquement), pas ici — un client invité peut repasser
  // commande avec le même numéro sans prendre la place d'un vrai compte.
  @Prop({ required: true }) phone: string;
  @Prop() password: string;
  @Prop({ enum: ['CLIENT', 'ADMIN', 'LIVREUR'], default: 'CLIENT' })
  role: string;
  @Prop() avatar: string;
  @Prop({
    type: {
      quartier: String,
      ville: String,
      commune: String,
      indications: String,
    },
  })
  address: {
    quartier: string;
    ville: string;
    commune: string;
    indications?: string;
  };
  @Prop({ default: true }) isVerified: boolean;
  @Prop({ default: true }) isActive: boolean;
  @Prop([String]) favorites: string[];

  // Compte INVITÉ : créé automatiquement quand un client commande sans
  // s'inscrire (nom + téléphone, ni email ni mot de passe). Il devient un
  // compte complet quand le client définit son email et son mot de passe
  // (POST /auth/guest/complete). Un invité ne peut pas se connecter : sa
  // session est celle ouverte au moment de la commande.
  @Prop({ default: false, index: true }) isGuest: boolean;

  // 2FA par application d'authentification (Google Authenticator, TOTP — RFC 6238).
  // twoFactorSecret n'est posé qu'après confirmation (scan + code validé) ; sinon activation incomplète.
  @Prop({ default: false }) twoFactorEnabled: boolean;
  @Prop() twoFactorSecret: string;
}

export const UserSchema = SchemaFactory.createForClass(User);

// Un numéro = un seul compte COMPLET. Les comptes invités sont exclus de la
// contrainte (filtre partiel) : sinon un client qui recommande sans compte,
// ou qui s'inscrit après avoir commandé en invité, serait bloqué. Les comptes
// créés avant ce champ reçoivent isGuest=false au démarrage (UsersService).
UserSchema.index(
  { phone: 1 },
  {
    unique: true,
    name: 'uniq_phone_account',
    partialFilterExpression: { isGuest: false },
  },
);
