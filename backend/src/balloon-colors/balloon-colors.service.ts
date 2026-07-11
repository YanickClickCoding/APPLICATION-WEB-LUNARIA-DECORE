import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  BalloonColor,
  BalloonColorDocument,
} from '../common/schemas/balloon-color.schema';

@Injectable()
export class BalloonColorsService {
  constructor(
    @InjectModel(BalloonColor.name)
    private colorModel: Model<BalloonColorDocument>,
  ) {}

  findAll() {
    return this.colorModel.find().sort({ name: 1 }).exec();
  }

  async create(data: { name?: string; hex?: string }) {
    const name = (data.name ?? '').trim();
    const hex = (data.hex ?? '').trim();
    if (!name) throw new BadRequestException('Nom de couleur requis.');
    if (!/^#[0-9a-fA-F]{6}$/.test(hex))
      throw new BadRequestException('Code couleur invalide (attendu #RRGGBB).');
    // Unicité insensible à la casse pour éviter « Rose » et « rose ».
    const exists = await this.colorModel.findOne({
      name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' },
    });
    if (exists) throw new ConflictException('Cette couleur existe déjà.');
    return this.colorModel.create({ name, hex });
  }

  async remove(id: string) {
    const deleted = await this.colorModel.findByIdAndDelete(id);
    if (!deleted) throw new NotFoundException('Couleur introuvable.');
    return { ok: true };
  }
}

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
