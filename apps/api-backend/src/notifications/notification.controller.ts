import { Controller, Get, Patch } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { CurrentUser } from '../auth/current-user.decorator';

// Routes keep their old shape (":farmerId") but always act on the logged-in user.
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get(':farmerId')
  async getNotifications(@CurrentUser() uid: string) {
    return this.notificationService.getForFarmer(uid);
  }

  @Get(':farmerId/unread-count')
  async getUnreadCount(@CurrentUser() uid: string) {
    const count = await this.notificationService.getUnreadCount(uid);
    return { count };
  }

  @Patch(':farmerId/mark-read')
  async markRead(@CurrentUser() uid: string) {
    return this.notificationService.markAllRead(uid);
  }
}
