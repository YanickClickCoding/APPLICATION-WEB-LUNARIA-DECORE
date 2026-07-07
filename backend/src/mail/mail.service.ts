import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  welcomeEmail,
  paymentReceiptEmail,
  abandonedCartEmail,
  type PaymentReceiptData,
  type AbandonedCartData,
} from './mail.templates';

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

/**
 * Envoi d'emails transactionnels via l'API REST Brevo (appel HTTP direct avec
 * fetch — pas de SDK, pour éviter une dépendance instable).
 *
 * Pattern « dégradé gracieux » (comme UploadService avec Cloudinary) : si
 * BREVO_API_KEY est absente (dev local, ou pas encore configurée en prod),
 * le service NE PLANTE PAS — il journalise l'email au lieu de l'envoyer.
 * Le site continue de fonctionner ; on branche la vraie clé quand elle est prête.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly apiKey?: string;
  private readonly senderEmail: string;
  private readonly senderName: string;
  private readonly enabled: boolean;

  constructor(private readonly config: ConfigService) {
    const apiKey = this.config.get<string>('BREVO_API_KEY');
    // Expéditeur : par défaut l'adresse de contact LUNARIA tant qu'on n'a pas
    // branché un domaine dédié (@lunariadeco.com). Surchargeable par env.
    this.senderEmail =
      this.config.get<string>('MAIL_FROM_EMAIL') || 'lunariadecorzone@gmail.com';
    this.senderName =
      this.config.get<string>('MAIL_FROM_NAME') || 'LUNARIA Décoration';

    // Interrupteur maître : AUCUN email n'est envoyé tant que MAIL_ENABLED n'est
    // pas explicitement mis à "true", même si une clé Brevo est présente.
    // Les fonctionnalités (bienvenue, reçu, panier abandonné) sont donc en place
    // mais DÉSACTIVÉES par défaut ; on les activera plus tard en réglant l'env.
    const mailEnabled =
      String(this.config.get<string>('MAIL_ENABLED') ?? '').toLowerCase() ===
      'true';
    const hasKey = !!apiKey && apiKey.trim().length > 0;

    this.enabled = mailEnabled && hasKey;
    this.apiKey = this.enabled ? apiKey : undefined;

    if (this.enabled) {
      this.logger.log('MailService ACTIF (MAIL_ENABLED=true + Brevo configuré).');
    } else if (!mailEnabled) {
      this.logger.warn(
        'MailService DÉSACTIVÉ (MAIL_ENABLED != true) : emails journalisés, pas envoyés.',
      );
    } else {
      this.logger.warn(
        'BREVO_API_KEY absente : emails journalisés, pas envoyés.',
      );
    }
  }

  /** Indique si l'envoi réel est actif (utilisé pour couper le job cron). */
  isEnabled(): boolean {
    return this.enabled;
  }

  /** Envoi bas niveau. Ne lève jamais : un email raté ne doit pas casser un paiement. */
  private async send(
    to: string,
    subject: string,
    html: string,
  ): Promise<void> {
    if (!to) return;
    if (!this.enabled || !this.apiKey) {
      this.logger.log(`[EMAIL SIMULÉ] à=${to} · sujet="${subject}"`);
      return;
    }
    try {
      const res = await fetch(BREVO_ENDPOINT, {
        method: 'POST',
        headers: {
          'api-key': this.apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { email: this.senderEmail, name: this.senderName },
          to: [{ email: to }],
          subject,
          htmlContent: html,
        }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        this.logger.error(
          `Brevo a refusé l'email à ${to} (HTTP ${res.status}) : ${detail}`,
        );
        return;
      }
      this.logger.log(`Email envoyé à ${to} · "${subject}"`);
    } catch (err) {
      // On journalise mais on n'interrompt jamais le flux appelant.
      this.logger.error(
        `Échec envoi email à ${to} · "${subject}" : ${(err as Error).message}`,
      );
    }
  }

  // ─── Emails métier ────────────────────────────────────────────────

  /** Bienvenue / confirmation à l'inscription (non bloquant : simple accueil). */
  async sendWelcome(to: string, firstName?: string): Promise<void> {
    const { subject, html } = welcomeEmail(firstName);
    await this.send(to, subject, html);
  }

  /** Reçu après un paiement validé. */
  async sendPaymentReceipt(
    to: string,
    data: PaymentReceiptData,
  ): Promise<void> {
    const { subject, html } = paymentReceiptEmail(data);
    await this.send(to, subject, html);
  }

  /** Relance panier abandonné. */
  async sendAbandonedCart(
    to: string,
    data: AbandonedCartData,
  ): Promise<void> {
    const { subject, html } = abandonedCartEmail(data);
    await this.send(to, subject, html);
  }
}
