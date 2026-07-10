import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { MessagingService } from './messaging.service';
import { MessagingGateway } from './messaging.gateway';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from '../common/schemas/user.schema';
import { AdminEventsService } from '../notifications/admin-events.service';

@UseGuards(JwtAuthGuard)
@Controller('conversations')
export class MessagingController {
  constructor(
    private messagingService: MessagingService,
    private messagingGateway: MessagingGateway,
    private adminEvents: AdminEventsService,
  ) {}

  @Get()
  getConversations(@CurrentUser() user: UserDocument) {
    return user.role === 'ADMIN'
      ? this.messagingService.getAdminConversations()
      : this.messagingService.getClientConversations(String(user._id));
  }

  @Get('unread')
  unread(@CurrentUser() user: UserDocument) {
    return this.messagingService.getUnreadTotal(String(user._id), user.role);
  }

  @Post()
  createOrGet(
    @CurrentUser() user: UserDocument,
    @Body() body: { subject?: string },
  ) {
    return this.messagingService.getOrCreateConversation(
      String(user._id),
      body.subject,
    );
  }

  @Get(':id/messages')
  async getMessages(
    @Param('id') id: string,
    @CurrentUser() user: UserDocument,
    @Query('page') page: number,
    @Query('limit') limit: number,
  ) {
    await this.messagingService.assertAccess(id, String(user._id), user.role);
    return this.messagingService.getMessages(id, page, limit);
  }

  @Post(':id/messages')
  async sendMessage(
    @Param('id') id: string,
    @CurrentUser() user: UserDocument,
    @Body() body: { content: string; type?: string },
  ) {
    await this.messagingService.assertAccess(id, String(user._id), user.role);
    const { message, conversation } = await this.messagingService.createMessage(
      id,
      String(user._id),
      user.role,
      body.content,
      body.type,
    );

    this.messagingGateway.emitNewMessage({
      conversationId: id,
      message,
      content: body.content,
      senderRole: user.role,
      conversation,
    });

    return message;
  }

  @Post(':id/read')
  async markRead(@Param('id') id: string, @CurrentUser() user: UserDocument) {
    await this.messagingService.assertAccess(id, String(user._id), user.role);
    // Ouvrir/lire la conversation efface aussi la notif « Nouveau message »
    // correspondante dans la cloche (même dedupeKey).
    this.adminEvents
      .markReadByDedupe(String(user._id), `message:${id}`)
      .catch(() => {});
    return this.messagingService.markAsRead(id, String(user._id), user.role);
  }

  /** Suppression d'une conversation (+ ses messages). Réservé à l'admin. */
  @Delete(':id')
  deleteConversation(
    @Param('id') id: string,
    @CurrentUser() user: UserDocument,
  ) {
    if (user.role !== 'ADMIN') {
      throw new ForbiddenException('Seul un administrateur peut supprimer une conversation');
    }
    return this.messagingService.deleteConversation(id);
  }
}
