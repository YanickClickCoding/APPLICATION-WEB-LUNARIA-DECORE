# Déploiement du backend LUNARIA sur Railway

Guide pas-à-pas. Le backend NestJS (API + messagerie WebSocket) tourne sur **Railway**,
la base sur **MongoDB Atlas**, les images sur **Cloudinary** (voir `HEBERGEMENT-COUTS.txt`).

Le repo est déjà préparé : `railway.json`, `Procfile`, `engines.node`, écoute sur `0.0.0.0`,
CORS multi-origines. Il ne reste que les étapes « dashboard » ci-dessous.

---

## 1. MongoDB Atlas (base de données) — gratuit

1. Créer un compte sur https://www.mongodb.com/cloud/atlas → cluster **M0 (Free)**.
2. **Database Access** : créer un utilisateur (login + mot de passe fort).
3. **Network Access** : autoriser `0.0.0.0/0` (Railway n'a pas d'IP fixe).
4. **Connect → Drivers** : copier la chaîne `mongodb+srv://<user>:<password>@.../lunaria`
   (ajouter `/lunaria` avant le `?` pour nommer la base). → ce sera `MONGODB_URI`.

## 2. Cloudinary (images) — gratuit, OBLIGATOIRE

Le filesystem Railway est éphémère : sans Cloudinary, les images téléversées
disparaissent à chaque redéploiement.

1. Compte gratuit sur https://cloudinary.com → Dashboard.
2. Relever `Cloud Name`, `API Key`, `API Secret`
   → `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.

## 3. Railway (le backend)

1. Compte sur https://railway.app (se connecter avec GitHub).
2. **New Project → Deploy from GitHub repo** → choisir ce dépôt.
3. **IMPORTANT — Root Directory** : dans le service créé →
   *Settings → Source → Root Directory* = `backend`
   (le repo est un monorepo ; le backend est dans `/backend`).
4. Railway détecte NestJS via Nixpacks et lit `backend/railway.json`
   (build = `npm run build`, start = `npm run start:prod`, healthcheck = `/api`).
5. **Variables** (Settings → Variables) — coller toutes celles-ci :

   ```
   NODE_ENV=production
   MONGODB_URI=mongodb+srv://...        (étape 1)
   JWT_SECRET=<64+ caractères aléatoires>
   JWT_EXPIRES_IN=15m
   JWT_REFRESH_SECRET=<autre secret aléatoire différent>
   JWT_REFRESH_EXPIRES_IN=7d
   CLOUDINARY_CLOUD_NAME=...            (étape 2)
   CLOUDINARY_API_KEY=...
   CLOUDINARY_API_SECRET=...
   KKIAPAY_PUBLIC_KEY=...               (clés LIVE pour la vraie prod)
   KKIAPAY_PRIVATE_KEY=...
   KKIAPAY_SECRET_KEY=...
   KKIAPAY_SANDBOX=false                (true tant qu'on teste)
   FRONTEND_URL=https://<ton-app>.vercel.app
   ```
   Générer un secret : `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
   NE PAS définir `PORT` : Railway l'injecte automatiquement.

6. **Générer le domaine public** : Settings → Networking → *Generate Domain*.
   → URL type `https://lunaria-backend-production.up.railway.app`.
   L'API répond alors sur `.../api`.

## 4. Relier le frontend (Vercel)

- Sur Vercel, définir `VITE_API_URL` = l'URL Railway **SANS** `/api`
  (ex. `VITE_API_URL=https://lunaria-backend-production.up.railway.app`).
  Le front ajoute déjà `/api` lui-même (voir `frontend/src/services/api.ts`) —
  mettre `/api` ici créerait un double `/api/api` cassé.
- Sur Railway, `FRONTEND_URL` doit contenir l'URL Vercel exacte (sinon CORS bloque).
- Redéployer les deux après avoir fixé les URLs croisées.

## 5. Vérifications post-déploiement

- Ouvrir `https://<railway-url>/api` → doit répondre (healthcheck vert dans Railway).
- Tester connexion/inscription depuis le front déployé (le CORS doit passer).
- Vérifier la messagerie temps réel (WebSocket) — Railway ne met pas en veille.
- **Ne PAS lancer de re-seed en prod** (écraserait les données réelles).

## Notes coûts (rappel de HEBERGEMENT-COUTS.txt)

- Railway Hobby ≈ 5 $/mois (5 $ de crédit d'usage inclus).
- MongoDB Atlas M0 + Cloudinary free = 0 $ au démarrage.
- KKiaPay : 1,9 % par transaction, à la charge du marchand (réglé côté KKiaPay).
