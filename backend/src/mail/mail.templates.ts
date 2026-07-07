/**
 * Templates HTML des emails LUNARIA. HTML inline (compatibilité clients mail :
 * pas de <style> externe, styles en attributs). Palette framboise/or de la marque.
 */

const SITE_URL = 'https://www.lunariadeco.com';
const BRAND = 'LUNARIA Décoration';
const RASPBERRY = '#c0286f';
const INK = '#2b2233';
const MUTED = '#6c6c7e';

const fmt = (n: number) => n.toLocaleString('fr-FR');

/** Coque commune : en-tête marque + contenu + pied de page. */
function layout(inner: string): string {
  return `
  <div style="margin:0;padding:0;background:#f6f1ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="max-width:560px;margin:0 auto;padding:24px 16px;">
      <div style="text-align:center;padding:8px 0 20px;">
        <a href="${SITE_URL}" style="text-decoration:none;color:${RASPBERRY};font-size:22px;font-weight:800;letter-spacing:.5px;">LUNARIA</a>
        <div style="color:${MUTED};font-size:12px;margin-top:2px;">Décoration · Cotonou, Bénin</div>
      </div>
      <div style="background:#ffffff;border-radius:16px;padding:28px 26px;box-shadow:0 2px 12px rgba(0,0,0,.05);">
        ${inner}
      </div>
      <div style="text-align:center;color:${MUTED};font-size:12px;line-height:1.6;padding:18px 8px 6px;">
        ${BRAND} — Vèdoko, Cotonou, Bénin<br/>
        WhatsApp : +229 55 87 07 07 · <a href="${SITE_URL}" style="color:${MUTED};">www.lunariadeco.com</a>
      </div>
    </div>
  </div>`;
}

function button(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;background:${RASPBERRY};color:#ffffff;text-decoration:none;padding:13px 26px;border-radius:999px;font-weight:700;font-size:15px;">${label}</a>`;
}

// ─── 1. Bienvenue / confirmation d'inscription ──────────────────────
export function welcomeEmail(firstName?: string): {
  subject: string;
  html: string;
} {
  const hello = firstName ? `Bonjour ${firstName},` : 'Bonjour,';
  return {
    subject: 'Bienvenue chez LUNARIA Décoration ✨',
    html: layout(`
      <h1 style="color:${INK};font-size:20px;margin:0 0 14px;">${hello}</h1>
      <p style="color:${MUTED};font-size:15px;line-height:1.7;margin:0 0 18px;">
        Votre compte LUNARIA a bien été créé. Vous pouvez dès maintenant parcourir
        nos décorations, commander, et planifier votre événement — mariages,
        anniversaires, baby showers et bien plus.
      </p>
      <p style="text-align:center;margin:24px 0 8px;">${button(`${SITE_URL}/catalogue`, 'Explorer la boutique')}</p>
      <p style="color:${MUTED};font-size:13px;line-height:1.6;margin:18px 0 0;">
        Une question ? Écrivez-nous sur WhatsApp au +229 55 87 07 07.
      </p>
    `),
  };
}

// ─── 2. Reçu de paiement ────────────────────────────────────────────
export interface PaymentReceiptData {
  firstName?: string;
  orderNumber: string;
  amount: number; // en FCFA
  items?: { name: string; quantity: number; price: number }[];
}

export function paymentReceiptEmail(data: PaymentReceiptData): {
  subject: string;
  html: string;
} {
  const hello = data.firstName ? `Bonjour ${data.firstName},` : 'Bonjour,';
  const rows = (data.items ?? [])
    .map(
      (it) => `
      <tr>
        <td style="padding:8px 0;color:${INK};font-size:14px;">${it.name} × ${it.quantity}</td>
        <td style="padding:8px 0;color:${INK};font-size:14px;text-align:right;">${fmt(it.price * it.quantity)} F</td>
      </tr>`,
    )
    .join('');

  return {
    subject: `Reçu de paiement — commande ${data.orderNumber}`,
    html: layout(`
      <h1 style="color:${INK};font-size:20px;margin:0 0 6px;">Paiement confirmé ✅</h1>
      <p style="color:${MUTED};font-size:15px;line-height:1.7;margin:0 0 18px;">
        ${hello} merci pour votre confiance. Voici le reçu de votre commande
        <strong>${data.orderNumber}</strong>.
      </p>
      ${
        rows
          ? `<table style="width:100%;border-collapse:collapse;border-top:1px solid #eee;border-bottom:1px solid #eee;margin:0 0 14px;">${rows}</table>`
          : ''
      }
      <p style="color:${INK};font-size:17px;font-weight:800;margin:0 0 20px;text-align:right;">
        Total payé : ${fmt(data.amount)} FCFA
      </p>
      <p style="text-align:center;margin:8px 0;">${button(`${SITE_URL}/compte/commandes`, 'Voir ma commande')}</p>
    `),
  };
}

// ─── 3. Panier abandonné (relance) ──────────────────────────────────
export interface AbandonedCartData {
  firstName?: string;
  items?: { name: string; quantity: number; price: number }[];
  promoCode?: string;
}

export function abandonedCartEmail(data: AbandonedCartData): {
  subject: string;
  html: string;
} {
  const hello = data.firstName ? `Bonjour ${data.firstName},` : 'Bonjour,';
  const rows = (data.items ?? [])
    .map(
      (it) => `
      <tr>
        <td style="padding:8px 0;color:${INK};font-size:14px;">${it.name} × ${it.quantity}</td>
        <td style="padding:8px 0;color:${INK};font-size:14px;text-align:right;">${fmt(it.price * it.quantity)} F</td>
      </tr>`,
    )
    .join('');

  const promo = data.promoCode
    ? `<p style="background:#fff4f9;border:1px dashed ${RASPBERRY};border-radius:10px;padding:12px;text-align:center;color:${RASPBERRY};font-size:14px;margin:0 0 18px;">
         Profitez de <strong>${data.promoCode}</strong> pour finaliser votre commande.
       </p>`
    : '';

  return {
    subject: 'Vous avez oublié quelque chose 🌸',
    html: layout(`
      <h1 style="color:${INK};font-size:20px;margin:0 0 12px;">${hello}</h1>
      <p style="color:${MUTED};font-size:15px;line-height:1.7;margin:0 0 16px;">
        Votre panier vous attend toujours chez LUNARIA. Reprenez là où vous
        vous êtes arrêté(e) — nos décorations partent vite !
      </p>
      ${
        rows
          ? `<table style="width:100%;border-collapse:collapse;border-top:1px solid #eee;border-bottom:1px solid #eee;margin:0 0 16px;">${rows}</table>`
          : ''
      }
      ${promo}
      <p style="text-align:center;margin:8px 0;">${button(`${SITE_URL}/panier`, 'Finaliser ma commande')}</p>
    `),
  };
}
