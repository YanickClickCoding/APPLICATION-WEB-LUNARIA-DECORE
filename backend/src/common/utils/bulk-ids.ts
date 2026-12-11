import { BadRequestException } from '@nestjs/common';
import { Types, isValidObjectId } from 'mongoose';

/**
 * Identifiants d'une action groupée admin (entrée non fiable) : on ne garde que
 * des chaînes ObjectId valides, sans doublon, 200 au maximum. Bloque aussi les
 * opérateurs Mongo injectés à la place d'un id ({ $ne: … }).
 */
export function parseBulkIds(raw: unknown): Types.ObjectId[] {
  const ids = Array.isArray(raw)
    ? [
        ...new Set(
          raw.filter(
            (x): x is string => typeof x === 'string' && isValidObjectId(x),
          ),
        ),
      ]
    : [];
  if (!ids.length) throw new BadRequestException('Aucun élément sélectionné.');
  if (ids.length > 200)
    throw new BadRequestException('200 éléments au maximum à la fois.');
  return ids.map((id) => new Types.ObjectId(id));
}
