import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { PromoCode, PromoCodeDocument } from '../common/schemas/promo.schema';

@Injectable()
export class PromosService {
  constructor(
    @InjectModel(PromoCode.name) private promoModel: Model<PromoCodeDocument>,
  ) {}

  findAll() {
    return this.promoModel.find().sort({ createdAt: -1 }).exec();
  }

  create(data: Partial<PromoCode>) {
    return this.promoModel.create({ ...data, code: data.code?.toUpperCase() });
  }

  async update(id: string, data: Partial<PromoCode>) {
    const promo = await this.promoModel.findByIdAndUpdate(
      id,
      { $set: data },
      { new: true },
    );
    if (!promo) throw new NotFoundException();
    return promo;
  }

  async remove(id: string) {
    const promo = await this.promoModel.findByIdAndDelete(id);
    if (!promo) throw new NotFoundException();
    return { deleted: true };
  }

  /**
   * Enregistre l'utilisation d'un code au moment où la commande est créée :
   * incrémente le compteur et mémorise l'utilisateur (sinon les limites
   * maxUses / « une fois par client » ne sont jamais appliquées réellement).
   *
   * Les garde-fous sont replacés DANS le filtre de la requête pour que la
   * réservation soit atomique : `validate()` puis `markUsed()` laissaient une
   * fenêtre où deux commandes simultanées passaient toutes deux le contrôle du
   * quota avant que l'une n'incrémente le compteur (dernier usage consommé
   * deux fois, ou même client crédité deux fois). Ici, MongoDB n'applique la
   * mise à jour que si les conditions tiennent encore au moment de l'écriture.
   *
   * Appelée DANS la transaction de création de commande (`session`) : si la
   * commande échoue ensuite (stock épuisé…), la réservation est annulée
   * automatiquement par le rollback — plus besoin de « rendre » le code.
   */
  async markUsed(code: string, userId: string, session?: ClientSession) {
    const res = await this.promoModel.updateOne(
      {
        code: code.toUpperCase(),
        isActive: true,
        // Pas déjà utilisé par ce client.
        usedBy: { $ne: userId },
        // Quota non atteint : soit aucun quota défini, soit encore de la place.
        $or: [
          { maxUses: { $in: [null, 0] } },
          { $expr: { $lt: ['$usedCount', '$maxUses'] } },
        ],
      },
      { $inc: { usedCount: 1 }, $addToSet: { usedBy: userId } },
      { session },
    );
    // 0 document modifié = la course a été perdue (quota épuisé entre-temps ou
    // code déjà consommé par ce client).
    return res.modifiedCount > 0;
  }

  /**
   * Rend l'usage d'un code quand la commande qui l'avait consommé est annulée
   * (par le client, l'admin ou l'expiration automatique d'une commande non
   * payée) : le client peut le réutiliser et le quota retrouve une place.
   * Le filtre sur `usedBy` garantit qu'on ne décrémente qu'une seule fois.
   */
  async release(code: string, userId: string, session?: ClientSession) {
    const ids = [
      userId,
      ...(Types.ObjectId.isValid(userId) ? [new Types.ObjectId(userId)] : []),
    ];
    await this.promoModel.updateOne(
      { code: code.toUpperCase(), usedBy: { $in: ids }, usedCount: { $gt: 0 } },
      { $inc: { usedCount: -1 }, $pull: { usedBy: { $in: ids } } },
      { session },
    );
  }

  // Valider un code promo lors du checkout
  async validate(code: string, orderAmount: number, userId: string) {
    const promo = await this.promoModel.findOne({
      code: code.toUpperCase(),
      isActive: true,
    });
    if (!promo) throw new BadRequestException('Code promo invalide');

    const now = new Date();
    if (promo.validFrom && promo.validFrom > now)
      throw new BadRequestException("Ce code n'est pas encore actif");
    if (promo.validUntil && promo.validUntil < now)
      throw new BadRequestException('Ce code a expiré');
    if (promo.maxUses && promo.usedCount >= promo.maxUses)
      throw new BadRequestException(
        "Ce code a atteint sa limite d'utilisation",
      );
    if (promo.minOrderAmount && orderAmount < promo.minOrderAmount)
      throw new BadRequestException(
        `Montant minimum requis : ${promo.minOrderAmount} FCFA`,
      );
    if (promo.usedBy?.some((u) => String(u) === userId))
      throw new BadRequestException('Vous avez déjà utilisé ce code');

    const discount =
      promo.type === 'POURCENTAGE'
        ? Math.round(orderAmount * (promo.value / 100))
        : promo.value;

    return {
      valid: true,
      discount,
      code: promo.code,
      type: promo.type,
      value: promo.value,
    };
  }
}
