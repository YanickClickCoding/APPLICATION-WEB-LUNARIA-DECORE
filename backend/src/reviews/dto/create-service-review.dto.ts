import {
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** Avis sur un ÉVÉNEMENT (planification) terminé. */
export class CreateServiceReviewDto {
  @IsMongoId() planningId: string;

  @IsInt() @Min(1) @Max(5) rating: number;

  @IsOptional() @IsString() @MaxLength(150) title?: string;

  @IsString() @MinLength(3) @MaxLength(2000) comment: string;
}
