import { IsEmail, IsString, Length, Matches, MinLength } from 'class-validator';

/** Étape 1 : prouver l'identité via l'email + un code Google Authenticator. */
export class ForgotPasswordVerifyDto {
  @IsEmail() email: string;
  @IsString() @Length(6, 6) code: string;
}

/** Étape 2 : définir le nouveau mot de passe avec le jeton obtenu à l'étape 1. */
export class ResetPasswordDto {
  @IsString() resetToken: string;
  // Même politique qu'à l'inscription (8+ caractères, ≥1 lettre & ≥1 chiffre).
  @IsString()
  @MinLength(8, { message: 'Le mot de passe doit contenir au moins 8 caractères' })
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'Le mot de passe doit contenir au moins une lettre et un chiffre',
  })
  newPassword: string;
}
