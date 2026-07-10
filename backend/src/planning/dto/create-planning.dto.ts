import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

class EventLocationDto {
  @IsOptional() @IsString() @MaxLength(60) type?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsString() @MaxLength(120) ville?: string;
  @IsOptional() @IsString() @MaxLength(500) indications?: string;
}

/**
 * Champs qu'un client peut fournir en créant une demande de planification —
 * et rien d'autre. Avant ce DTO, le payload entier était copié dans le
 * document : un client pouvait s'injecter un `quote` (devis) arbitraire ou un
 * `status` avancé, puis payer un devis qu'il avait lui-même fixé.
 */
export class CreatePlanningDto {
  @IsString() @MaxLength(100) eventType: string;

  @IsDateString() eventDate: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => EventLocationDto)
  eventLocation?: EventLocationDto;

  @IsOptional() @IsInt() @Min(1) @Max(100000) guestCount?: number;
  @IsOptional() @IsNumber() @Min(0) budgetMin?: number;
  @IsOptional() @IsNumber() @Min(0) budgetMax?: number;

  @IsOptional() @IsArray() @IsString({ each: true }) inspirations?: string[];
  @IsOptional() @IsString() @MaxLength(3000) description?: string;

  @IsOptional() @IsMongoId() service?: string;
}
