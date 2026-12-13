import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Client HTTP minimal de l'API SasPay (https://docs.saspay.me).
 *
 * - L'environnement est choisi par l'URL de base, PAS par le préfixe de la
 *   clé (sk_test_ / sk_live_ ne sont que des étiquettes) : SASPAY_SANDBOX
 *   pilote donc l'URL, et on refuse une clé dont le préfixe contredit
 *   l'environnement (garde-fou contre un vrai débit en « test »).
 * - Seule la clé secrète existe : elle ne quitte JAMAIS le serveur.
 */

/** Réseaux Mobile Money acceptés (Bénin uniquement, décision LUNARIA). */
export const SASPAY_NETWORKS = ['mtn_bj', 'moov_bj', 'celtiis_bj'] as const;
export type SaspayNetwork = (typeof SASPAY_NETWORKS)[number];

export const NETWORK_LABELS: Record<SaspayNetwork, string> = {
  mtn_bj: 'MTN MoMo',
  moov_bj: 'Moov Money',
  celtiis_bj: 'Celtiis Cash',
};

export type SaspayStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';

export interface SaspayTransaction {
  id: string;
  status: string; // SaspayStatus attendu, mais SasPay peut en ajouter
  amount?: string;
  net_amount?: string;
  charged?: string;
  currency?: string;
  network?: string;
  external_reference?: string;
  message?: string;
  [k: string]: unknown;
}

export interface SoftpayResult {
  id: string;
  status: string;
  checkout_url?: string;
  message?: string;
}

/** Erreur renvoyée par SasPay, avec un message affichable au client. */
export class SaspayError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

const LIVE_URL = 'https://api.saspay.me/api/v1';
const SANDBOX_URL = 'https://sandbox-api.saspay.me/api/v1';
const TIMEOUT_MS = 20_000;
/** Tolérance d'horodatage des webhooks (doc SasPay : 5 minutes). */
const WEBHOOK_TOLERANCE_S = 300;

@Injectable()
export class SaspayClient {
  private readonly log = new Logger('SasPay');

  constructor(private config: ConfigService) {}

  get sandbox(): boolean {
    return this.config.get('SASPAY_SANDBOX', 'true') !== 'false';
  }

  get configured(): boolean {
    return !!this.config.get<string>('SASPAY_SECRET_KEY');
  }

  private baseUrl() {
    // SASPAY_API_URL : faux serveur SasPay pour les tests locaux uniquement
    // (jamais en production : refusé si NODE_ENV=production).
    const override = this.config.get<string>('SASPAY_API_URL');
    if (override && this.config.get('NODE_ENV') !== 'production')
      return override.replace(/\/$/, '');
    return this.sandbox ? SANDBOX_URL : LIVE_URL;
  }

