import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  DeliveryZone,
  DeliveryZoneDocument,
} from '../common/schemas/delivery-zone.schema';
import {
  DeliverySettings,
  DeliverySettingsDocument,
} from '../common/schemas/delivery-settings.schema';
import { buildDefaultZones } from './default-zones';

/** Résultat de tarification renvoyé au client et réutilisé pour l'affichage. */
export interface QuotedZone {
  _id: string;
  name: string;
  fee: number;
  baseFee: number;
  fuelCost: number;
}

@Injectable()
export class DeliveryZonesService {
  constructor(
    @InjectModel(DeliveryZone.name)
    private zoneModel: Model<DeliveryZoneDocument>,
    @InjectModel(DeliverySettings.name)
    private settingsModel: Model<DeliverySettingsDocument>,
  ) {}

  // ─── Réglages globaux (singleton) ─────────────────────────────

  /** Récupère (ou crée à la volée) l'unique document de réglages. */
  async getSettings(): Promise<DeliverySettingsDocument> {
    let settings = await this.settingsModel.findOne({ key: 'default' });
    if (!settings) settings = await this.settingsModel.create({ key: 'default' });
    return settings;
  }

  async updateSettings(data: Partial<DeliverySettings>) {
    const settings = await this.getSettings();
    // Champs autorisés uniquement — on ne laisse pas changer la clé du singleton.
    const allowed: (keyof DeliverySettings)[] = [
      'fuelPricePerLiter',
      'minFee',
      'maxFee',
      'roundStep',
    ];
    for (const k of allowed) {
      if (data[k] !== undefined) (settings as any)[k] = data[k];
    }
    if (settings.minFee > settings.maxFee)
      throw new BadRequestException(
        'Le tarif minimum ne peut pas dépasser le maximum.',
      );
    return settings.save();
  }

  // ─── Calcul du tarif ──────────────────────────────────────────

  /**
   * Calcul central du tarif d'une zone. Utilisé pour l'affichage (public) ET
   * pour valider le montant à la création de commande (anti-fraude) : les deux
   * passent forcément ici, donc le prix ne peut jamais diverger.
   *
   *   frais = round( baseFee + litersEstimate × prixLitre )  borné [min, max]
   */
  computeFee(
    zone: Pick<DeliveryZone, 'baseFee' | 'litersEstimate'>,
    settings: Pick<
      DeliverySettings,
      'fuelPricePerLiter' | 'minFee' | 'maxFee' | 'roundStep'
    >,
  ): { fee: number; fuelCost: number } {
    const fuelCostRaw = (zone.litersEstimate ?? 0) * settings.fuelPricePerLiter;
    const raw = (zone.baseFee ?? 0) + fuelCostRaw;
    const step = settings.roundStep > 0 ? settings.roundStep : 1;
    let fee = Math.round(raw / step) * step;
    fee = Math.max(settings.minFee, Math.min(settings.maxFee, fee));
    return { fee, fuelCost: Math.round(fuelCostRaw) };
  }

  private toQuoted(
    zone: DeliveryZoneDocument,
    settings: DeliverySettingsDocument,
  ): QuotedZone {
    const { fee, fuelCost } = this.computeFee(zone, settings);
    return {
      _id: String(zone._id),
      name: zone.name,
      fee,
      baseFee: zone.baseFee,
      fuelCost,
    };
  }

  /**
   * Recalcule le tarif officiel d'une zone à partir de son id.
   * Lève NotFoundException si la zone n'existe pas / est inactive.
   * Sert de source de vérité pour la commande.
   */
  async quoteZone(zoneId: string): Promise<QuotedZone> {
    const zone = await this.zoneModel.findById(zoneId);
    if (!zone || !zone.isActive)
      throw new NotFoundException('Zone de livraison introuvable.');
    const settings = await this.getSettings();
    return this.toQuoted(zone, settings);
  }

  // ─── Recherche publique (autocomplétion) ──────────────────────

