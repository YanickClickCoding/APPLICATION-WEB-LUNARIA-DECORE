import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsMongoId,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class OrderItemDto {
  @IsOptional() @IsMongoId() product?: string;
  @IsOptional() @IsMongoId() service?: string;

  @IsInt() @Min(1) @Max(999) quantity: number;

  // Champs d'affichage envoyés par le front : acceptés pour compatibilité,
  // mais IGNORÉS côté serveur (nom/prix/image re-résolus depuis la base —
  // sinon un client peut commander à n'importe quel prix).
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsNumber() price?: number;
  @IsOptional() @IsString() @MaxLength(500) image?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) selectedOptions?: string[];

  // Produit type ballon : taille choisie (nom) + répartition { couleur: nombre }.
  // Validées serveur-side (taille existante, couleurs autorisées, somme = 12×qté,
  // stock de la taille suffisant). Le prix vient de la taille.
  @IsOptional() @IsString() @MaxLength(60) balloonSize?: string;
  @IsOptional() @IsObject() balloonBreakdown?: Record<string, number>;
}

export class CreateOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @IsIn(['DOMICILE', 'RETRAIT_BOUTIQUE', 'INSTALLATION_SITE'])
  deliveryType: string;

  @IsOptional() @IsMongoId() deliveryZoneId?: string;

  @IsObject() deliveryAddress: object;

  @IsOptional() @IsString() @MaxLength(50) promoCode?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;

  // Montants indicatifs calculés par le front : acceptés mais recalculés
  // serveur-side (source de vérité anti-fraude).
  @IsOptional() @IsNumber() subtotal?: number;
  @IsOptional() @IsNumber() deliveryFee?: number;
  @IsOptional() @IsNumber() total?: number;
  @IsOptional() @IsNumber() discount?: number;
}
