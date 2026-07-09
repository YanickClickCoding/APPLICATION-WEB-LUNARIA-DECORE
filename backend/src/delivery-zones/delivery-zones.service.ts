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
import { buildDefaultZones, REF_FUEL_PRICE } from './default-zones';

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

  // Paliers de tarif autorisés (FCFA) : le tarif final est TOUJOURS l'un d'eux.
  // Le calcul (base + carburant) fait varier le montant selon le prix de
  // l'essence, mais on le « colle » ensuite au palier le plus proche → le client
  // paie toujours 1000, 1500 ou 2000, jamais un montant intermédiaire.
  private static readonly FEE_TIERS = [1000, 1500, 2000];

  /** Ramène un montant au palier autorisé le plus proche (1000/1500/2000). */
  private snapToTier(raw: number): number {
    return DeliveryZonesService.FEE_TIERS.reduce((best, t) =>
      Math.abs(t - raw) < Math.abs(best - raw) ? t : best,
    );
  }

  /**
   * Calcul central du tarif d'une zone. Utilisé pour l'affichage (public) ET
   * pour valider le montant à la création de commande (anti-fraude) : les deux
   * passent forcément ici, donc le prix ne peut jamais diverger.
   *
   *   raw   = baseFee (palier de la zone) + litres × (prixLitre − REF_FUEL_PRICE)
   *   frais = palier autorisé {1000,1500,2000} le plus proche de raw
   * baseFee EST déjà le palier de la zone (1000/1500/2000 selon la distance).
   * Au prix de référence de l'essence, chaque zone reste sur son palier. Si
   * l'essence MONTE fort, l'écart positif pousse la zone vers le palier supérieur ;
   * si elle BAISSE fort, l'écart négatif la ramène au palier inférieur.
   */
  computeFee(
    zone: Pick<DeliveryZone, 'baseFee' | 'litersEstimate'>,
    settings: Pick<DeliverySettings, 'fuelPricePerLiter'>,
  ): { fee: number; fuelCost: number } {
    const liters = zone.litersEstimate ?? 1;
    const delta = liters * (settings.fuelPricePerLiter - REF_FUEL_PRICE);
    const raw = (zone.baseFee ?? 0) + delta;
    const fee = this.snapToTier(raw);
    return { fee, fuelCost: Math.round(liters * settings.fuelPricePerLiter) };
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
      // Plafond large : la liste sans terme doit pouvoir montrer TOUTES les zones.
      .limit(Math.min(limit, 300))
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
   * (Ré)importe la grille de zones par défaut (Cotonou/Calavi) en un clic depuis
   * l'admin. REMPLACE INTÉGRALEMENT les zones : supprime tout puis recrée la
   * grille propre (base 1000 F, litres par palier). Ne touche pas aux réglages
   * (prix essence, bornes). À utiliser pour réappliquer le barème officiel.
   */
  async seedDefaults() {
    // On garantit l'existence des réglages sans écraser ceux déjà en place.
    await this.getSettings();

    const defaults = buildDefaultZones();
    // REMPLACEMENT INTÉGRAL : on supprime toutes les zones existantes (y compris
    // les anciens doublons/orphelins d'un barème précédent) puis on recrée la
    // grille officielle propre (base 1000 F, litres par palier, sans doublon).
    const removed = await this.zoneModel.countDocuments();
    await this.zoneModel.deleteMany({});
    await this.zoneModel.insertMany(defaults);

    return { removed, created: defaults.length, total: defaults.length };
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
