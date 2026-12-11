import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { PromoCode, PromoCodeDocument } from '../common/schemas/promo.schema';
import { parseBulkIds } from '../common/utils/bulk-ids';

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

  /**
   * Modification d'un code (formulaire admin). Seuls les champs éditables sont
   * acceptés : le compteur d'utilisation et la liste des clients (usedCount,
   * usedBy) ne se modifient jamais à la main. Un champ vidé (null / '') est
   * retiré (ex. plus de date d'expiration, usages illimités).
   */
  async update(id: string, data: Record<string, unknown>) {
    const EDITABLE = [
      'code',
      'description',
      'type',
      'value',
      'minOrderAmount',
      'maxUses',
      'validFrom',
      'validUntil',
      'isActive',
    ];
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, ''> = {};
    for (const k of EDITABLE) {
      if (!(k in (data ?? {}))) continue;
      const v = data[k];
      if (v === null || v === '') {
        if (k === 'code' || k === 'type' || k === 'value')
          throw new BadRequestException(`Le champ ${k} est obligatoire.`);
        $unset[k] = '';
      } else
        $set[k] =
          k === 'code' && typeof v === 'string' ? v.trim().toUpperCase() : v;
    }
    if (
      $set.type !== undefined &&
      !['POURCENTAGE', 'MONTANT_FIXE'].includes($set.type as string)
    )
      throw new BadRequestException('Type de réduction invalide.');
    if ($set.value !== undefined) {
      const n = Number($set.value);
      if (!Number.isFinite(n) || n <= 0)
        throw new BadRequestException('La valeur doit être positive.');
    }
    try {
      const promo = await this.promoModel.findByIdAndUpdate(
        id,
        {
          ...(Object.keys($set).length ? { $set } : {}),
          ...(Object.keys($unset).length ? { $unset } : {}),
        },
        { new: true, runValidators: true },
      );
      if (!promo) throw new NotFoundException();
      return promo;
    } catch (e) {
      if ((e as { code?: number }).code === 11000)
        throw new ConflictException('Ce code existe déjà.');
      throw e;
    }
  }

  /** Action groupée (sélection admin) : activer, désactiver ou supprimer. */
  async bulkAction(rawIds: unknown, rawAction: unknown) {
    const ids = parseBulkIds(rawIds);
    if (rawAction === 'delete') {
      const res = await this.promoModel.deleteMany({ _id: { $in: ids } });
      return { action: 'delete', matched: res.deletedCount };
    }
    const isActive =
      rawAction === 'activate'
        ? true
        : rawAction === 'deactivate'
          ? false
          : null;
    if (isActive === null) throw new BadRequestException('Action inconnue.');
    const res = await this.promoModel.updateMany(
      { _id: { $in: ids } },
      { $set: { isActive } },
    );
    return { action: rawAction, matched: res.matchedCount };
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
