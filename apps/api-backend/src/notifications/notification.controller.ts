import { Controller, Get, Patch, Param } from '@nestjs/common';
import { NotificationService } from './notification.service';

@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get(':farmerId')
  async getNotifications(@Param('farmerId') farmerId: string) {
    return this.notificationService.getForFarmer(farmerId);
  }

  @Get(':farmerId/unread-count')
  async getUnreadCount(@Param('farmerId') farmerId: string) {
    const count = await this.notificationService.getUnreadCount(farmerId);
    return { count };
  }

  @Patch(':farmerId/mark-read')
  async markRead(@Param('farmerId') farmerId: string) {
    return this.notificationService.markAllRead(farmerId);
  }
}
