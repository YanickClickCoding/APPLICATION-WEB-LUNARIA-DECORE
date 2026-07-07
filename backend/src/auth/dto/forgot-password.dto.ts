import { IsEmail, IsString, Length, MinLength } from 'class-validator';

/** Étape 1 : prouver l'identité via l'email + un code Google Authenticator. */
export class ForgotPasswordVerifyDto {
  @IsEmail() email: string;
  @IsString() @Length(6, 6) code: string;
}

/** Étape 2 : définir le nouveau mot de passe avec le jeton obtenu à l'étape 1. */
export class ResetPasswordDto {
  @IsString() resetToken: string;
  @IsString() @MinLength(6) newPassword: string;
}
