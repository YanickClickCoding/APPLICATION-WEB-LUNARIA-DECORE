import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import {
  GuestCheckoutDto,
  CompleteGuestDto,
  GoogleAuthDto,
} from './dto/guest.dto';
import { TwoFactorCodeDto } from './dto/two-factor.dto';
import {
  ForgotPasswordVerifyDto,
  ResetPasswordDto,
} from './dto/forgot-password.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import type { UserDocument } from '../common/schemas/user.schema';

// Limite commune aux routes sensibles à la force brute.
const AUTH_THROTTLE = { default: { limit: 5, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Throttle(AUTH_THROTTLE)
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Throttle(AUTH_THROTTLE)
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  // Commande sans compte : crée un compte invité et ouvre sa session.
  // Même limite que l'inscription (anti-création massive de comptes).
  @Throttle(AUTH_THROTTLE)
  @Post('guest')
  guest(@Body() dto: GuestCheckoutDto) {
    return this.authService.guestCheckout(dto);
  }

  // Invité → compte complet (email + mot de passe), commandes conservées.
  @Throttle(AUTH_THROTTLE)
  @UseGuards(JwtAuthGuard)
  @Post('guest/complete')
  completeGuest(
    @CurrentUser() user: UserDocument,
    @Body() dto: CompleteGuestDto,
  ) {
    return this.authService.completeGuest(String(user._id), dto);
  }

  // Identifiant client Google (public par nature) : le site l'utilise pour
  // afficher le bouton ; null tant que GOOGLE_CLIENT_ID n'est pas configuré.
  @Get('google/config')
  googleConfig() {
    return { clientId: this.authService.googleClientId() };
  }

  // « Continuer avec Google » : connexion, ou création du profil si nouveau.
  @Throttle(AUTH_THROTTLE)
  @Post('google')
  google(@Body() dto: GoogleAuthDto) {
    return this.authService.googleAuth(dto);
  }

  // Invité connecté qui choisit Google : son compte devient un compte Google
  // (ou ses commandes rejoignent le compte Google existant).
  @Throttle(AUTH_THROTTLE)
  @UseGuards(JwtAuthGuard)
  @Post('google/link')
  googleLink(@CurrentUser() user: UserDocument, @Body() dto: GoogleAuthDto) {
    return this.authService.googleAuth(dto, String(user._id));
  }

  @Post('refresh')
  refresh(@Body('refreshToken') refreshToken: string) {
    return this.authService.refresh(refreshToken);
  }

  // Mot de passe oublié via 2FA — throttle serré : ces routes acceptent un code
  // à 6 chiffres, on limite fortement les tentatives (anti-bruteforce du code).
  @Throttle(AUTH_THROTTLE)
  @Post('forgot-password/verify')
  forgotPasswordVerify(@Body() dto: ForgotPasswordVerifyDto) {
    return this.authService.forgotPasswordVerify(dto.email, dto.code);
  }

  @Throttle(AUTH_THROTTLE)
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.resetToken, dto.newPassword);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: unknown) {
    return user;
  }

  @UseGuards(JwtAuthGuard)
  @Post('2fa/setup')
  setupTwoFactor(@CurrentUser() user: UserDocument) {
    return this.authService.setupTwoFactor(String(user._id));
  }

  @UseGuards(JwtAuthGuard)
  @Post('2fa/confirm')
  confirmTwoFactor(
    @CurrentUser() user: UserDocument,
    @Body() dto: TwoFactorCodeDto,
  ) {
    return this.authService.confirmTwoFactor(String(user._id), dto.code);
  }

  @UseGuards(JwtAuthGuard)
  @Post('2fa/disable')
  disableTwoFactor(
    @CurrentUser() user: UserDocument,
    @Body() dto: TwoFactorCodeDto,
  ) {
    return this.authService.disableTwoFactor(String(user._id), dto.code);
  }
}
