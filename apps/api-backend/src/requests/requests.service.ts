import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notifications/notification.service';

import { lockFor } from '../common/user-lock';

const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
const DAY = 24 * 3600 * 1000;
const MAX_OPEN = 5;
const UNITS = ['kg', 'bag', 'tonne', 'basket', 'crate', 'piece', 'litre'];

@Injectable()
export class RequestsService {
  constructor(private prisma: PrismaService, private notifications: NotificationService) {}

  private async account(userId: string) {
    const u = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!u) throw new NotFoundException('Account not found.');
    if (u.isSuspended) throw new ForbiddenException('This account is suspended. Contact AgriFlow support.');
    return u;
  }

  async create(userId: string, body: any) {
    await this.account(userId);
    const crop = String(body?.crop ?? '').trim().slice(0, 60);
    const unit = String(body?.unit ?? '').trim().toLowerCase();
    const location = String(body?.location ?? '').trim().slice(0, 80);
    const note = String(body?.note ?? '').trim().slice(0, 300);
    const quantity = Number(body?.quantity);
    const maxPrice = body?.maxPrice === undefined || body?.maxPrice === null || body?.maxPrice === '' ? null : Number(body.maxPrice);
    if (crop.length < 2) throw new BadRequestException('Enter the crop you need.');
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1e7) throw new BadRequestException('Enter how much you need.');
    if (!UNITS.includes(unit)) throw new BadRequestException('Choose a unit.');
    if (location.length < 2) throw new BadRequestException('Enter where you need it delivered.');
    if (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice <= 0 || maxPrice > 1e10)) throw new BadRequestException('Enter a valid price per unit, or leave it empty.');
    return this.prisma.$transaction(async (tx) => {
      await lockFor(tx, 'requests:' + userId);
      const open = await tx.buyRequest.count({ where: { buyerId: userId, status: 'OPEN', expiresAt: { gt: new Date() } } });
      if (open >= MAX_OPEN) throw new BadRequestException(`You can have ${MAX_OPEN} open requests. Close one first.`);
      return tx.buyRequest.create({
        data: { buyerId: userId, crop, quantity, unit, maxPrice, location, note: note || null, expiresAt: new Date(Date.now() + 30 * DAY) },
      });
    });
  }

  /** Open requests farmers can answer. The buyer's contact details are not shown here. */
  async open(userId: string, crop?: string) {
    const rows = await this.prisma.buyRequest.findMany({
      where: {
        status: 'OPEN',
        expiresAt: { gt: new Date() },
        buyerId: { not: userId },
        ...(crop ? { crop: { contains: crop.trim(), mode: 'insensitive' } } : {}),
      },
      include: { replies: { select: { farmerId: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const buyers = await this.prisma.farmer.findMany({ where: { id: { in: rows.map((r) => r.buyerId) } }, select: { id: true, name: true } });
    const names = new Map(buyers.map((b) => [b.id, b.name]));
    return rows.map((r) => ({
      id: r.id, crop: r.crop, quantity: r.quantity, unit: r.unit, maxPrice: r.maxPrice, location: r.location, note: r.note, createdAt: r.createdAt,
      buyerName: names.get(r.buyerId)?.split(' ')[0] ?? 'Buyer',
      replyCount: r.replies.length,
      iReplied: r.replies.some((x) => x.farmerId === userId),
    }));
  }

  /** My own requests with the replies, including each farmer's phone (they chose to reply). */
  async mine(userId: string) {
    const rows = await this.prisma.buyRequest.findMany({
      where: { buyerId: userId },
      include: { replies: { orderBy: { createdAt: 'desc' } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const farmerIds = [...new Set(rows.flatMap((r) => r.replies.map((x) => x.farmerId)))];
    const farmers = await this.prisma.farmer.findMany({ where: { id: { in: farmerIds } }, select: { id: true, name: true, phone: true, location: true, kycStatus: true } });
    const byId = new Map(farmers.map((f) => [f.id, f]));
    return rows.map((r) => ({
      ...r,
      replies: r.replies.map((x) => ({ ...x, farmer: byId.get(x.farmerId) ? { ...byId.get(x.farmerId), verified: byId.get(x.farmerId)!.kycStatus === 'VERIFIED' } : null })),
    }));
  }

  async reply(userId: string, requestId: string, body: any) {
    const me = await this.account(userId);
    if (!me.isAdmin && (me.kycStatus !== 'VERIFIED' || !['FARMER', 'BOTH'].includes(me.accountType || 'FARMER'))) {
      throw new ForbiddenException('Only verified farmers can reply to requests. Verify your account in Profile.');
    }
    const price = Number(body?.price);
    const message = String(body?.message ?? '').trim().slice(0, 300);
    if (!Number.isFinite(price) || price <= 0 || price > 1e10) throw new BadRequestException('Enter your price per unit.');
    const req = await this.prisma.buyRequest.findUnique({ where: { id: requestId } });
    if (!req || req.status !== 'OPEN' || req.expiresAt <= new Date()) throw new NotFoundException('This request is closed.');
    if (req.buyerId === userId) throw new BadRequestException('You cannot reply to your own request.');
    let productId: string | null = null;
    if (body?.productId) {
      const p = await this.prisma.product.findFirst({ where: { id: String(body.productId), farmerId: userId, status: 'AVAILABLE' }, select: { id: true } });
      if (!p) throw new BadRequestException('That listing is not one of your available listings.');
      productId = p.id;
    }
    try {
      const reply = await this.prisma.buyRequestReply.create({ data: { requestId, farmerId: userId, price: Math.round(price), message: message || null, productId } });
      await this.notifications
        .create(req.buyerId, `${me.name.split(' ')[0]} can supply your ${req.crop} request at ${naira(price)} per ${req.unit}.`, 'REQUEST_REPLY')
        .catch(() => undefined);
      return reply;
    } catch (e: any) {
      if (e?.code === 'P2002') throw new BadRequestException('You already replied to this request.');
      throw e;
    }
  }

  async close(userId: string, requestId: string) {
    const done = await this.prisma.buyRequest.updateMany({ where: { id: requestId, buyerId: userId, status: 'OPEN' }, data: { status: 'CLOSED' } });
    if (done.count !== 1) throw new NotFoundException('Open request not found.');
    return { status: 'CLOSED' };
  }
}
