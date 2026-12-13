/* eslint-disable @typescript-eslint/no-floating-promises, @typescript-eslint/no-require-imports, @typescript-eslint/require-await, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument --
 * Suite node:test : describe/it ne se « await » pas, mocks et docs Mongo bruts typés any,
 * et l'AppModule est chargé par require() APRÈS avoir fixé MONGODB_URI. */
/**
 * Tests de non-régression : paiements, commandes et stock en transactions ACID.
 *
 * Couvre le paiement Mobile Money SasPay (rejeu d'une transaction sur un autre
 * paiement, webhook signé, pas de double débit au renvoi, échec côté
 * téléphone, montant incohérent) et les conditions de course
 * corrigées (double comptage d'acompte, survente de stock, double restitution,
 * double encaissement, double remboursement) — avec de VRAIES requêtes
 * concurrentes sur MongoDB.
 *
 * Runner natif `node:test` (et non Jest : sous Jest, le driver MongoDB 7 ne
 * parvient pas à se connecter — « Missing required sub-document 'driver' »).
 *
 * Prérequis : un MongoDB en REPLICA SET (les transactions l'exigent) et une
 * base dédiée dont le nom contient « test » (elle est VIDÉE puis supprimée).
 *
 *   mongod --replSet rs0 --port 27018 --dbpath <dossier>   puis rs.initiate()
 *   MONGODB_URI_TEST_RS="mongodb://127.0.0.1:27018/lunaria_acid_test?replicaSet=rs0" npm run test:acid
 *
 * Sans MONGODB_URI_TEST_RS, la suite est ignorée. SasPay est simulé.
 */
