import { IsIn, Matches } from 'class-validator';
import { InitiatePaymentDto } from './initiate-payment.dto';
import { SASPAY_NETWORKS, type SaspayNetwork } from '../saspay.client';

/**
 * Paiement Mobile Money via SasPay : en plus de la commande / du devis, le
 * réseau choisi et le numéro qui recevra la demande de paiement. Le montant
 * reste dérivé côté serveur (commande ou devis), jamais pris du client.
 */
export class SaspayInitiateDto extends InitiatePaymentDto {
  @IsIn(SASPAY_NETWORKS, { message: 'Moyen de paiement non proposé.' })
  network: SaspayNetwork;

  // Numéro béninois : +229 01XXXXXXXX (10 chiffres depuis 2024).
  @Matches(/^\+22901\d{8}$/, {
    message: 'Numéro invalide. Exemple : +229 01 97 00 00 00.',
  })
  declare phone: string;
}
