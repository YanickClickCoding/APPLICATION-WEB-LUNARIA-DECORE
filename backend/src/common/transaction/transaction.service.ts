import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { ClientSession, Connection } from 'mongoose';

/**
 * Transactions ACID MongoDB (multi-documents).
 *
 * Toute opération qui modifie PLUSIEURS documents liés (paiement + commande +
 * devis, code promo + commande + stock…) doit passer par `run()` : soit tout
 * est écrit, soit rien (rollback automatique si une étape lève une erreur).
 *
 * Concurrence : deux transactions qui modifient le même document entrent en
 * conflit d'écriture ; MongoDB en annule une (TransientTransactionError) et
 * Mongoose la rejoue automatiquement. C'est ce qui empêche, par exemple, de
 * confirmer deux fois le même paiement ou de compter deux fois un acompte.
 *
 * Règles pour la fonction passée à `run()` :
 *  - passer `session` à CHAQUE lecture/écriture (`{ session }` / `.session()`) ;
 *  - aucun effet de bord externe dedans (notification, socket, email, appel
 *    KKiaPay) : la fonction peut être rejouée. Les effets se font APRÈS le
 *    commit, à partir de la valeur renvoyée.
 *
 * Prérequis : un replica set (Atlas en est toujours un, même en M0). En
 * production, l'app refuse de démarrer sans. En développement, sur un mongod
 * standalone, `run()` exécute la fonction sans transaction (avec un
 * avertissement) pour ne pas bloquer le dev local.
 */
@Injectable()
export class TransactionService implements OnApplicationBootstrap {
  private readonly logger = new Logger(TransactionService.name);
  private supported?: boolean;
  private warned = false;

  constructor(@InjectConnection() private readonly connection: Connection) {}

  private get isProduction() {
    return process.env.NODE_ENV === 'production';
  }

  async onApplicationBootstrap() {
    const ok = await this.isSupported();
    if (ok) {
      this.logger.log(
        'Transactions ACID MongoDB actives (replica set détecté).',
      );
      return;
    }
    if (this.isProduction) {
      throw new Error(
        'MongoDB doit être un replica set en production : les transactions ACID ' +
          '(paiements, commandes, stock) sont obligatoires. Vérifiez MONGODB_URI.',
      );
    }
    this.warnStandalone();
  }

  /** Le serveur MongoDB accepte-t-il les transactions (replica set / mongos) ? */
  private async isSupported(): Promise<boolean> {
    if (this.supported !== undefined) return this.supported;
    try {
      const db = this.connection.db;
      if (!db) return false;
      const hello = await db.admin().command({ hello: 1 });
      this.supported = Boolean(hello.setName) || hello.msg === 'isdbgrid';
      return this.supported;
    } catch {
      // Pas de mise en cache : un échec ponctuel ne doit pas désactiver l'ACID.
      return false;
    }
  }

  private warnStandalone() {
    if (this.warned) return;
    this.warned = true;
    this.logger.warn(
      'MongoDB standalone détecté : transactions ACID DÉSACTIVÉES (dev uniquement). ' +
        'Les index uniques et mises à jour conditionnelles protègent toujours, ' +
        "mais l'atomicité multi-documents n'est garantie qu'avec un replica set.",
    );
  }

  /**
   * Exécute `work` dans une transaction ACID et renvoie sa valeur après commit.
   * Toute erreur levée par `work` annule l'ensemble des écritures.
   */
  async run<T>(
    work: (session: ClientSession | undefined) => Promise<T>,
  ): Promise<T> {
    if (!(await this.isSupported())) {
      if (this.isProduction) {
        throw new Error(
          'Transactions ACID indisponibles : opération refusée (replica set requis).',
        );
      }
      this.warnStandalone();
      return work(undefined);
    }
    return this.connection.transaction((session) => work(session));
  }
}

/** Erreur MongoDB « clé dupliquée » (violation d'un index unique). */
export function isDuplicateKeyError(
  err: unknown,
  field?: string,
): err is { code: number; keyPattern?: Record<string, unknown> } {
  const e = err as { code?: number; keyPattern?: Record<string, unknown> };
  if (e?.code !== 11000) return false;
  return field ? Boolean(e.keyPattern && field in e.keyPattern) : true;
}
