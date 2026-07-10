import {
  IsIn,
  IsMongoId,
  IsNumber,
  IsOptional,
  Matches,
  Min,
} from 'class-validator';

/**
 * Le montant envoyé par le front n'est qu'indicatif : le serveur dérive le
 * montant réel de la commande (order.total) ou du devis de planification.
 */
export class InitiatePaymentDto {
  @IsOptional() @IsMongoId() orderId?: string;
  @IsOptional() @IsMongoId() planningId?: string;

  @IsOptional()
  @Matches(/^\+?[0-9]{8,15}$/, { message: 'Numéro de téléphone invalide' })
  phone?: string;

  @IsOptional() @IsNumber() @Min(1) amount?: number;

  @IsIn(['COMMANDE', 'ACOMPTE', 'SOLDE'])
  type: 'COMMANDE' | 'ACOMPTE' | 'SOLDE';
}