  private secretKey(): string {
    const key = this.config.get<string>('SASPAY_SECRET_KEY');
    if (!key)
      throw new SaspayError(
        'Le paiement en ligne est momentanément indisponible.',
        503,
        'not_configured',
      );
    // Préfixe incohérent avec l'environnement : on bloque plutôt que de
    // risquer un vrai débit avec une configuration de test (ou l'inverse).
    if (this.sandbox && key.startsWith('sk_live_'))
      throw new SaspayError(
        'Configuration de paiement incohérente (clé live en sandbox).',
        503,
        'env_mismatch',
      );
    if (!this.sandbox && key.startsWith('sk_test_'))
      throw new SaspayError(
        'Configuration de paiement incohérente (clé de test en production).',
        503,
        'env_mismatch',
      );
    return key;
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl()}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.secretKey()}`,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });
    } catch (err) {
      if (err instanceof SaspayError) throw err;
      this.log.warn(
        `${method} ${path} injoignable : ${(err as Error).message}`,
      );
      throw new SaspayError(
        'Le service de paiement ne répond pas. Réessayez dans un instant.',
        503,
        'unreachable',
      );
    } finally {
      clearTimeout(timer);
    }

    const json = (await res.json().catch(() => null)) as {
      success?: boolean;
      data?: T;
      error?: { message?: string; code?: string } | Record<string, string[]>;
    } | null;

    if (!res.ok || !json || json.success === false) {
      const e = json?.error;
      let message = 'Le paiement a été refusé par le service de paiement.';
      let code: string | undefined;
      if (e && typeof e === 'object' && 'message' in e && e.message) {
        message = String(e.message);
        code = (e as { code?: string }).code;
      } else if (e && typeof e === 'object') {
        // Erreurs de validation : { champ: [messages] }
        const first = Object.values(e as Record<string, string[]>)[0];
        if (Array.isArray(first) && first[0]) message = String(first[0]);
        code = 'validation';
      }
      this.log.warn(
        `${method} ${path} → ${res.status} ${code ?? ''} ${message}`,
      );
      throw new SaspayError(message, res.status, code);
    }
    return json.data as T;
  }

  /**
   * Lance une collecte Mobile Money : le client reçoit une demande de
   * paiement sur son téléphone (ou, pour certains réseaux, une URL de
   * paiement à ouvrir). La clé d'idempotence évite un double débit si la
   * requête est rejouée après une coupure réseau.
   */
  softpay(
    input: {
      amount: number;
      network: SaspayNetwork;
      phone: string;
      description: string;
      customer: { email?: string; first_name?: string; last_name?: string };
      returnUrl?: string;
    },
    idempotencyKey: string,
  ): Promise<SoftpayResult> {
    return this.request<SoftpayResult>(
      'POST',
      '/payments/softpay/',
      {
        amount: input.amount.toFixed(2),
        currency: 'XOF',
        country: 'BJ',
        network: input.network,
        description: input.description,
        customer: {
          ...input.customer,
          phone: input.phone,
        },
        ...(input.returnUrl ? { return_url: input.returnUrl } : {}),
      },
      { 'Idempotency-Key': idempotencyKey },
    );
  }

  /** Statut réel d'une transaction (SasPay re-interroge l'opérateur si PENDING). */
  verify(transactionId: string): Promise<SaspayTransaction> {
    return this.request<SaspayTransaction>(
      'GET',
      `/payments/${encodeURIComponent(transactionId)}/verify/`,
    );
  }

  /**
   * Vérifie la signature d'un webhook : HMAC-SHA256 hexadécimal de
   * « {timestamp}.{corps brut} » avec le secret de signature, et horodatage
   * à moins de 5 minutes (anti-rejeu). Le corps doit être l'octet près reçu.
   */
  verifyWebhook(
    rawBody: Buffer | undefined,
    signature: string | undefined,
    timestamp: string | undefined,
  ): boolean {
    // Chaque refus est journalisé avec sa raison (jamais le secret ni la
    // signature) : sans ça, un secret mal recopié sur Railway ne se voit que
    // lorsque SasPay désactive le webhook.
    const reject = (reason: string) => {
      this.log.warn(`Webhook refusé : ${reason}`);
      return false;
    };
    const secret = this.config.get<string>('SASPAY_WEBHOOK_SECRET')?.trim();
    if (!secret) return reject('SASPAY_WEBHOOK_SECRET absent sur le serveur');
    if (!rawBody) return reject('corps brut indisponible');
    if (!signature || !timestamp)
      return reject(
        'en-têtes X-Webhook-Signature / X-Webhook-Timestamp manquants',
      );
    const ts = Number(timestamp);
    if (!Number.isFinite(ts)) return reject('horodatage illisible');
    const skew = Math.abs(Date.now() / 1000 - ts);
    if (skew > WEBHOOK_TOLERANCE_S)
      return reject(`horodatage trop ancien ou décalé (${Math.round(skew)} s)`);
    const expected = createHmac('sha256', secret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature.trim().toLowerCase(), 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b))
      return reject(
        'signature différente : le secret sur Railway ne correspond pas à celui du webhook SasPay',
      );
    return true;
  }
}
