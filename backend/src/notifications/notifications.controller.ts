import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from '../common/schemas/user.schema';

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private notificationsService: NotificationsService) {}

  @Get()
  findMine(@CurrentUser() user: UserDocument) {
    return this.notificationsService.findByUser(String(user._id));
  }

  @Get('unread')
  unread(@CurrentUser() user: UserDocument) {
    return this.notificationsService.unreadCount(String(user._id));
  }

  @Patch('read')
  markAllRead(@CurrentUser() user: UserDocument) {
    return this.notificationsService.markAllRead(String(user._id));
  }

  @Patch('read-by-type')
  markReadByTypes(
    @CurrentUser() user: UserDocument,
    @Body('types') types: string[],
  ) {
    return this.notificationsService.markReadByTypes(String(user._id), types ?? []);
  }

  @Patch(':id/read')
  markRead(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.notificationsService.markRead(id, String(user._id));
  }

  @Delete(':id')
  remove(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.notificationsService.remove(id, String(user._id));
  }
}
