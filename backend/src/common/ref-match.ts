import { Types } from 'mongoose';

const OBJECT_ID_HEX = /^[a-f0-9]{24}$/i;

/**
 * Filtre de référence TOLÉRANT : correspond à un identifiant stocké en
 * ObjectId OU en chaîne.
 *
 * Pourquoi : les champs de référence des schémas sont déclarés
 * `@Prop({ type: Types.ObjectId })`. Or `Types.ObjectId` est la classe de
 * VALEUR BSON, pas le type de schéma : @nestjs/mongoose la traite comme une
 * sous-classe vide → le champ est compilé en `Mixed` (aucune conversion). Une
 * même référence est donc stockée en chaîne ou en ObjectId selon le code qui
 * l'a écrite (ex. paiement en ligne : `order` = chaîne ; encaissement admin :
 * `order` = ObjectId), et une requête ne trouve que la forme qu'elle utilise.
 *
 * Effets constatés sans ce filtre : « Livré »/« Terminé » refusés après un
 * paiement EN LIGNE, contrôle « commande déjà payée » aveugle aux paiements en
 * ligne (→ encaissement espèces en double possible).
 *
 * À utiliser pour toute requête par référence sur ces champs tant que les
 * schémas n'utilisent pas `Schema.Types.ObjectId` et que les données
 * existantes n'ont pas été migrées.
 */
export function refMatch(id: unknown): { $in: Types.ObjectId[] } {
  const s = String(id);
  const values = OBJECT_ID_HEX.test(s) ? [new Types.ObjectId(s), s] : [s];
  // Le typage Mongoose n'admet que des ObjectId dans `$in` pour un champ
  // déclaré ObjectId ; à l'exécution le champ est Mixed et la chaîne est
  // justement la forme recherchée — d'où la conversion de type explicite.
  return { $in: values as unknown as Types.ObjectId[] };
}
