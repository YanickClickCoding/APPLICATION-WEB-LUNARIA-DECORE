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

export class CreateReviewDto {
  @IsMongoId() orderId: string;

  @IsInt() @Min(1) @Max(5) rating: number;

  @IsOptional() @IsString() @MaxLength(150) title?: string;

  @IsString() @MinLength(3) @MaxLength(2000) comment: string;
}
