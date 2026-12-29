import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notifications/notification.service';

@Injectable()
export class SupportService {
  constructor(private prisma: PrismaService, private notifications: NotificationService) {}

  async create(userId: string, body: any) {
    const subject = String(body?.subject ?? '').trim();
    const message = String(body?.message ?? '').trim();
    if (subject.length < 3 || subject.length > 100) throw new BadRequestException('Give your message a short subject (3 to 100 characters).');
    if (message.length < 10 || message.length > 2000) throw new BadRequestException('Describe the problem in 10 to 2000 characters.');
    const user = await this.prisma.farmer.findUnique({ where: { id: userId }, select: { name: true, phone: true, email: true } });
    if (!user) throw new NotFoundException('Account not found.');
    const recent = await this.prisma.supportTicket.count({
      where: { userId, createdAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } },
    });
    if (recent >= 5) throw new BadRequestException('You have sent several messages today. We will reply soon.');
    const ticket = await this.prisma.supportTicket.create({
      data: { userId, name: user.name, contact: user.email || user.phone, subject, message },
    });
    const admins = await this.prisma.farmer.findMany({ where: { isAdmin: true }, select: { id: true } });
    await Promise.allSettled(admins.map((a) => this.notifications.create(a.id, `New support message: ${subject}`, 'SUPPORT_TICKET')));
    return { id: ticket.id, status: ticket.status };
  }

  async mine(userId: string) {
    return this.prisma.supportTicket.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, subject: true, status: true, adminNote: true, createdAt: true, resolvedAt: true },
    });
  }

  private async assertAdmin(adminId: string) {
    const a = await this.prisma.farmer.findUnique({ where: { id: adminId }, select: { isAdmin: true } });
    if (!a?.isAdmin) throw new ForbiddenException('Administrator access required.');
  }

  async adminList(adminId: string) {
    await this.assertAdmin(adminId);
    return this.prisma.supportTicket.findMany({ orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], take: 200 });
  }

  async adminResolve(adminId: string, id: string, note: unknown) {
    await this.assertAdmin(adminId);
    const text = String(note ?? '').trim().slice(0, 500);
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException('Message not found.');
    const claimed = await this.prisma.supportTicket.updateMany({
      where: { id, status: 'OPEN' },
      data: { status: 'RESOLVED', adminNote: text || null, resolvedAt: new Date() },
    });
    if (claimed.count !== 1) throw new BadRequestException('This message is already resolved.');
    await this.prisma.adminAuditLog.create({ data: { adminId, action: 'SUPPORT_RESOLVED', entity: 'SupportTicket', entityId: id } });
    if (ticket.userId) {
      await this.notifications.create(ticket.userId, `Your support message "${ticket.subject}" was answered${text ? ': ' + text : '.'}`, 'SUPPORT_REPLY');
    }
    return { status: 'RESOLVED' };
  }
}