import 'reflect-metadata';
import { after, before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { Connection, Model } from 'mongoose';
import request from 'supertest';
import { createHmac } from 'crypto';
import { PaymentsService } from '../src/payments/payments.service';
import { OrdersService } from '../src/orders/orders.service';
import { PlanningService } from '../src/planning/planning.service';
import { AdminService } from '../src/admin/admin.service';
import type { CreateOrderDto } from '../src/orders/dto/create-order.dto';
import type { InitiatePaymentDto } from '../src/payments/dto/initiate-payment.dto';
import type { SaspayInitiateDto } from '../src/payments/dto/saspay-initiate.dto';
import { SaspayClient } from '../src/payments/saspay.client';

const RS_URI = process.env.MONGODB_URI_TEST_RS;
const REPLAY = /déjà servi à confirmer un autre paiement/;
const WEBHOOK_SECRET = 'whsec_test_lunaria';
const T = { timeout: 120_000 };

type AnyDoc = Record<string, any>;

describe(
  'Paiements & commandes — ACID et anti-rejeu',
  { skip: RS_URI ? false : 'MONGODB_URI_TEST_RS non défini' },
  () => {
    let app: INestApplication;
    let conn: Connection;
    let payments: PaymentsService;
    let orders: OrdersService;
    let planningService: PlanningService;
    let admin: AdminService;
    let jwt: JwtService;
    let config: ConfigService;
    let Payment: Model<AnyDoc>;
    let Order: Model<AnyDoc>;
    let Product: Model<AnyDoc>;
    let Planning: Model<AnyDoc>;
    let User: Model<AnyDoc>;
    let Promo: Model<AnyDoc>;

    /** Transactions SasPay simulées : id → réponse de `verify`. */
    const fakeTx = new Map<
      string,
      { status: string; amount: string; message?: string }
    >();
    let softpayCalls = 0;
    let saspay: SaspayClient;
    let seq = 0;
    const uniq = () => `${Date.now()}${++seq}`;

    before(async () => {
      // Posé AVANT de charger AppModule (ConfigService lit process.env).
      process.env.MONGODB_URI = RS_URI;
      process.env.SASPAY_SECRET_KEY = 'sk_test_acid';
      process.env.SASPAY_SANDBOX = 'true';
      process.env.SASPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;

      const { AppModule } =
        require('../src/app.module') as typeof import('../src/app.module');
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      // rawBody : comme main.ts (signature des webhooks SasPay).
      app = moduleRef.createNestApplication({
        logger: ['error', 'warn'],
        rawBody: true,
      });
      app.setGlobalPrefix('api');
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      await app.init();

      conn = app.get<Connection>(getConnectionToken());
      const dbName = conn.db!.databaseName;
      if (!/test/i.test(dbName)) {
        throw new Error(
          `Refus : la base « ${dbName} » ne contient pas « test » (elle serait vidée).`,
        );
      }
      await conn.db!.dropDatabase();
      // Recrée les index (dont l'index unique anti-rejeu) après le nettoyage.
      for (const name of conn.modelNames()) {
        await conn.model(name).createIndexes();
      }

      payments = app.get(PaymentsService);
      orders = app.get(OrdersService);
      planningService = app.get(PlanningService);
      admin = app.get(AdminService);
      jwt = app.get(JwtService);
      config = app.get(ConfigService);
      Payment = app.get(getModelToken('Payment'));
      Order = app.get(getModelToken('Order'));
      Product = app.get(getModelToken('Product'));
      Planning = app.get(getModelToken('DecorationPlanning'));
      User = app.get(getModelToken('User'));
      Promo = app.get(getModelToken('PromoCode'));

      // SasPay simulé : `softpay` crée une transaction EN ATTENTE (id unique),
      // `verify` renvoie son état courant à CHAQUE appel (comme le vrai service).
      saspay = app.get(SaspayClient);
      mock.method(saspay, 'softpay', async (input: { amount: number }) => {
        softpayCalls++;
        const id = `SAS-${uniq()}`;
        fakeTx.set(id, { status: 'PENDING', amount: input.amount.toFixed(2) });
        return { id, status: 'PENDING', checkout_url: '' };
      });
      mock.method(saspay, 'verify', async (id: string) => {
        const t = fakeTx.get(id);
        if (!t) throw new Error('Transaction inconnue');
        return { id, ...t };
      });
    }, T);

    after(async () => {
      if (conn?.db && /test/i.test(conn.db.databaseName)) {
        await conn.db.dropDatabase();
      }
      await app?.close();
    });

    // ─── Fabriques de données ────────────────────────────────────────
    const makeUser = (tag: string) =>
      User.create({
        firstName: 'Test',
        lastName: tag,
        phone: `+2299${uniq().slice(-7)}`,
        email: `${tag}-${uniq()}@test.local`,
        password: 'x',
      });

    const makeBalloonProduct = (stockByColor: Record<string, number>) =>
      Product.create({
        name: `Ballons ${uniq()}`,
        slug: `ballons-${uniq()}`,
        description: 'Produit de test',
        price: 1000,
        productType: 'BALLOON',
        balloonColors: Object.keys(stockByColor),
        balloonSizes: [
          {
            name: 'M',
            price: 1000,
            stock: Object.values(stockByColor).reduce((a, b) => a + b, 0),
            stockByColor,
          },
        ],
        isAvailable: true,
      });

    /** Produit standard (compteur `stock` simple). */
    const makeStdProduct = (stock: number, price = 500) =>
      Product.create({
        name: `Carte ${uniq()}`,
        slug: `carte-${uniq()}`,
        description: 'Produit de test',
        price,
        stock,
        isAvailable: true,
      });

    const stdOrderDto = (productId: unknown, quantity: number) =>
      ({
        items: [{ product: String(productId), quantity }],
        deliveryType: 'RETRAIT_BOUTIQUE',
      }) as unknown as CreateOrderDto;

    const stdStock = async (id: unknown) =>
      Number((await Product.findById(id).lean<AnyDoc>())!.stock);

    /** Commande retrait boutique ; 1 douzaine = 1 000 F (pas de frais). */
    const orderDto = (
      productId: unknown,
      lines: Array<Record<string, number>>,
      promoCode?: string,
    ) =>
      ({
        items: lines.map((b) => ({
          product: String(productId),
          quantity: Object.values(b).reduce((a, c) => a + c, 0) / 12,
          balloonSize: 'M',
          balloonBreakdown: b,
        })),
        deliveryType: 'RETRAIT_BOUTIQUE',
        ...(promoCode ? { promoCode } : {}),
      }) as unknown as CreateOrderDto;

    const makePlanning = (clientId: unknown, quote = 10_000) =>
      Planning.create({
        planningNumber: `PLN-${uniq()}`,
        client: clientId,
        eventType: 'ANNIVERSAIRE',
        eventDate: new Date('2027-06-01'),
        status: 'DEVIS_ACCEPTE',
        quote: {
          amount: quote,
          description: 'Devis de test',
          validUntil: new Date('2027-06-01'),
          sentAt: new Date(),
        },
      });

    const payDto = (d: Partial<InitiatePaymentDto>) =>
      d as unknown as InitiatePaymentDto;

    /** Envoie la demande Mobile Money (MTN Bénin) pour une commande / un devis. */
    const payOnline = (uid: string, d: Partial<InitiatePaymentDto>) =>
      payments.initiateSaspay(uid, {
        network: 'mtn_bj',
        phone: '+2290197000000',
        ...d,
      } as unknown as SaspayInitiateDto);

    /** Dernière transaction SasPay envoyée pour ce paiement. */
    const lastRef = async (paymentId: string) => {
      const p = await Payment.findById(paymentId).lean<AnyDoc>();
      return p!.providerRefs[p!.providerRefs.length - 1] as string;
    };

    /** Le client valide la demande sur son téléphone. */
    const approve = async (paymentId: string) => {
      const ref = await lastRef(paymentId);
      fakeTx.get(ref)!.status = 'SUCCESS';
      return ref;
    };

    /** Webhook SasPay signé (corps brut + HMAC « timestamp.corps »). */
    const signedWebhook = (
      body: unknown,
      opts: { secret?: string; ts?: number } = {},
    ) => {
      const raw = JSON.stringify(body);
      const ts = String(opts.ts ?? Math.floor(Date.now() / 1000));
      const sig = createHmac('sha256', opts.secret ?? WEBHOOK_SECRET)
        .update(`${ts}.${raw}`)
        .digest('hex');
      return request(app.getHttpServer())
        .post('/api/payments/saspay/webhook')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Signature', sig)
        .set('X-Webhook-Timestamp', ts)
        .set('X-Webhook-Event', 'transaction.success')
        .send(raw);
    };

    const tokenFor = (uid: string) =>
      jwt.sign(
        { sub: uid, role: 'CLIENT' },
        { secret: config.get<string>('JWT_SECRET'), expiresIn: '5m' },
      );

    const stockOf = async (productId: unknown, color: string) => {
      const p = await Product.findById(productId).lean<AnyDoc>();
      return Number(p!.balloonSizes[0].stockByColor[color]);
    };

    const historyCount = (doc: AnyDoc | null, status: string) =>
      (doc?.statusHistory ?? []).filter((h: AnyDoc) => h.status === status)
        .length;

    const settle = <R>(n: number, fn: () => Promise<R>) =>
      Promise.allSettled(Array.from({ length: n }, fn));

    const fulfilled = (r: PromiseSettledResult<unknown>[]) =>
      r.filter((x) => x.status === 'fulfilled').length;

    const statusOf = async (model: Model<AnyDoc>, id: unknown) =>
      (await model.findById(id))!.status as string;

    // ─── 1. Paiement SasPay : rejeu, webhook, accès ──────────────────
    describe('Paiement SasPay — anti-rejeu et webhook', () => {
      it(
        'paiement validé sur le téléphone → commande confirmée ; la même transaction ne confirme rien d’autre',
        T,
        async () => {
          const u = await makeUser('replay');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 120 });
          const o1 = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const o2 = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p1 = await payOnline(uid, {
            orderId: String(o1._id),
            type: 'COMMANDE',
          });
          const p2 = await payOnline(uid, {
            orderId: String(o2._id),
            type: 'COMMANDE',
          });
          assert.equal(p1.status, 'EN_ATTENTE');

          // Tant que le client n'a pas validé, rien ne bouge.
          assert.equal(
            (await payments.checkSaspay(p1.paymentId, uid)).status,
            'EN_ATTENTE',
          );
          assert.equal(await statusOf(Order, o1._id), 'EN_ATTENTE');

          // Validation sur le téléphone → confirmé (paiement + commande).
          const ref1 = await approve(p1.paymentId);
          assert.equal(
            (await payments.checkSaspay(p1.paymentId, uid)).status,
            'CONFIRME',
          );
          assert.equal(await statusOf(Order, o1._id), 'CONFIRME');

          // Attaque : la transaction payée rattachée de force à une autre
          // commande de même montant → refus net (index anti-rejeu).
          await Payment.updateOne(
            { _id: p2.paymentId },
            { $push: { providerRefs: ref1 } },
          );
          const v2 = await payments.checkSaspay(p2.paymentId, uid);
          assert.equal(v2.status, 'ECHOUE');
          assert.match(String(v2.failReason), REPLAY);
          assert.equal(await statusOf(Order, o2._id), 'EN_ATTENTE');
          assert.equal(
            await Payment.countDocuments({
              transactionId: ref1,
              status: 'CONFIRME',
            }),
            1,
          );
        },
      );

      it(
        'même transaction rattachée à 5 paiements, vérifiés EN MÊME TEMPS → une seule confirmation',
        T,
        async () => {
          const u = await makeUser('race');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 120 });
          const ids: string[] = [];
          for (let i = 0; i < 5; i++) {
            const o = await orders.create(
              uid,
              orderDto(prod._id, [{ Rouge: 12 }]),
            );
            const p = await payOnline(uid, {
              orderId: String(o._id),
              type: 'COMMANDE',
            });
            ids.push(p.paymentId);
          }
          fakeTx.set('SAS-RACE', { status: 'SUCCESS', amount: '1000.00' });
          await Payment.updateMany(
            { _id: { $in: ids } },
            { $set: { providerRefs: ['SAS-RACE'] } },
          );

          await Promise.allSettled(
            ids.map((id) => payments.checkSaspay(id, uid)),
          );
          assert.equal(
            await Payment.countDocuments({
              transactionId: 'SAS-RACE',
              status: 'CONFIRME',
            }),
            1,
          );
          const pays = await Payment.find({ _id: { $in: ids } }).lean<
            AnyDoc[]
          >();
          let confirmedOrders = 0;
          for (const pay of pays) {
            const ord = await Order.findById(pay.order).lean<AnyDoc>();
            assert.equal(
              ord!.status === 'CONFIRME',
              pay.status === 'CONFIRME',
              'commande et paiement doivent être confirmés ensemble',
            );
            if (ord!.status === 'CONFIRME') confirmedOrders++;
          }
          assert.equal(confirmedOrders, 1);
        },
      );

      it(
        'webhook : signature valide → confirme ; signature fausse ou périmée → 401',
        T,
        async () => {
          const u = await makeUser('webhook');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
          });
          const ref = await approve(p.paymentId);
          const body = {
            event: 'transaction.success',
            data: { id: ref, status: 'SUCCESS' },
          };

          // Mauvais secret, puis horodatage vieux de 10 min (rejeu) : refusés.
          assert.equal(
            (await signedWebhook(body, { secret: 'pirate' })).status,
            401,
          );
          assert.equal(
            (
              await signedWebhook(body, {
                ts: Math.floor(Date.now() / 1000) - 600,
              })
            ).status,
            401,
          );
          assert.equal(await statusOf(Payment, p.paymentId), 'EN_ATTENTE');

          // Webhook authentique : le statut est relu chez SasPay puis confirmé.
          // Le webhook est acquitté tout de suite (SasPay coupe à 15 s) ; la
          // confirmation suit en arrière-plan : on l'attend (5 s max).
          const ok = await signedWebhook(body);
          assert.equal(ok.status, 200);
          for (let k = 0; k < 50; k++) {
            if ((await statusOf(Payment, p.paymentId)) === 'CONFIRME') break;
            await new Promise((r) => setTimeout(r, 100));
          }
          assert.equal(await statusOf(Payment, p.paymentId), 'CONFIRME');
          assert.equal(await statusOf(Order, o._id), 'CONFIRME');

          // Relivraison du même webhook : sans effet (idempotent).
          assert.equal((await signedWebhook(body)).status, 200);
          await new Promise((r) => setTimeout(r, 800)); // traitement différé
          assert.equal(
            historyCount(await Order.findById(o._id), 'CONFIRME'),
            1,
          );
        },
      );

      it(
        'webhook signé mais « SUCCESS » mensonger → rien n’est confirmé (statut relu chez SasPay)',
        T,
        async () => {
          const u = await makeUser('webhook-lie');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
          });
          const ref = await lastRef(p.paymentId); // toujours PENDING chez SasPay
          const res = await signedWebhook({
            event: 'transaction.success',
            data: { id: ref, status: 'SUCCESS' },
          });
          assert.equal(res.status, 200);
          assert.equal(await statusOf(Payment, p.paymentId), 'EN_ATTENTE');
        },
      );

      it(
        'un client ne peut ni lire ni piloter le paiement d’un autre (HTTP)',
        T,
        async () => {
          const owner = await makeUser('owner');
          const thief = await makeUser('thief');
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            String(owner._id),
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p = await payOnline(String(owner._id), {
            orderId: String(o._id),
            type: 'COMMANDE',
          });

          const status = await request(app.getHttpServer())
            .get(`/api/payments/saspay/${p.paymentId}/status`)
            .set('Authorization', `Bearer ${tokenFor(String(thief._id))}`);
          assert.equal(status.status, 403);

          const init = await request(app.getHttpServer())
            .post('/api/payments/saspay/initiate')
            .set('Authorization', `Bearer ${tokenFor(String(thief._id))}`)
            .send({
              orderId: String(o._id),
              type: 'COMMANDE',
              network: 'mtn_bj',
              phone: '+2290197000000',
            });
          assert.ok([403, 404].includes(init.status), `statut ${init.status}`);
        },
      );

      it(
        'validation : réseau non proposé et numéro non béninois refusés (HTTP 400)',
        T,
        async () => {
          const u = await makeUser('validation');
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            String(u._id),
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          for (const bad of [
            { network: 'orange_ci', phone: '+2290197000000' },
            { network: 'mtn_bj', phone: '+33612345678' },
            { network: 'mtn_bj', phone: '+22997000000' },
          ]) {
            const res = await request(app.getHttpServer())
              .post('/api/payments/saspay/initiate')
              .set('Authorization', `Bearer ${tokenFor(String(u._id))}`)
              .send({ orderId: String(o._id), type: 'COMMANDE', ...bad });
            assert.equal(res.status, 400, JSON.stringify(bad));
          }
        },
      );

      it(
        'une trace espèces ne peut pas être validée par une transaction en ligne',
        T,
        async () => {
          const u = await makeUser('cash-verify');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const cash = await payments.initiateCash(
            uid,
            payDto({ orderId: String(o._id), type: 'COMMANDE' }),
          );
          await assert.rejects(
            payments.checkSaspay(cash.paymentId, uid),
            /ne se règle pas en ligne/,
          );
        },
      );
    });

    // ─── 1 ter. Renvoi de la demande, échec, montant ───────────────
    describe('Paiement SasPay — renvoi, échec, montant', () => {
      it(
        'double clic « Payer » : une seule demande envoyée au téléphone',
        T,
        async () => {
          const u = await makeUser('double-click');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const before = softpayCalls;
          const a = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
          });
          const b = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
          });
          assert.equal(a.paymentId, b.paymentId);
          assert.equal(softpayCalls - before, 1);
          assert.equal(
            await Payment.countDocuments({
              order: { $in: [o._id, String(o._id)] },
            }),
            1,
          );
        },
      );

      it(
        'renvoi après validation de la 1re demande : confirmé SANS nouveau débit',
        T,
        async () => {
          const u = await makeUser('resend-paid');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
          });
          await approve(p.paymentId);
          const before = softpayCalls;
          // Le client a validé sur son téléphone mais reclique « Renvoyer »
          // (avec un autre réseau pour contourner l'anti-rafale).
          const again = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
            network: 'moov_bj',
          } as never);
          assert.equal(again.status, 'CONFIRME');
          assert.equal(softpayCalls, before);
          assert.equal(await statusOf(Order, o._id), 'CONFIRME');
        },
      );

      it(
        'demande refusée sur le téléphone → ECHOUE avec la raison, puis nouvelle tentative possible',
        T,
        async () => {
          const u = await makeUser('failed');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
          });
          const ref = await lastRef(p.paymentId);
          Object.assign(fakeTx.get(ref)!, {
            status: 'FAILED',
            message: 'Solde insuffisant',
          });
          const failed = await payments.checkSaspay(p.paymentId, uid);
          assert.equal(failed.status, 'ECHOUE');
          assert.equal(failed.failReason, 'Solde insuffisant');
          assert.equal(await statusOf(Order, o._id), 'EN_ATTENTE');

          // Nouvelle tentative (autre numéro) : même trace, nouvelle demande.
          const retry = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
            phone: '+2290166000000',
          });
          assert.equal(retry.paymentId, p.paymentId);
          assert.equal(retry.status, 'EN_ATTENTE');
          assert.equal(retry.failReason, undefined);
          await approve(p.paymentId);
          assert.equal(
            (await payments.checkSaspay(p.paymentId, uid)).status,
            'CONFIRME',
          );
          assert.equal(await statusOf(Order, o._id), 'CONFIRME');
        },
      );

      it(
        'montant sous le minimum SasPay (200 F) → refusé avant tout envoi',
        T,
        async () => {
          const u = await makeUser('min-amount');
          const uid = String(u._id);
          // Devis de 500 F → acompte 30 % = 150 F, sous le minimum.
          const planning = await makePlanning(u._id, 500);
          const before = softpayCalls;
          await assert.rejects(
            payOnline(uid, {
              planningId: String(planning._id),
              type: 'ACOMPTE',
            }),
            /à partir de 200 F/,
          );
          assert.equal(softpayCalls, before);
        },
      );

      it('montant encaissé différent du montant dû → refusé', T, async () => {
        const u = await makeUser('amount');
        const uid = String(u._id);
        const prod = await makeBalloonProduct({ Rouge: 24 });
        const o = await orders.create(uid, orderDto(prod._id, [{ Rouge: 12 }]));
        const p = await payOnline(uid, {
          orderId: String(o._id),
          type: 'COMMANDE',
        });
        const ref = await lastRef(p.paymentId);
        Object.assign(fakeTx.get(ref)!, {
          status: 'SUCCESS',
          amount: '100.00',
        });
        const v = await payments.checkSaspay(p.paymentId, uid);
        assert.equal(v.status, 'ECHOUE');
        assert.match(String(v.failReason), /Montant incohérent/);
        assert.equal(await statusOf(Order, o._id), 'EN_ATTENTE');
      });

      it(
        'le montant vient TOUJOURS de la commande, jamais du client',
        T,
        async () => {
          const u = await makeUser('amount-client');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
            amount: 1,
          });
          assert.equal(p.amount, 1000);
          const ref = await lastRef(p.paymentId);
          assert.equal(fakeTx.get(ref)!.amount, '1000.00');
        },
      );
    });

    // ─── 1 bis. Références stockées en chaîne (champs Mixed) ─────────
    // Un paiement EN LIGNE référence sa commande/son devis en CHAÎNE ; les
    // contrôles « déjà payé ? » cherchaient en ObjectId et ne le voyaient pas.
    describe('Paiement en ligne reconnu par les contrôles « déjà payé »', () => {
      it(
        'commande payée en ligne : impossible de repayer, « Livré » autorisé, pas de 2e encaissement espèces',
        T,
        async () => {
          const u = await makeUser('paid-online');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
          });
          await approve(p.paymentId);
          await payments.checkSaspay(p.paymentId, uid);

          // Le client ne peut pas repayer (ni en ligne, ni en espèces).
          await assert.rejects(
            payOnline(uid, { orderId: String(o._id), type: 'COMMANDE' }),
            /déjà payée/,
          );
          await assert.rejects(
            payments.initiateCash(
              uid,
              payDto({ orderId: String(o._id), type: 'COMMANDE' }),
            ),
            /déjà payée/,
          );

          // L'admin ne crée pas un encaissement espèces en double : on lui
          // renvoie le paiement en ligne existant.
          const cash = (await payments.recordCashForOrder(
            String(o._id),
          )) as AnyDoc;
          assert.equal(String(cash._id), p.paymentId);
          assert.equal(
            await Payment.countDocuments({
              order: { $in: [o._id, String(o._id)] },
              status: 'CONFIRME',
            }),
            1,
          );

          // « Livré » est autorisé (avant : « Paiement non confirmé »).
          await orders.updateStatus(String(o._id), 'LIVRE');
          assert.equal(await statusOf(Order, o._id), 'LIVRE');
        },
      );

      it(
        'acompte payé en ligne : l’événement peut passer « Terminé »',
        T,
        async () => {
          const u = await makeUser('planning-online');
          const uid = String(u._id);
          const planning = await makePlanning(u._id, 10_000);
          const p = await payOnline(uid, {
            planningId: String(planning._id),
            type: 'ACOMPTE',
          });
          assert.equal(p.amount, 3000);
          await approve(p.paymentId);
          await payments.checkSaspay(p.paymentId, uid);

          await planningService.updateStatus(String(planning._id), 'TERMINE');
          assert.equal(await statusOf(Planning, planning._id), 'TERMINE');
        },
      );
    });

    // ─── 2. Atomicité (ACID) ────────────────────────────────────────
    describe('Atomicité', () => {
      it(
        'si la commande ne peut pas être mise à jour, le paiement n’est PAS confirmé (rollback)',
        T,
        async (t) => {
          const u = await makeUser('rollback');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
          });
          await approve(p.paymentId);

          // Panne simulée APRÈS la confirmation du paiement, dans la transaction.
          // `t.mock` : retirée automatiquement à la fin du test, même s'il
          // échoue avant — elle ne peut pas contaminer les tests suivants.
          const spy = t.mock.method(orders, 'markPaidInTx', async () => {
            throw new Error('Panne simulée');
          });
          await assert.rejects(
            payments.checkSaspay(p.paymentId, uid),
            /Panne simulée/,
          );
          const afterFail = await Payment.findById(p.paymentId);
          assert.equal(afterFail!.status, 'EN_ATTENTE');
          assert.equal(afterFail!.transactionId, undefined);
          assert.equal(await statusOf(Order, o._id), 'EN_ATTENTE');

          // Panne passée : le même paiement se confirme normalement.
          spy.mock.restore();
          await payments.checkSaspay(p.paymentId, uid);
          assert.equal(await statusOf(Payment, p.paymentId), 'CONFIRME');
          assert.equal(await statusOf(Order, o._id), 'CONFIRME');
        },
      );

      it(
        'stock épuisé après réservation du code promo → rien n’est écrit (ni commande, ni code, ni stock)',
        T,
        async () => {
          const u = await makeUser('promo-rollback');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          await Promo.create({
            code: 'ACIDTEST',
            type: 'MONTANT_FIXE',
            value: 100,
            maxUses: 10,
            isActive: true,
          });
          // 3 lignes de 12 : chacune passe le contrôle de lecture (12 ≤ 24),
          // mais la 3e réservation échoue (36 > 24) → rollback complet.
          await assert.rejects(
            orders.create(
              uid,
              orderDto(
                prod._id,
                [{ Rouge: 12 }, { Rouge: 12 }, { Rouge: 12 }],
                'ACIDTEST',
              ),
            ),
            /Stock insuffisant/,
          );

          const promo = await Promo.findOne({ code: 'ACIDTEST' });
          assert.equal(promo!.usedCount, 0);
          assert.equal(promo!.usedBy.length, 0);
          assert.equal(await Order.countDocuments({ client: u._id }), 0);
          assert.equal(await stockOf(prod._id, 'Rouge'), 24);
        },
      );
    });

    // ─── 3. Conditions de course ────────────────────────────────────
    describe('Concurrence', () => {
      it(
        '6 vérifications simultanées du même acompte → montant compté UNE fois',
        T,
        async () => {
          const u = await makeUser('deposit');
          const uid = String(u._id);
          const planning = await makePlanning(u._id, 10_000);
          const p = await payOnline(uid, {
            planningId: String(planning._id),
            type: 'ACOMPTE',
          });
          assert.equal(p.amount, 3000);
          await approve(p.paymentId);

          // Page de paiement + webhook + rafraîchissements : 6 vérifications
          // simultanées du même acompte.
          const results = await settle(6, () =>
            payments.checkSaspay(p.paymentId, uid),
          );
          assert.equal(fulfilled(results), 6);
          const afterAll = await Planning.findById(planning._id);
          assert.equal(afterAll!.paidAmount, 3000);
          assert.equal(afterAll!.status, 'CONFIRME');
          assert.equal(historyCount(afterAll, 'CONFIRME'), 1);
        },
      );

      it(
        '5 clients commandent le dernier stock en même temps → 1 seule commande, stock jamais négatif',
        T,
        async () => {
          const prod = await makeBalloonProduct({ Bleu: 12 });
          const users = await Promise.all(
            Array.from({ length: 5 }, (_, i) => makeUser(`oversell${i}`)),
          );
          const results = await Promise.allSettled(
            users.map((u) =>
              orders.create(String(u._id), orderDto(prod._id, [{ Bleu: 12 }])),
            ),
          );
          assert.equal(fulfilled(results), 1);
          assert.equal(await stockOf(prod._id, 'Bleu'), 0);
          assert.equal(
            await Order.countDocuments({ 'items.product': prod._id }),
            1,
          );
        },
      );

      it(
        'produit standard : stock décrémenté à la commande, rendu une fois à l’annulation',
        T,
        async () => {
          const u = await makeUser('std-stock');
          const prod = await makeStdProduct(10);
          const o = await orders.create(
            String(u._id),
            stdOrderDto(prod._id, 3),
          );
          assert.equal(await stdStock(prod._id), 7);
          await settle(3, () => orders.updateStatus(String(o._id), 'ANNULE'));
          assert.equal(await stdStock(prod._id), 10);
        },
      );

      it(
        'produit standard : commander plus que le stock → refusé, rien écrit',
        T,
        async () => {
          const u = await makeUser('std-over');
          const prod = await makeStdProduct(2);
          await assert.rejects(
            orders.create(String(u._id), stdOrderDto(prod._id, 3)),
            /il en reste 2/,
          );
          assert.equal(await stdStock(prod._id), 2);
          assert.equal(
            await Order.countDocuments({ 'items.product': prod._id }),
            0,
          );
        },
      );

      it(
        'produit standard : 5 clients prennent le dernier article → 1 commande, stock 0',
        T,
        async () => {
          const prod = await makeStdProduct(1);
          const users = await Promise.all(
            Array.from({ length: 5 }, (_, i) => makeUser(`std-last${i}`)),
          );
          const results = await Promise.allSettled(
            users.map((u) =>
              orders.create(String(u._id), stdOrderDto(prod._id, 1)),
            ),
          );
          assert.equal(fulfilled(results), 1);
          assert.equal(await stdStock(prod._id), 0);
        },
      );

      it(
        'commande antérieure au correctif annulée → le stock standard n’est PAS gonflé',
        T,
        async () => {
          const u = await makeUser('std-legacy');
          const prod = await makeStdProduct(10);
          const o = await orders.create(
            String(u._id),
            stdOrderDto(prod._id, 2),
          );
          // Simule une ancienne commande : pas de réservation standard.
          await Product.updateOne({ _id: prod._id }, { $set: { stock: 10 } });
          await Order.updateOne(
            { _id: o._id },
            { $set: { standardStockReserved: false } },
          );
          await orders.updateStatus(String(o._id), 'ANNULE');
          assert.equal(await stdStock(prod._id), 10);
        },
      );

      it(
        'Facturation : une vente dont le paiement référence la commande en texte est comptée',
        T,
        async () => {
          // Date de paiement isolée : aucune autre vente du jeu de tests après elle.
          const since = new Date('2031-01-01T00:00:00Z');
          const u = await makeUser('billing');
          const prod = await makeStdProduct(10, 700);
          const a = await orders.create(
            String(u._id),
            stdOrderDto(prod._id, 1),
          );
          const b = await orders.create(
            String(u._id),
            stdOrderDto(prod._id, 2),
          );
          // Une référence ObjectId, l'autre en chaîne (champ Mixed).
          await Payment.create([
            {
              client: u._id,
              order: a._id,
              amount: 700,
              type: 'COMMANDE',
              method: 'CASH',
              status: 'CONFIRME',
              paidAt: since,
              paymentNumber: `T-${uniq()}`,
            },
            {
              client: u._id,
              order: String(b._id),
              amount: 1400,
              type: 'COMMANDE',
              method: 'CASH',
              status: 'CONFIRME',
              paidAt: since,
              paymentNumber: `T-${uniq()}`,
            },
          ]);
          const r = await admin.getBilling({ from: since.toISOString() });
          assert.equal(r.total, 2);
          assert.equal(r.summary.revenue, 2100);
        },
      );

      it(
        '4 annulations simultanées → stock restitué UNE seule fois',
        T,
        async () => {
          const u = await makeUser('cancel');
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            String(u._id),
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          assert.equal(await stockOf(prod._id, 'Rouge'), 12);

          await settle(4, () => orders.updateStatus(String(o._id), 'ANNULE'));
          assert.equal(await stockOf(prod._id, 'Rouge'), 24);
          assert.equal((await Order.findById(o._id))!.stockRestored, true);
        },
      );

      it(
        '4 encaissements espèces simultanés (fiche commande) → un seul paiement',
        T,
        async () => {
          const u = await makeUser('cash-order');
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            String(u._id),
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const results = await settle(4, () =>
            payments.recordCashForOrder(String(o._id)),
          );
          assert.equal(fulfilled(results), 4);
          assert.equal(
            await Payment.countDocuments({ order: o._id, status: 'CONFIRME' }),
            1,
          );
          const afterAll = await Order.findById(o._id);
          assert.equal(afterAll!.status, 'CONFIRME');
          assert.equal(historyCount(afterAll, 'CONFIRME'), 1);
        },
      );

      it(
        '3 encaissements espèces simultanés (devis) → paidAmount = somme des paiements, jamais au-delà du devis',
        T,
        async () => {
          const u = await makeUser('cash-planning');
          const planning = await makePlanning(u._id, 10_000);
          await settle(3, () =>
            payments.recordCashForPlanning(String(planning._id)),
          );

          const afterAll = await Planning.findById(planning._id);
          const confirmed = await Payment.find({
            planning: planning._id,
            status: 'CONFIRME',
          });
          const sum = confirmed.reduce((s, p) => s + Number(p.amount), 0);
          assert.equal(afterAll!.paidAmount, sum);
          assert.ok(afterAll!.paidAmount <= 10_000);
          assert.equal(confirmed.filter((p) => p.type === 'ACOMPTE').length, 1);
        },
      );

      it(
        'QR espèces scanné 3 fois en même temps → un seul encaissement',
        T,
        async () => {
          const u = await makeUser('qr');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const cash = await payments.initiateCash(
            uid,
            payDto({ orderId: String(o._id), type: 'COMMANDE' }),
          );
          const results = await settle(3, () =>
            payments.confirmCashByToken(cash.confirmToken),
          );
          const values = results
            .filter((r) => r.status === 'fulfilled')
            .map((r) => (r as PromiseFulfilledResult<AnyDoc>).value);
          assert.equal(values.filter((v) => v.confirmed).length, 1);
          assert.equal(
            historyCount(await Order.findById(o._id), 'CONFIRME'),
            1,
          );
        },
      );

      it(
        '3 remboursements simultanés → un seul remboursement enregistré',
        T,
        async () => {
          const u = await makeUser('refund');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p = await payOnline(uid, {
            orderId: String(o._id),
            type: 'COMMANDE',
          });
          await approve(p.paymentId);
          await payments.checkSaspay(p.paymentId, uid);

          const results = await settle(3, () => payments.refund(p.paymentId));
          assert.equal(fulfilled(results), 1);
          assert.equal(await statusOf(Payment, p.paymentId), 'REMBOURSE');

          // Un paiement remboursé ne peut plus être re-confirmé.
          await assert.rejects(
            payments.confirmManual(p.paymentId),
            /remboursé/,
          );
        },
      );
    });
  },
);
