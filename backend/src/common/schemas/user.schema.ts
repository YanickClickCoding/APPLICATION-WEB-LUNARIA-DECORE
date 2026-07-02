import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type UserDocument = User & Document;

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true }) firstName: string;
  @Prop({ required: true }) lastName: string;
  @Prop({ unique: true, sparse: true }) email: string;
  @Prop({ required: true, unique: true }) phone: string;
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

  // 2FA par application d'authentification (Google Authenticator, TOTP — RFC 6238).
  // twoFactorSecret n'est posé qu'après confirmation (scan + code validé) ; sinon activation incomplète.
  @Prop({ default: false }) twoFactorEnabled: boolean;
  @Prop() twoFactorSecret: string;
}

export const UserSchema = SchemaFactory.createForClass(User);
