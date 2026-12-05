import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * Commande sans compte : seul le numéro est obligatoire (paiement Mobile Money
 * et contact). Le nom est facultatif : pour une livraison, il est pris dans le
 * formulaire d'adresse ; pour un retrait, le numéro de commande suffit.
 */
export class GuestCheckoutDto {
  @IsOptional() @IsString() @MaxLength(80) firstName?: string;
  @IsOptional() @IsString() @MaxLength(80) lastName?: string;

  @IsString()
  @Matches(/^\+?[0-9]{8,15}$/, { message: 'Numéro de téléphone invalide' })
  phone: string;
}

/** Transformation d'un compte invité en compte complet (mêmes règles que l'inscription). */
export class CompleteGuestDto {
  @IsEmail({}, { message: 'Adresse email invalide' }) email: string;

  @IsString()
  @MinLength(8, {
    message: 'Le mot de passe doit contenir au moins 8 caractères',
  })
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'Le mot de passe doit contenir au moins une lettre et un chiffre',
  })
  password: string;
}

/** « Continuer avec Google » : jeton d'identité (ID token) renvoyé par Google. */
export class GoogleAuthDto {
  @IsString() @MinLength(20) @MaxLength(4096) credential: string;

  // Code Google Authenticator, si le compte a la double authentification.
  @IsOptional() @IsString() @MaxLength(10) twoFactorCode?: string;
}
