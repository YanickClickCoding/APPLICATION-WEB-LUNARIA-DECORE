import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { json, urlencoded, Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';

/**
 * Anti-injection NoSQL : supprime récursivement toute clé commençant par `$`
 * ou contenant `.` dans body/query/params. Sans ça, un payload comme
 * `{"email": {"$ne": null}}` peut détourner un findOne() sur les routes qui
 * ne passent pas par un DTO typé. Mutation en place (req.query est en
 * lecture seule par réassignation sous Express).
 */
function stripMongoOperators(obj: unknown) {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete (obj as Record<string, unknown>)[key];
    } else {
      stripMongoOperators((obj as Record<string, unknown>)[key]);
    }
  }
}

// Secrets sans lesquels l'app ne doit jamais démarrer (silencieusement cassée sinon).
const REQUIRED_ENV = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'MONGODB_URI'];

function assertRequiredEnv() {
  const missing = REQUIRED_ENV.filter((key) => !process.env[key]);
  if (missing.length) {
    throw new Error(
      `Variables d'environnement manquantes au démarrage: ${missing.join(', ')}`,
    );
  }
}

async function bootstrap() {
  assertRequiredEnv();

  // rawBody : NestJS conserve le corps brut (req.rawBody), nécessaire à la
  // vérification de signature des webhooks SasPay.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  // Headers de sécurité (HSTS, X-Content-Type-Options, X-Frame-Options…).
  // crossOriginResourcePolicy relâché : les images /uploads sont affichées
  // depuis le domaine du front (cross-origin).
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // Origines autorisées : plusieurs URLs séparées par des virgules dans FRONTEND_URL
  // (ex. "https://lunaria.vercel.app,https://www.lunaria.bj"). Fallback dev local.
  const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  // En DÉVELOPPEMENT uniquement : on autorise aussi les adresses IP privées du
  // réseau local (192.168.x.x, 10.x.x.x, 172.16-31.x.x) pour pouvoir tester le
  // site depuis un TÉLÉPHONE via le Wi-Fi (ex. http://192.168.1.192:5173). En
  // production ces IP ne sont jamais autorisées.
  const isProd = process.env.NODE_ENV === 'production';
  const LAN_ORIGIN =
    /^http:\/\/(?:localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):\d+$/;

  app.enableCors({
    // Fonction plutôt qu'une liste figée : Vercel génère une URL différente à chaque
    // déploiement (previews *.vercel.app). On autorise les origines listées ET toute
    // preview *.vercel.app pour ne pas avoir à re-déclarer l'URL à chaque redeploy.
    origin: (origin, callback) => {
      // Requêtes sans origine (curl, health checks, apps mobiles) : autorisées.
      if (!origin) return callback(null, true);
      const ok =
        allowedOrigins.includes(origin) ||
        /\.vercel\.app$/.test(origin) ||
        (!isProd && LAN_ORIGIN.test(origin));
      callback(
        ok ? null : new Error(`Origine non autorisée par CORS: ${origin}`),
        ok,
      );
    },
    credentials: true,
  });

  // Protège contre les payloads énormes (DoS applicatif).
  // `rawBody` : corps brut conservé pour vérifier la signature HMAC des
  // webhooks SasPay (elle porte sur les octets reçus, pas sur le JSON reparsé).
  app.use(
    json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(urlencoded({ extended: true, limit: '1mb' }));

  // Neutralise les opérateurs MongoDB injectés dans les requêtes.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    stripMongoOperators(req.body);
    stripMongoOperators(req.query);
    stripMongoOperators(req.params);
    next();
  });

  // Sert les images téléversées localement (fallback sans Cloudinary) sur /uploads
  app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads' });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.setGlobalPrefix('api');

  // 0.0.0.0 requis par Railway/Render (écoute sur toutes les interfaces, pas seulement localhost).
  const port = process.env.PORT || 3000;
  await app.listen(port, '0.0.0.0');
  console.log(`🚀 LUNARIA API démarrée sur le port ${port} (préfixe /api)`);
}
bootstrap();
