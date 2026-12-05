import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import { refMatch } from '../common/ref-match';
import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import { authenticator } from 'otplib';
import * as QRCode from 'qrcode';
import { User, UserDocument } from '../common/schemas/user.schema';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import {
  GuestCheckoutDto,
  CompleteGuestDto,
  GoogleAuthDto,
} from './dto/guest.dto';
import { AdminEventsService } from '../notifications/admin-events.service';
import { MailService } from '../mail/mail.service';

const TOTP_ISSUER = 'LUNARIA';

/**
 * Hash bcrypt factice, calculé une fois. Sert à effectuer une comparaison
 * bcrypt même quand aucun compte ne correspond, pour que le temps de réponse
 * du login ne révèle pas si un email/téléphone existe (anti-énumération par
 * timing).
 */
const DUMMY_HASH = bcrypt.hashSync('anti-timing-enumeration-placeholder', 10);

@Injectable()
export class AuthService {
  // Client Google créé à la première connexion Google (GOOGLE_CLIENT_ID requis).
  private googleClient?: OAuth2Client;

  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private jwtService: JwtService,
    private config: ConfigService,
    // Service léger (sans socket ni cycle) pour notifier les admins.
    private adminEvents: AdminEventsService,
    private mail: MailService,
  ) {}

  /** Normalise un email pour le rendre insensible à la casse/espaces. */
  private normalizeEmail(email?: string) {
    return email?.trim().toLowerCase();
  }

  async register(dto: RegisterDto) {
    const email = this.normalizeEmail(dto.email);
    // Les comptes invités ne réservent pas leur numéro : un client qui a
    // commandé sans compte peut ensuite s'inscrire avec le même téléphone.
    const exists = await this.userModel.findOne({
      $or: [
        ...(email ? [{ email }] : []),
        { phone: dto.phone, isGuest: { $ne: true } },
      ],
    });
    if (exists) throw new ConflictException('Email ou téléphone déjà utilisé');

    const hashed = await bcrypt.hash(dto.password, 10);
    const user = await this.userModel.create({
      ...dto,
      ...(email ? { email } : {}),
      password: hashed,
      isVerified: true,
    });

    // Notifie les admins : nouveau client inscrit.
    this.adminEvents
      .notifyAdmins({
        type: 'NOUVEAU_CLIENT',
        title: 'Nouveau client',
        body: `${dto.firstName} ${dto.lastName} vient de s'inscrire.`,
        link: '/admin/clients',
        data: { userId: String(user._id) },
      })
      .catch(() => {});

    // Email de bienvenue (non bloquant : un échec d'envoi ne doit pas rater l'inscription).
    if (email) {
      this.mail.sendWelcome(email, dto.firstName).catch(() => {});
    }

    // Compte actif immédiatement ; la sécurisation se fait via la double
    // authentification (Google Authenticator), proposée juste après l'inscription.
    return this.buildResponse(user);
  }

  async login(dto: LoginDto) {
    const email = this.normalizeEmail(dto.email);
    // Connexion par téléphone : uniquement parmi les comptes complets (un
    // invité n'a pas de mot de passe, et plusieurs peuvent partager un numéro).
    const filter = email
      ? { email }
      : { phone: dto.phone, isGuest: { $ne: true } };
    const user = await this.userModel.findOne(filter);

    // On compare TOUJOURS un mot de passe (contre un hash factice si le compte
    // n'existe pas) : temps de réponse constant → pas d'énumération par timing.
    const valid = await bcrypt.compare(
      dto.password,
      user?.password ?? DUMMY_HASH,
    );

    // Message identique « compte inexistant » et « mauvais mot de passe » : un
    // attaquant sans le bon mot de passe ne peut pas distinguer les deux cas.
    if (!user || !valid)
      throw new UnauthorizedException('Identifiants incorrects');

    // « Compte désactivé » n'est révélé qu'APRÈS validation du mot de passe
    // (donc uniquement au véritable propriétaire du compte).
    if (!user.isActive) throw new UnauthorizedException('Compte désactivé');

    if (user.twoFactorEnabled) {
      if (!dto.twoFactorCode) {
        return { requiresTwoFactor: true };
      }
      const validCode = authenticator.check(
        dto.twoFactorCode,
        user.twoFactorSecret,
      );
      if (!validCode)
        throw new UnauthorizedException("Code d'authentification invalide");
    }

    return this.buildResponse(user);
  }

  /**
   * Commande sans compte : crée un compte INVITÉ (nom + téléphone) et ouvre sa
   * session, pour que tout le parcours existant (commande, paiement, suivi,
   * webhook) fonctionne sans changement, avec les mêmes contrôles de propriété.
   *
   * Sécurité : on ne « reconnecte » JAMAIS à un compte existant sur la seule
   * base d'un numéro (non vérifié) — sinon n'importe qui tapant le numéro d'un
   * client verrait ses commandes et son adresse. Si un compte complet porte ce
   * numéro, on demande de se connecter ; sinon on crée un NOUVEL invité.
   */
  async guestCheckout(dto: GuestCheckoutDto) {
    const phone = dto.phone.trim();
    const account = await this.userModel.exists({
      phone,
      isGuest: { $ne: true },
    });
    if (account)
      throw new ConflictException(
        'Un compte existe déjà avec ce numéro. Connectez-vous pour commander.',
      );

    const user = await this.userModel.create({
      firstName: dto.firstName?.trim() || 'Client',
      lastName: dto.lastName?.trim() ?? '',
      phone,
      isGuest: true,
      isVerified: false,
    });

    const who = dto.firstName?.trim()
      ? `${user.firstName} ${user.lastName}`.trim()
      : `Le ${phone}`;
    this.adminEvents
      .notifyAdmins({
        type: 'NOUVEAU_CLIENT',
        title: 'Nouveau client (sans compte)',
        body: `${who} commande sans créer de compte.`,
        link: '/admin/clients',
        data: { userId: String(user._id) },
      })
      .catch(() => {});

    return this.buildResponse(user);
  }

  googleClientId(): string | null {
    return this.config.get<string>('GOOGLE_CLIENT_ID') || null;
  }

  /** Vérifie le jeton d'identité Google (signature, audience, expiration). */
  private async verifyGoogle(credential: string): Promise<TokenPayload> {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    if (!clientId)
      throw new ServiceUnavailableException(
        'La connexion Google n’est pas encore disponible.',
      );
    this.googleClient ??= new OAuth2Client(clientId);
    let payload: TokenPayload | undefined;
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: credential,
        audience: clientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Connexion Google refusée. Réessayez.');
    }
    // Email vérifié par Google obligatoire : c'est lui qui relie le compte.
    if (!payload?.sub || !payload.email || !payload.email_verified)
      throw new UnauthorizedException(
        'Votre compte Google doit avoir une adresse email vérifiée.',
      );
    return payload;
  }

  /**
   * « Continuer avec Google ».
   *  - Compte existant (même googleId, ou même email) : connexion. La double
   *    authentification reste exigée si elle est activée.
   *  - Aucun compte : le profil est créé tout de suite (prénom, nom, email,
   *    photo) ; le client le complète plus tard (téléphone, adresse).
   *  - Appel par un INVITÉ connecté (guestId) : son compte devient ce compte
   *    Google, ou ses commandes rejoignent le compte Google existant.
   * Les comptes admin ne passent jamais par Google (mot de passe + 2FA).
   */
  async googleAuth(dto: GoogleAuthDto, guestId?: string) {
    const p = await this.verifyGoogle(dto.credential);
    const email = this.normalizeEmail(p.email)!;
    const guest = guestId ? await this.userModel.findById(guestId) : null;
    if (guestId && !guest?.isGuest)
      throw new BadRequestException('Votre compte est déjà finalisé.');

    const user =
      (await this.userModel.findOne({ googleId: p.sub })) ??
      (await this.userModel.findOne({ email }));

    if (user) {
      if (user.role !== 'CLIENT')
        throw new ForbiddenException(
          'Ce compte se connecte avec son email et son mot de passe.',
        );
      if (!user.isActive) throw new UnauthorizedException('Compte désactivé');
      if (user.twoFactorEnabled) {
        if (!dto.twoFactorCode) return { requiresTwoFactor: true };
        if (!authenticator.check(dto.twoFactorCode, user.twoFactorSecret))
          throw new UnauthorizedException("Code d'authentification invalide");
      }
      user.googleId ??= p.sub;
      if (!user.avatar && p.picture) user.avatar = p.picture;
      user.isVerified = true;
      if (guest && String(guest._id) !== String(user._id)) {
        await this.mergeGuestInto(guest, user);
      }
      await user.save();
      return this.buildResponse(user);
    }

    // Pas encore de compte avec ce Google : on convertit l'invité ou on crée.
    const target = guest ?? new this.userModel({ isGuest: false });
    const isNew = !guest;
    target.email = email;
    target.googleId = p.sub;
    target.isGuest = false;
    target.isVerified = true;
    if (!target.firstName || target.firstName === 'Client') {
      target.firstName = p.given_name?.trim() || p.name?.trim() || 'Client';
      target.lastName = p.family_name?.trim() ?? '';
    }
    if (!target.avatar && p.picture) target.avatar = p.picture;
    // Le numéro d'un invité est gardé, sauf s'il appartient déjà à un compte
    // complet (l'index unique refuserait l'enregistrement).
    if (
      target.phone &&
      (await this.userModel.exists({
        phone: target.phone,
        isGuest: { $ne: true },
        _id: { $ne: target._id },
      }))
    ) {
      (target as unknown as Record<string, unknown>).phone = undefined;
    }
    try {
      await target.save();
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new ConflictException(
          'Un compte existe déjà avec cet email. Connectez-vous avec votre mot de passe.',
        );
      throw err;
    }

    if (isNew) {
      this.adminEvents
        .notifyAdmins({
          type: 'NOUVEAU_CLIENT',
          title: 'Nouveau client',
          body: `${`${target.firstName} ${target.lastName}`.trim()} vient de s'inscrire avec Google.`,
          link: '/admin/clients',
          data: { userId: String(target._id) },
        })
        .catch(() => {});
    }
    this.mail.sendWelcome(email, target.firstName).catch(() => {});
    return this.buildResponse(target);
  }

  /**
   * Rattache tout ce qu'un invité a créé (commandes, paiements, événements,
   * avis, notifications) au compte existant, puis supprime l'invité. Les
   * références sont stockées en chaîne OU en ObjectId (cf. refMatch).
   */
  private async mergeGuestInto(guest: UserDocument, user: UserDocument) {
    const db = this.userModel.db;
    const from = refMatch(guest._id);
    const to = user._id;
    await Promise.all([
      db
        .collection('orders')
        .updateMany({ client: from }, { $set: { client: to } }),
      db
        .collection('payments')
        .updateMany({ client: from }, { $set: { client: to } }),
      db
        .collection('decorationplannings')
        .updateMany({ client: from }, { $set: { client: to } }),
      db
        .collection('reviews')
        .updateMany({ client: from }, { $set: { client: to } }),
      db
        .collection('notifications')
        .updateMany({ user: from }, { $set: { user: to } }),
      db.collection('carts').deleteMany({ user: from }),
    ]);
    // Une seule conversation par client : on ne reprend celle de l'invité que
    // si le compte n'en a pas déjà une.
    if (
      !(await db.collection('conversations').findOne({ client: refMatch(to) }))
    ) {
      await db
        .collection('conversations')
        .updateMany({ client: from }, { $set: { client: to } });
    }
    if (!user.phone && guest.phone) {
      const taken = await this.userModel.exists({
        phone: guest.phone,
        isGuest: { $ne: true },
        _id: { $ne: user._id },
      });
      if (!taken) user.phone = guest.phone;
    }
    await this.userModel.deleteOne({ _id: guest._id });
  }

  /**
   * Finalise un compte invité : email + mot de passe → compte complet, qui
   * garde toutes ses commandes (même identifiant) et peut désormais se
   * connecter depuis n'importe quel appareil.
   */
  async completeGuest(userId: string, dto: CompleteGuestDto) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException();
    if (!user.isGuest)
      throw new BadRequestException('Votre compte est déjà finalisé.');

    const email = this.normalizeEmail(dto.email)!;
    if (await this.userModel.exists({ email, _id: { $ne: user._id } }))
      throw new ConflictException(
        'Cet email est déjà utilisé par un autre compte. Connectez-vous avec ce compte, ou utilisez un autre email.',
      );
    if (
      await this.userModel.exists({
        phone: user.phone,
        isGuest: { $ne: true },
        _id: { $ne: user._id },
      })
    )
      throw new ConflictException(
        'Ce numéro de téléphone est déjà utilisé par un autre compte. Modifiez-le dans votre profil avant de finaliser.',
      );

    user.email = email;
    user.password = await bcrypt.hash(dto.password, 10);
    user.isGuest = false;
    user.isVerified = true;
    try {
      await user.save();
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new ConflictException('Email ou téléphone déjà utilisé.');
      throw err;
    }

    this.mail.sendWelcome(email, user.firstName).catch(() => {});
    const userObj = user.toObject() as unknown as Record<string, unknown>;
    delete userObj.password;
    delete userObj.twoFactorSecret;
    return { user: userObj };
  }

  /** Étape 1 : génère un secret TOTP (pas encore activé) et son QR code à scanner. */
  async setupTwoFactor(userId: string) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException();
    if (user.twoFactorEnabled)
      throw new BadRequestException(
        'La double authentification est déjà activée',
      );

    const secret = authenticator.generateSecret();
    user.twoFactorSecret = secret;
    await user.save();

    const label = user.email || user.phone;
    const otpauth = authenticator.keyuri(label, TOTP_ISSUER, secret);
    const qrCodeDataUrl = await QRCode.toDataURL(otpauth);
    return { secret, qrCodeDataUrl };
  }

  /** Étape 2 : confirme le code généré par l'app pour activer réellement la 2FA. */
  async confirmTwoFactor(userId: string, code: string) {
    const user = await this.userModel.findById(userId);
    if (!user || !user.twoFactorSecret)
      throw new BadRequestException(
        "Aucune configuration en cours — relancez l'activation",
      );
    if (!authenticator.check(code, user.twoFactorSecret))
      throw new BadRequestException('Code invalide');

    user.twoFactorEnabled = true;
    await user.save();
    return { message: 'Double authentification activée' };
  }

  /** Désactive la 2FA (exige un code valide pour éviter un vol de session = désactivation). */
  async disableTwoFactor(userId: string, code: string) {
    const user = await this.userModel.findById(userId);
    if (!user || !user.twoFactorEnabled)
      throw new BadRequestException('Double authentification non activée');
    if (!authenticator.check(code, user.twoFactorSecret))
      throw new BadRequestException('Code invalide');

    user.twoFactorEnabled = false;
    (user as unknown as Record<string, unknown>).twoFactorSecret = undefined;
    await user.save();
    return { message: 'Double authentification désactivée' };
  }

  /**
   * Mot de passe oublié — étape 1 : l'utilisateur prouve son identité avec son
   * email + un code Google Authenticator. Le reset n'est possible QUE pour les
   * comptes ayant activé la 2FA (seule preuve d'identité disponible, sans email
   * ni SMS). Renvoie un jeton de reset à courte durée de vie.
   *
   * Message d'erreur volontairement générique pour ne pas révéler si un email
   * existe / a la 2FA (anti-énumération de comptes).
   */
  async forgotPasswordVerify(dtoEmail: string, code: string) {
    const email = this.normalizeEmail(dtoEmail);
    const user = email ? await this.userModel.findOne({ email }) : null;
    const genericError = new UnauthorizedException(
      'Vérification impossible. Vérifiez votre email et votre code d’authentification.',
    );

    // Pas de compte, ou pas de 2FA activée → on ne peut pas prouver l'identité.
    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
      throw genericError;
    }
    if (!authenticator.check(code, user.twoFactorSecret)) {
      throw genericError;
    }

    // Jeton de reset dédié (purpose distinct → inutilisable comme access token).
    const resetToken = this.jwtService.sign(
      { sub: user._id, purpose: 'pwd-reset' },
      { secret: this.config.get('JWT_SECRET'), expiresIn: '10m' },
    );
    return { resetToken };
  }

  /** Mot de passe oublié — étape 2 : définit le nouveau mot de passe via le jeton. */
  async resetPassword(resetToken: string, newPassword: string) {
    let payload: { sub?: string; purpose?: string };
    try {
      payload = this.jwtService.verify(resetToken, {
        secret: this.config.get('JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException(
        'Lien de réinitialisation expiré ou invalide.',
      );
    }
    if (payload.purpose !== 'pwd-reset' || !payload.sub) {
      throw new UnauthorizedException('Jeton de réinitialisation invalide.');
    }
    const user = await this.userModel.findById(payload.sub);
    if (!user) throw new UnauthorizedException('Compte introuvable.');

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();
    return {
      message: 'Mot de passe réinitialisé. Vous pouvez vous connecter.',
    };
  }

  async refresh(refreshToken: string) {
    try {
      const payload = this.jwtService.verify(refreshToken, {
        secret: this.config.get('JWT_REFRESH_SECRET'),
      });
      const user = await this.userModel.findById(payload.sub);
      if (!user || !user.isActive) throw new UnauthorizedException();
      return { accessToken: this.signAccess(user) };
    } catch {
      throw new UnauthorizedException('Token invalide');
    }
  }

  private signAccess(user: UserDocument) {
    return this.jwtService.sign(
      { sub: user._id, role: user.role },
      {
        secret: this.config.get('JWT_SECRET'),
        expiresIn: this.config.get('JWT_EXPIRES_IN', '15m'),
      },
    );
  }

  private signRefresh(user: UserDocument) {
    return this.jwtService.sign(
      { sub: user._id },
      {
        secret: this.config.get('JWT_REFRESH_SECRET'),
        // 24h : l'utilisateur reste connecté tant qu'il revient dans la journée
        // (le refresh renouvelle l'accès) ; sinon reconnexion après 24h d'inactivité.
        // Exception : un INVITÉ ne peut pas se reconnecter (pas de mot de passe) ;
        // sa session, limitée à l'appareil de la commande, dure 30 jours pour
        // qu'il puisse suivre sa livraison et finaliser son compte.
        expiresIn: user.isGuest
          ? '30d'
          : this.config.get('JWT_REFRESH_EXPIRES_IN', '24h'),
      },
    );
  }

  private buildResponse(user: UserDocument) {
    const userObj = user.toObject() as Record<string, unknown>;
    delete userObj.password;
    delete userObj.twoFactorSecret;
    return {
      user: userObj,
      tokens: {
        accessToken: this.signAccess(user),
        refreshToken: this.signRefresh(user),
      },
    };
  }
}
