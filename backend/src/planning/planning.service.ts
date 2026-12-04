import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  DecorationPlanning,
  PlanningDocument,
} from '../common/schemas/planning.schema';
import { User, UserDocument } from '../common/schemas/user.schema';
import { Payment, PaymentDocument } from '../common/schemas/payment.schema';
import { refMatch } from '../common/ref-match';
import { NotificationsService } from '../notifications/notifications.service';
import { MessagingGateway } from '../messaging/messaging.gateway';
import { CreatePlanningDto } from './dto/create-planning.dto';

@Injectable()
export class PlanningService {
  constructor(
    @InjectModel(DecorationPlanning.name)
    private planningModel: Model<PlanningDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Payment.name) private paymentModel: Model<PaymentDocument>,
    private notifications: NotificationsService,
    private gateway: MessagingGateway,
  ) {}

  async create(userId: string, data: CreatePlanningDto) {
    const planningNumber = `PLAN-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
    // Champs copiés explicitement : le client ne peut pas injecter status,
    // quote (devis), assignedTo… — seuls les champs de sa demande passent.
    const planning = await this.planningModel.create({
      eventType: data.eventType,
      eventDate: new Date(data.eventDate),
      eventLocation: data.eventLocation,
      guestCount: data.guestCount,
      budgetMin: data.budgetMin,
      budgetMax: data.budgetMax,
      inspirations: data.inspirations,
      description: data.description,
      service: data.service,
      client: userId,
      planningNumber,
      statusHistory: [{ status: 'EN_ATTENTE', date: new Date() }],
    });

    // Notifie les admins : nouvelle demande de planification / devis.
    const eventType = data.eventType;
    this.notifications
      .createForAdmins({
        type: 'NOUVELLE_PLANIFICATION',
        title: 'Nouvelle demande de planification',
        body: `${planningNumber}${eventType ? ` · ${eventType}` : ''}`,
        link: '/admin/planification',
        data: { planningId: String(planning._id), planningNumber },
        dedupeKey: `planning-new:${String(planning._id)}`,
      })
      .catch(() => {});

    return planning;
  }

  /**
   * Modification par le client de sa propre demande. Autorisée tant qu'AUCUN
   * acompte n'a été réglé (`paidAmount === 0`) et que l'événement n'est ni en
   * cours, ni terminé, ni annulé. On réutilise le `CreatePlanningDto` : seuls les
   * champs de la demande sont acceptés — jamais status/quote/assignedTo (mêmes
   * garde-fous que la création).
   *
   * Conséquence métier : si un devis avait déjà été proposé/accepté, modifier la
   * demande le rend caduc → on REMET l'événement à `EN_ATTENTE` et on efface le
   * devis, pour que l'admin re-chiffre sur la base de la demande à jour (on évite
   * un devis « accepté » qui ne correspond plus). Une fois un acompte payé, la
   * date est réservée : la demande est verrouillée (passer par la discussion).
   */
  async updateByClient(id: string, userId: string, data: CreatePlanningDto) {
    const planning = await this.planningModel.findById(id);
    if (!planning) throw new NotFoundException('Planification introuvable');
    if (String(planning.client) !== userId) throw new ForbiddenException();
    if ((Number(planning.paidAmount) || 0) > 0)
      throw new BadRequestException(
        'Un acompte a déjà été réglé : la demande est verrouillée. Utilisez la discussion pour tout ajustement.',
      );
    if (['EN_COURS', 'TERMINE', 'ANNULE'].includes(planning.status))
      throw new BadRequestException(
        'Cet événement ne peut plus être modifié à ce stade. Utilisez la discussion.',
      );

    // Un devis existait (envoyé/accepté/refusé) → il ne correspond plus à la
    // demande modifiée : on l'efface et on repart à EN_ATTENTE pour re-chiffrage.
    const hadQuote = !!planning.quote || planning.status !== 'EN_ATTENTE';

    // Copie explicite des seuls champs de la demande (anti-injection). Les
    // champs optionnels sont typés « requis » dans le schéma mais restent
    // optionnels à l'exécution (comme à la création) → cast `as never`.
    planning.eventType = data.eventType;
    planning.eventDate = new Date(data.eventDate);
    planning.eventLocation = data.eventLocation as never;
    planning.guestCount = data.guestCount as never;
    planning.budgetMin = data.budgetMin as never;
    planning.budgetMax = data.budgetMax as never;
    planning.inspirations = data.inspirations as never;
    planning.description = data.description as never;
    if (data.service) planning.service = data.service as never;

    if (hadQuote) {
      planning.quote = undefined as never;
      planning.status = 'EN_ATTENTE';
    }
    planning.statusHistory.push({
      status: 'EN_ATTENTE',
      date: new Date(),
      note: hadQuote
        ? 'Demande modifiée par le client — devis à refaire'
        : 'Demande modifiée par le client',
    });
    const saved = await planning.save();

    // Temps réel : le client voit son suivi repartir à « En attente » ; l'admin
    // voit la demande revenir « à chiffrer ».
    this.emitStatus(saved);

    // Prévient les admins que la demande a été mise à jour / renvoyée.
    this.notifications
      .createForAdmins({
        type: 'PLANIFICATION_MAJ',
        title: hadQuote
          ? 'Demande modifiée — devis à refaire'
          : 'Demande de planification modifiée',
        body: `${saved.planningNumber}${saved.eventType ? ` · ${saved.eventType}` : ''}`,
        link: '/admin/planification',
        data: {
          planningId: String(saved._id),
          planningNumber: saved.planningNumber,
        },
        dedupeKey: `planning-edited:${String(saved._id)}:${Date.now()}`,
      })
      .catch(() => {});
    return saved;
  }

  async findByClient(userId: string, page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const total = await this.planningModel.countDocuments({ client: userId });
    const data = await this.planningModel
      .find({ client: userId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('service', 'name images basePrice')
      .exec();
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findAll(page = 1, limit = 20, status?: string, search?: string) {
    const query: Record<string, unknown> = status ? { status } : {};

    // Recherche serveur (sur TOUTE la base, pas seulement la page affichée) :
    // n° de planning, type d'événement, ou nom/prénom du client.
    const q = (search ?? '').trim();
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      // Le client est une référence → on trouve d'abord les clients dont le nom
      // matche, puis on cherche les plannings de ces clients OU dont le n°/type
      // matche directement.
      const clients = await this.userModel
        .find({ $or: [{ firstName: rx }, { lastName: rx }] })
        .select('_id');
      const clientIds = clients.map((c) => c._id);
      query.$or = [
        { planningNumber: rx },
        { eventType: rx },
        ...(clientIds.length ? [{ client: { $in: clientIds } }] : []),
      ];
    }

    const skip = (page - 1) * limit;
    const total = await this.planningModel.countDocuments(query);
    const data = await this.planningModel
      .find(query)
      // Demandes les plus RÉCENTES en premier (date de création décroissante) :
      // les nouvelles demandes « à chiffrer » apparaissent en haut de liste.
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('client', 'firstName lastName phone')
      .populate('service', 'name')
      .exec();
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findById(id: string, userId?: string) {
    const planning = await this.planningModel
      .findById(id)
      .populate('client', 'firstName lastName phone email')
      .populate('service');
    if (!planning) throw new NotFoundException('Planification introuvable');
    if (userId && String(planning.client['_id']) !== userId)
      throw new ForbiddenException();
    return planning;
  }

  async getAvailableSlots(date?: string) {
    // Retourne les créneaux disponibles (logique simplifiée)
    const slots = [
      '08:00 - 10:00',
      '10:00 - 12:00',
      '14:00 - 16:00',
      '16:00 - 18:00',
      '18:00 - 20:00',
    ];
    if (!date) return { slots };

    const taken = await this.planningModel
      .find({
        $or: [
          { 'visitSlot.date': new Date(date) },
          { 'installationSlot.date': new Date(date) },
        ],
      })
      .select('visitSlot installationSlot');

    const takenSlots = taken
      .flatMap((p) => [p.visitSlot?.timeSlot, p.installationSlot?.timeSlot])
      .filter(Boolean);

    return { slots: slots.filter((s) => !takenSlots.includes(s)), date };
  }

  async sendQuote(
    id: string,
    quoteData: { amount: number; description: string; validDays?: number },
  ) {
    const planning = await this.planningModel.findById(id);
    if (!planning) throw new NotFoundException();

    const validUntil = new Date();
    validUntil.setDate(validUntil.getDate() + (quoteData.validDays ?? 5));

    planning.quote = {
      ...quoteData,
      validUntil,
      sentAt: new Date(),
      respondedAt: undefined,
    };
    planning.status = 'DEVIS_ENVOYE';
    planning.statusHistory.push({
      status: 'DEVIS_ENVOYE',
      date: new Date(),
    });
    const saved = await planning.save();
    // Devis proposé par l'admin → le client le voit en temps réel (sans refresh)
    // + notification cloche « Devis reçu ».
    this.emitStatus(saved);
    this.notifyClient(
      saved,
      'Devis reçu',
      `${saved.planningNumber} · ${(quoteData.amount ?? 0).toLocaleString('fr-FR')} F`,
      'DEVIS_RECU',
    );
    return saved;
  }

  async respondToQuote(id: string, userId: string, accept: boolean) {
    const planning = await this.planningModel.findById(id);
    if (!planning) throw new NotFoundException();
    if (String(planning.client) !== userId) throw new ForbiddenException();
    if (planning.status !== 'DEVIS_ENVOYE')
      throw new BadRequestException('Aucun devis en attente');

    const newStatus = accept ? 'DEVIS_ACCEPTE' : 'DEVIS_REFUSE';
    planning.status = newStatus;
    if (planning.quote) planning.quote.respondedAt = new Date();
    planning.statusHistory.push({
      status: newStatus,
      date: new Date(),
    });
    const saved = await planning.save();
    this.emitStatus(saved);
    // Notifie les admins (cloche) que le client a répondu au devis.
    this.notifications
      .createForAdmins({
        type: 'PLANIFICATION_MAJ',
        title: accept ? 'Devis accepté' : 'Devis refusé',
        body: `${saved.planningNumber} · ${saved.eventType ?? ''}`.trim(),
        link: '/admin/planification',
        data: {
          planningId: String(saved._id),
          planningNumber: saved.planningNumber,
        },
        dedupeKey: `planning-response:${String(saved._id)}`,
      })
      .catch(() => {});
    return saved;
  }

  async updateStatus(id: string, status: string, note?: string) {
    const planning = await this.planningModel.findById(id);
    if (!planning) throw new NotFoundException();

    // Pas de TERMINÉ sans paiement confirmé (acompte cash encaissé OU en ligne).
    if (status === 'TERMINE') {
      // refMatch : l'acompte payé en ligne référence le devis en chaîne,
      // l'encaissement admin en ObjectId → on cherche les deux formes.
      const paid = await this.paymentModel.exists({
        planning: refMatch(planning._id),
        status: 'CONFIRME',
      });
      if (!paid) {
        throw new BadRequestException(
          "Paiement non confirmé : encaissez le paiement (scan du QR en boutique pour les espèces) avant de marquer l'événement terminé.",
        );
      }
    }

    planning.status = status;
    planning.statusHistory.push({ status, date: new Date(), note });
    const saved = await planning.save();
    // Tout changement de statut (confirmé, en cours, installation…) est poussé
    // au client en temps réel, comme le suivi de commande.
    this.emitStatus(saved);
    this.notifyClient(saved, 'Événement mis à jour', saved.planningNumber);
    return saved;
  }

  /**
   * Émission socket temps réel du statut. On prévient le client propriétaire ET
   * les admins : quand le client accepte un devis, l'admin voit son détail se
   * mettre à jour en direct (bouton « Modifier le devis » → « Confirmer le projet »).
   */
  private emitStatus(planning: PlanningDocument) {
    const payload = {
      planningId: String(planning._id),
      status: planning.status,
      planningNumber: planning.planningNumber,
    };
    this.gateway.notifyPlanningStatus(String(planning.client), payload);
    this.gateway.notifyAdmins('planning_status', payload);
  }

  /** Notification métier (cloche) au client, best-effort. */
  private notifyClient(
    planning: PlanningDocument,
    title: string,
    body: string,
    type = 'PLANIFICATION_MAJ',
  ) {
    this.notifications
      .createForUser(String(planning.client), {
        type,
        title,
        body,
        link: `/compte/planification/${String(planning._id)}`,
        data: {
          planningId: String(planning._id),
          planningNumber: planning.planningNumber,
        },
        dedupeKey: `planning-status:${String(planning._id)}`,
      })
      .catch(() => {});
  }
}
