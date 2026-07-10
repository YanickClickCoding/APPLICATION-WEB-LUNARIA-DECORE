import { Type } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

class AddressDto {
  @IsOptional() @IsString() @MaxLength(120) quartier?: string;
  @IsOptional() @IsString() @MaxLength(120) ville?: string;
  @IsOptional() @IsString() @MaxLength(120) commune?: string;
  @IsOptional() @IsString() @MaxLength(500) indications?: string;
}

/**
 * Champs modifiables par l'utilisateur sur SON propre profil — et rien d'autre.
 * Surtout pas `role`, `isActive`, `password`, `twoFactorEnabled`, `favorites`… :
 * avant ce DTO, PATCH /users/me acceptait n'importe quel champ du schéma User,
 * ce qui permettait à un client de s'auto-promouvoir ADMIN.
 */
export class UpdateProfileDto {
  @IsOptional() @IsString() @MaxLength(80) firstName?: string;
  @IsOptional() @IsString() @MaxLength(80) lastName?: string;
  @IsOptional() @IsEmail() email?: string;

  @IsOptional()
  @Matches(/^\+?[0-9]{8,15}$/, { message: 'Numéro de téléphone invalide' })
  phone?: string;

  @IsOptional() @IsString() @MaxLength(500) avatar?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => AddressDto)
  address?: AddressDto;
}
