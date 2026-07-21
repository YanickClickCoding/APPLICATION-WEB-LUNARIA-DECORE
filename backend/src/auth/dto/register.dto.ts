import {
  IsEmail,
  IsOptional,
  IsString,
  MinLength,
  Matches,
} from 'class-validator';

export class RegisterDto {
  @IsString() firstName: string;
  @IsString() lastName: string;

  @IsEmail() @IsOptional() email?: string;

  @IsString()
  @Matches(/^\+?[0-9]{8,15}$/, { message: 'Numéro de téléphone invalide' })
  phone: string;

  // 8 caractères minimum : plancher standard pour un site qui traite des
  // paiements. N'affecte que les nouveaux comptes (les hash existants restent
  // valides). On exige au moins une lettre et un chiffre (anti mots de passe
  // triviaux type "12345678") sans imposer de règle trop pénible pour l'UX.
  @IsString()
  @MinLength(8, { message: 'Le mot de passe doit contenir au moins 8 caractères' })
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'Le mot de passe doit contenir au moins une lettre et un chiffre',
  })
  password: string;
}
