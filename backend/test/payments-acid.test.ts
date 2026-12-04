/* eslint-disable @typescript-eslint/no-floating-promises, @typescript-eslint/no-require-imports, @typescript-eslint/require-await, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument --
 * Suite node:test : describe/it ne se « await » pas, mocks et docs Mongo bruts typés any,
 * et l'AppModule est chargé par require() APRÈS avoir fixé MONGODB_URI. */
/**
 * Tests de non-régression : paiements, commandes et stock en transactions ACID.
 *
 * Couvre la faille de REJEU de transactionId KKiaPay (une même transaction
 * réelle ne doit confirmer qu'un seul paiement) et les conditions de course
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
 * Sans MONGODB_URI_TEST_RS, la suite est ignorée. KKiaPay est simulé.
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
import { PaymentsService } from '../src/payments/payments.service';
import { OrdersService } from '../src/orders/orders.service';
import { PlanningService } from '../src/planning/planning.service';
import type { CreateOrderDto } from '../src/orders/dto/create-order.dto';
import type { InitiatePaymentDto } from '../src/payments/dto/initiate-payment.dto';

const RS_URI = process.env.MONGODB_URI_TEST_RS;
const REPLAY = /déjà servi à confirmer un autre paiement/;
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
    let jwt: JwtService;
    let config: ConfigService;
    let Payment: Model<AnyDoc>;
    let Order: Model<AnyDoc>;
    let Product: Model<AnyDoc>;
    let Planning: Model<AnyDoc>;
    let User: Model<AnyDoc>;
    let Promo: Model<AnyDoc>;

    /** Transactions KKiaPay simulées : transactionId → réponse de `verify`. */
    const fakeTx = new Map<string, { status: string; amount: number }>();
    let refundCalls = 0;
    let seq = 0;
    const uniq = () => `${Date.now()}${++seq}`;

    before(async () => {
      // Posé AVANT de charger AppModule (ConfigService lit process.env).
      process.env.MONGODB_URI = RS_URI;

      const { AppModule } =
        require('../src/app.module') as typeof import('../src/app.module');
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication({ logger: ['error', 'warn'] });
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
      jwt = app.get(JwtService);
      config = app.get(ConfigService);
      Payment = app.get(getModelToken('Payment'));
      Order = app.get(getModelToken('Order'));
      Product = app.get(getModelToken('Product'));
      Planning = app.get(getModelToken('DecorationPlanning'));
      User = app.get(getModelToken('User'));
      Promo = app.get(getModelToken('PromoCode'));

      // KKiaPay simulé : `verify` renvoie la transaction connue à CHAQUE appel
      // (comme le vrai service), `refund` compte les remboursements réels.
      mock.method(payments as any, 'kkiaClient', () => ({
        verify: async (transactionId: string) => {
          const t = fakeTx.get(transactionId);
          if (!t) throw new Error('Transaction inconnue');
          return { ...t, transactionId };
        },
        refund: async () => {
          refundCalls++;
          await new Promise((r) => setTimeout(r, 50));
          return { ok: true };
        },
      }));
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

    // ─── 1. La faille : rejeu d'un transactionId ────────────────────
    describe('Rejeu de transactionId KKiaPay', () => {
      it(
        'une transaction réelle ne confirme qu’UNE seule commande (service, webhook, route HTTP)',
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
          const p1 = await payments.initiateKkiapay(
            uid,
            payDto({ orderId: String(o1._id), type: 'COMMANDE' }),
          );
          const p2 = await payments.initiateKkiapay(
            uid,
            payDto({ orderId: String(o2._id), type: 'COMMANDE' }),
          );
          fakeTx.set('T-REPLAY', { status: 'SUCCESS', amount: 1000 });

          // Le paiement légitime passe.
          await payments.verifyKkiapay(p1.paymentId, 'T-REPLAY', uid);
          assert.equal(await statusOf(Order, o1._id), 'CONFIRME');

          // L'attaque : même transaction sur une autre commande de même montant.
          await assert.rejects(
            payments.verifyKkiapay(p2.paymentId, 'T-REPLAY', uid),
            REPLAY,
          );
          assert.equal(await statusOf(Payment, p2.paymentId), 'ECHOUE');
          assert.equal(await statusOf(Order, o2._id), 'EN_ATTENTE');

          // Le webhook public ne permet pas de contourner.
          await payments.handleWebhook('T-REPLAY', p2.paymentId);
          assert.notEqual(await statusOf(Payment, p2.paymentId), 'CONFIRME');

          // Et par la vraie route HTTP, comme un attaquant le ferait.
          const o3 = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p3 = await payments.initiateKkiapay(
            uid,
            payDto({ orderId: String(o3._id), type: 'COMMANDE' }),
          );
          const token = jwt.sign(
            { sub: uid, role: 'CLIENT' },
            { secret: config.get<string>('JWT_SECRET'), expiresIn: '5m' },
          );
          const res = await request(app.getHttpServer())
            .post('/api/payments/kkiapay/verify')
            .set('Authorization', `Bearer ${token}`)
            .send({ paymentId: p3.paymentId, transactionId: 'T-REPLAY' });
          assert.equal(res.status, 400);
          assert.match(JSON.stringify(res.body), REPLAY);
          assert.equal(await statusOf(Order, o3._id), 'EN_ATTENTE');

          assert.equal(
            await Payment.countDocuments({
              transactionId: 'T-REPLAY',
              status: 'CONFIRME',
            }),
            1,
          );
        },
      );

      it(
        'rejeu STRICTEMENT simultané sur 5 commandes → une seule confirmation',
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
            const p = await payments.initiateKkiapay(
              uid,
              payDto({ orderId: String(o._id), type: 'COMMANDE' }),
            );
            ids.push(p.paymentId);
          }
          fakeTx.set('T-RACE', { status: 'SUCCESS', amount: 1000 });

          const results = await Promise.allSettled(
            ids.map((id) => payments.verifyKkiapay(id, 'T-RACE', uid)),
          );
          assert.equal(fulfilled(results), 1);
          assert.equal(
            await Payment.countDocuments({
              transactionId: 'T-RACE',
              status: 'CONFIRME',
            }),
            1,
          );
          // Cohérence paiement ↔ commande : exactement une commande confirmée,
          // et c'est celle du paiement confirmé ; les 4 autres restent intactes.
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
          fakeTx.set('T-CASH', { status: 'SUCCESS', amount: 1000 });
          await assert.rejects(
            payments.verifyKkiapay(cash.paymentId, 'T-CASH', uid),
            /ne se règle pas en ligne/,
          );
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
          const p = await payments.initiateKkiapay(
            uid,
            payDto({ orderId: String(o._id), type: 'COMMANDE' }),
          );
          fakeTx.set('T-ONLINE', { status: 'SUCCESS', amount: 1000 });
          await payments.verifyKkiapay(p.paymentId, 'T-ONLINE', uid);

          // Le client ne peut pas repayer (ni en ligne, ni en espèces).
          await assert.rejects(
            payments.initiateKkiapay(
              uid,
              payDto({ orderId: String(o._id), type: 'COMMANDE' }),
            ),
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
          const p = await payments.initiateKkiapay(
            uid,
            payDto({ planningId: String(planning._id), type: 'ACOMPTE' }),
          );
          fakeTx.set('T-PLAN-ONLINE', { status: 'SUCCESS', amount: 3000 });
          await payments.verifyKkiapay(p.paymentId, 'T-PLAN-ONLINE', uid);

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
          const p = await payments.initiateKkiapay(
            uid,
            payDto({ orderId: String(o._id), type: 'COMMANDE' }),
          );
          fakeTx.set('T-ROLLBACK', { status: 'SUCCESS', amount: 1000 });

          // Panne simulée APRÈS la confirmation du paiement, dans la transaction.
          // `t.mock` : retirée automatiquement à la fin du test, même s'il
          // échoue avant — elle ne peut pas contaminer les tests suivants.
          const spy = t.mock.method(orders, 'markPaidInTx', async () => {
            throw new Error('Panne simulée');
          });
          await assert.rejects(
            payments.verifyKkiapay(p.paymentId, 'T-ROLLBACK', uid),
            /Panne simulée/,
          );
          const afterFail = await Payment.findById(p.paymentId);
          assert.equal(afterFail!.status, 'EN_ATTENTE');
          assert.equal(afterFail!.transactionId, undefined);
          assert.equal(await statusOf(Order, o._id), 'EN_ATTENTE');

          // Panne passée : le même paiement se confirme normalement.
          spy.mock.restore();
          await payments.verifyKkiapay(p.paymentId, 'T-ROLLBACK', uid);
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
          const p = await payments.initiateKkiapay(
            uid,
            payDto({ planningId: String(planning._id), type: 'ACOMPTE' }),
          );
          assert.equal(p.amount, 3000);
          fakeTx.set('T-DEPOSIT', { status: 'SUCCESS', amount: 3000 });

          const results = await settle(6, () =>
            payments.verifyKkiapay(p.paymentId, 'T-DEPOSIT', uid),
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
        '3 remboursements simultanés → un seul remboursement KKiaPay réel',
        T,
        async () => {
          const u = await makeUser('refund');
          const uid = String(u._id);
          const prod = await makeBalloonProduct({ Rouge: 24 });
          const o = await orders.create(
            uid,
            orderDto(prod._id, [{ Rouge: 12 }]),
          );
          const p = await payments.initiateKkiapay(
            uid,
            payDto({ orderId: String(o._id), type: 'COMMANDE' }),
          );
          fakeTx.set('T-REFUND', { status: 'SUCCESS', amount: 1000 });
          await payments.verifyKkiapay(p.paymentId, 'T-REFUND', uid);

          refundCalls = 0;
          const results = await settle(3, () => payments.refund(p.paymentId));
          assert.equal(fulfilled(results), 1);
          assert.equal(refundCalls, 1);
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