  /**
   * Autocomplétion : renvoie les zones actives dont le nom ou un alias
   * contient `q`, avec leur tarif calculé. Accent-insensible.
   */
  async search(q: string, limit = 8): Promise<QuotedZone[]> {
    const term = (q ?? '').trim();
    const settings = await this.getSettings();

    const filter: Record<string, unknown> = { isActive: true };
    if (term) {
      // Recherche insensible à la casse et aux accents sur name + aliases.
      const safe = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(this.accentInsensitive(safe), 'i');
      filter.$or = [{ name: rx }, { aliases: rx }];
    }

    const zones = await this.zoneModel
      .find(filter)
      .sort({ order: 1, name: 1 })
      .limit(Math.min(limit, 20))
      .exec();
    return zones.map((z) => this.toQuoted(z, settings));
  }

  /** Transforme "ste" en un motif qui matche aussi "Sté", "Sté", etc. */
  private accentInsensitive(s: string): string {
    const map: Record<string, string> = {
      a: '[aàâä]',
      e: '[eéèêë]',
      i: '[iîï]',
      o: '[oôö]',
      u: '[uùûü]',
      c: '[cç]',
    };
    return s.replace(/[aeiouc]/gi, (ch) => {
      const lower = ch.toLowerCase();
      const cls = map[lower];
      if (!cls) return ch;
      return ch === lower ? cls : cls.toUpperCase();
    });
  }

  // ─── CRUD admin ───────────────────────────────────────────────

  async findAllAdmin() {
    const settings = await this.getSettings();
    const zones = await this.zoneModel.find().sort({ order: 1, name: 1 }).exec();
    // On renvoie le document complet + le tarif calculé pour l'admin.
    return zones.map((z) => {
      const { fee, fuelCost } = this.computeFee(z, settings);
      return { ...z.toObject(), fee, fuelCost };
    });
  }

  /**
   * Importe les zones par défaut (grille Cotonou/Calavi) en un clic depuis
   * l'admin — équivalent HTTP de `npm run seed:zones`, mais sans console ni
   * ts-node. Idempotent et NON destructif : n'insère que les zones dont le nom
   * n'existe pas encore, ne touche jamais aux réglages ni aux zones existantes.
   */
  async seedDefaults() {
    // On garantit l'existence des réglages sans écraser ceux déjà en place.
    await this.getSettings();

    const defaults = buildDefaultZones();
    const existing = new Set(
      (await this.zoneModel.find({}, 'name').lean()).map((z) =>
        String(z.name).toLowerCase(),
      ),
    );
    const toInsert = defaults.filter(
      (z) => !existing.has(z.name.toLowerCase()),
    );
    if (toInsert.length > 0) await this.zoneModel.insertMany(toInsert);

    return {
      created: toInsert.length,
      skipped: defaults.length - toInsert.length,
      total: defaults.length,
    };
  }

  async create(data: Partial<DeliveryZone>) {
    if (!data.name?.trim())
      throw new BadRequestException('Le nom de la zone est requis.');
    return this.zoneModel.create({
      name: data.name.trim(),
      aliases: this.cleanAliases(data.aliases),
      baseFee: Math.max(0, Number(data.baseFee) || 0),
      litersEstimate: Math.max(0, Number(data.litersEstimate) || 0),
      isActive: data.isActive ?? true,
      order: Number(data.order) || 0,
    });
  }

  async update(id: string, data: Partial<DeliveryZone>) {
    const set: Record<string, unknown> = {};
    if (data.name !== undefined) set.name = data.name.trim();
    if (data.aliases !== undefined) set.aliases = this.cleanAliases(data.aliases);
    if (data.baseFee !== undefined) set.baseFee = Math.max(0, Number(data.baseFee) || 0);
    if (data.litersEstimate !== undefined)
      set.litersEstimate = Math.max(0, Number(data.litersEstimate) || 0);
    if (data.isActive !== undefined) set.isActive = data.isActive;
    if (data.order !== undefined) set.order = Number(data.order) || 0;

    const zone = await this.zoneModel.findByIdAndUpdate(
      id,
      { $set: set },
      { new: true },
    );
    if (!zone) throw new NotFoundException('Zone introuvable.');
    return zone;
  }

  async remove(id: string) {
    const zone = await this.zoneModel.findByIdAndDelete(id);
    if (!zone) throw new NotFoundException('Zone introuvable.');
    return { deleted: true };
  }

  private cleanAliases(aliases?: string[]): string[] {
    if (!Array.isArray(aliases)) return [];
    return [
      ...new Set(
        aliases
          .map((a) => String(a).trim())
          .filter((a) => a.length > 0),
      ),
    ];
  }
}
