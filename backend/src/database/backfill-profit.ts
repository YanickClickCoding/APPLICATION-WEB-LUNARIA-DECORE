/**
 * RECALCUL DE LA RENTABILITÉ DES COMMANDES EXISTANTES.
 * Lancer avec : npm run backfill:profit
 *
 * Pourquoi : le coût d'achat (`costPrice`) a été introduit APRÈS la mise en
 * service. Les commandes déjà enregistrées n'ont ni `totalCost` ni `profit` :
 * sans ce script, la page Facturation les compterait avec un coût de 0, donc un
 * bénéfice ÉGAL au chiffre d'affaires — un chiffre faux et flatteur.
 *
 * Ce que fait le script, pour chaque commande sans `totalCost` :
 *   1. reprend le `costPrice` figé sur chaque ligne si présent ;
 *   2. sinon, retombe sur le prix d'achat ACTUEL du produit (approximation
 *      assumée : on n'a pas d'historique du coût à la date de la vente) ;
 *   3. marque `profitIncomplete` si un produit reste sans coût connu, pour que
 *      l'interface signale un bénéfice partiel plutôt qu'un chiffre certain.
 *
 * IDEMPOTENT et NON destructif : ne touche que les commandes dont `totalCost`
 * est absent. Relançable sans risque (notamment après avoir renseigné des prix
 * d'achat supplémentaires).
 */
import mongoose from 'mongoose';
import * as dotenv from 'dotenv';
dotenv.config();

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI manquant (.env).');
    process.exit(1);
  }
  await mongoose.connect(uri);
  console.log('Connecté à MongoDB.');

  const orders = mongoose.connection.collection('orders');
  const products = mongoose.connection.collection('products');

  // Prix d'achat courant de chaque produit, pour les lignes sans coût figé.
  const costByProduct = new Map<string, number>();
  for (const p of await products
    .find({}, { projection: { costPrice: 1 } })
    .toArray()) {
    costByProduct.set(String(p._id), Number(p.costPrice) || 0);
  }

  const cursor = orders.find({ totalCost: { $exists: false } });
  let updated = 0;
  let incomplete = 0;

  for await (const order of cursor) {
    const items: Record<string, unknown>[] = Array.isArray(order.items)
      ? (order.items as Record<string, unknown>[])
      : [];

    let totalCost = 0;
    let missing = false;
    const patchedItems = items.map((it) => {
      const qty = Number(it.quantity) || 0;
      // Une prestation n'a pas de coût de marchandise : on la laisse à 0 sans
      // la considérer comme « manquante ».
      if (!it.product) return { ...it, costPrice: Number(it.costPrice) || 0 };
      const frozen = Number(it.costPrice) || 0;
      // `it.product` est un ObjectId : passer par toHexString/String() sur le
      // champ brut donnerait « [object Object] » et ne matcherait aucune clé.
      const productKey = (it.product as mongoose.Types.ObjectId).toString();
      const cost = frozen > 0 ? frozen : (costByProduct.get(productKey) ?? 0);
      if (!(cost > 0)) missing = true;
      totalCost += cost * qty;
      return { ...it, costPrice: cost };
    });

    const subtotal = Number(order.subtotal) || 0;
    const discount = Number(order.discount) || 0;
    const profit = subtotal - discount - totalCost;

    await orders.updateOne(
      { _id: order._id },
      {
        $set: {
          items: patchedItems,
          totalCost,
          profit,
          profitIncomplete: missing,
        },
      },
    );
    updated++;
    if (missing) incomplete++;
  }

  console.log(`${updated} commande(s) recalculée(s).`);
  if (incomplete)
    console.log(
      `${incomplete} avec un prix d'achat manquant → bénéfice partiel (renseignez le prix d'achat des produits concernés, puis relancez).`,
    );
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
