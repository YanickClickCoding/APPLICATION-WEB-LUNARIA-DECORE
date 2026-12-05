import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model } from 'mongoose';
import { User, UserDocument } from '../common/schemas/user.schema';
import { Product, ProductDocument } from '../common/schemas/product.schema';
import { Order, OrderDocument } from '../common/schemas/order.schema';
import {
  DecorationPlanning,
  PlanningDocument,
} from '../common/schemas/planning.schema';
import { refMatch } from '../common/ref-match';

@Injectable()
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(DecorationPlanning.name)
    private planningModel: Model<PlanningDocument>,
  ) {}

  /**
   * Migration idempotente des comptes pour la commande sans compte :
   *  1. les comptes antérieurs au champ `isGuest` sont des comptes complets ;
   *  2. l'ancien index unique `phone_1` (tous comptes) est remplacé par
   *     `uniq_phone_account` (comptes complets seulement, cf. user.schema).
   * Sans l'étape 2, le 2e achat invité avec le même numéro serait refusé.
   */
  async onModuleInit() {
    try {
      const r = await this.userModel.updateMany(
        { isGuest: { $exists: false } },
        { $set: { isGuest: false } },
      );
      if (r.modifiedCount)
        this.logger.log(
          `${r.modifiedCount} compte(s) marqué(s) isGuest=false.`,
        );
      const indexes = await this.userModel.collection.indexes();
      if (indexes.some((i) => i.name === 'phone_1')) {
        await this.userModel.collection.dropIndex('phone_1');
        this.logger.log('Ancien index unique phone_1 supprimé.');
      }
      // 1re version de uniq_phone_account (sans le filtre « phone présent ») :
      // on la recrée, sinon deux comptes Google sans numéro se bloqueraient.
      const acc = indexes.find((i) => i.name === 'uniq_phone_account');
      if (acc && !acc.partialFilterExpression?.phone) {
        await this.userModel.collection.dropIndex('uniq_phone_account');
        this.logger.log('Index uniq_phone_account recréé (filtre téléphone).');
      }
      await this.userModel.createIndexes();
    } catch (err) {
      // Ne bloque pas le démarrage : au pire, un invité récurrent verra un
      // message « numéro déjà utilisé » (comportement d'avant).
      this.logger.error(
        `Migration comptes invités : ${(err as Error).message}`,
      );
    }
  }

  /**
   * Comptes invités abandonnés : créés il y a plus de 30 jours et n'ayant
   * passé AUCUNE commande ni demande (formulaire rempli puis rien). Les invités
   * qui ont commandé sont conservés (historique des ventes, suivi).
   */
  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async purgeIdleGuests() {
    const hasActivity = async (userId: string) =>
      !!(await this.orderModel.exists({ client: refMatch(userId) })) ||
      !!(await this.planningModel.exists({ client: refMatch(userId) }));
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const guests = await this.userModel
      .find({ isGuest: true, createdAt: { $lt: cutoff } })
      .select('_id')
      .limit(500);
    let removed = 0;
    for (const g of guests) {
      if (await hasActivity(String(g._id))) continue;
      await this.userModel.deleteOne({ _id: g._id, isGuest: true });
      removed++;
    }
    if (removed)
      this.logger.log(`${removed} compte(s) invité(s) inactif(s) supprimé(s).`);
    return removed;
  }

  findAll(page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    return this.userModel
      .find({ role: 'CLIENT' })
      .select('-password -twoFactorSecret')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .exec();
  }

  async findById(id: string) {
    const user = await this.userModel
      .findById(id)
      .select('-password -twoFactorSecret');
    if (!user) throw new NotFoundException('Utilisateur introuvable');
    return user;
  }

  async update(
    id: string,
    data: Partial<Omit<User, 'address'>> & { address?: object },
  ) {
    // Email normalisé (même règle qu'à l'inscription/connexion) pour ne pas
    // recréer le bug des emails à casse différente qui cassait le login.
    if (data.email) data.email = data.email.trim().toLowerCase();
    try {
      const user = await this.userModel
        .findByIdAndUpdate(id, { $set: data }, { new: true })
        .select('-password -twoFactorSecret');
      if (!user) throw new NotFoundException('Utilisateur introuvable');
      return user;
    } catch (err) {
      // Index unique (email/téléphone déjà pris) → 409 lisible plutôt que 500.
      if ((err as { code?: number }).code === 11000)
        throw new ConflictException('Email ou téléphone déjà utilisé');
      throw err;
    }
  }

  /**
   * Profil modifié par son propriétaire (PATCH /users/me). Règles invité :
   * l'email ne s'ajoute que via la finalisation (email + mot de passe ensemble),
   * et un invité ne peut pas prendre le numéro d'un compte complet (l'index
   * unique partiel ne couvre que les comptes complets).
   */
  async updateProfile(
    user: UserDocument,
    data: Partial<Omit<User, 'address'>> & { address?: object },
  ) {
    if (user.isGuest) {
      delete data.email;
      if (data.phone && data.phone !== user.phone) {
        const taken = await this.userModel.exists({
          phone: data.phone,
          isGuest: { $ne: true },
        });
        if (taken)
          throw new ConflictException(
            'Ce numéro appartient déjà à un compte client.',
          );
      }
    }
    return this.update(String(user._id), data);
  }

  async toggleActive(id: string) {
    const user = await this.findById(id);
    user.isActive = !user.isActive;
    return user.save();
  }

  async addFavorite(userId: string, productId: string) {
    // On n'ajoute en favori qu'un produit qui existe réellement
    const exists = await this.productModel.exists({ _id: productId });
    if (!exists) throw new NotFoundException('Produit introuvable');
    return this.userModel
      .findByIdAndUpdate(
        userId,
        { $addToSet: { favorites: productId } },
        { new: true },
      )
      .select('favorites');
  }

  async removeFavorite(userId: string, productId: string) {
    return this.userModel
      .findByIdAndUpdate(
        userId,
        { $pull: { favorites: productId } },
        { new: true },
      )
      .select('favorites');
  }

  /**
   * Retourne les favoris du compte en éliminant les références orphelines
   * (produits supprimés, p.ex. après un re-seed). Purge la base si besoin
   * pour que le badge et la page restent cohérents.
   */
  async getCleanFavorites(userId: string): Promise<{ favorites: string[] }> {
    const user = await this.userModel.findById(userId).select('favorites');
    if (!user) throw new NotFoundException('Utilisateur introuvable');
    const favorites = (user.favorites ?? []).map(String);
    if (favorites.length === 0) return { favorites: [] };

    const existing = await this.productModel
      .find({ _id: { $in: favorites } })
      .distinct('_id');
    const validIds = existing.map((id) => String(id));

    // Purge en base uniquement si des orphelins ont été détectés
    if (validIds.length !== favorites.length) {
      await this.userModel.findByIdAndUpdate(userId, {
        $set: { favorites: validIds },
      });
    }
    return { favorites: validIds };
  }
}
