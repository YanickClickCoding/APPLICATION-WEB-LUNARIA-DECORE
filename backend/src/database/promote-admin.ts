/**
 * Passe un compte EXISTANT en administrateur (role ADMIN).
 *
 * Usage (PowerShell), contre la base de prod :
 *   $env:MONGODB_URI="mongodb+srv://..."; npm run promote:admin -- email@exemple.com
 *
 * Le compte doit d'abord être créé normalement via /inscription sur le site
 * (mot de passe choisi par la personne, jamais écrit dans le code).
 * Non destructif : ne modifie que le champ `role` du compte visé.
 */
import mongoose from 'mongoose';
import * as dotenv from 'dotenv';
dotenv.config();

async function main() {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email) {
    console.error('Email manquant. Usage : npm run promote:admin -- email@exemple.com');
    process.exit(1);
  }
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/lunaria';
  await mongoose.connect(uri);
  const users = mongoose.connection.db!.collection('users');

  const res = await users.updateOne({ email }, { $set: { role: 'ADMIN' } });
  if (res.matchedCount === 0) {
    console.error(`Aucun compte avec l'email ${email}. Inscris-le d'abord sur le site.`);
  } else {
    console.log(`OK : ${email} est maintenant ADMIN (reconnecte-toi sur le site).`);
  }
  await mongoose.disconnect();
  process.exit(res.matchedCount === 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
