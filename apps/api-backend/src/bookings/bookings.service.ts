import { rentalPaymentsOn } from '../payments/rental-payments.service';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notifications/notification.service';

const DAY = 24 * 3600 * 1000;
const MAX_UNITS: Record<string, number> = { hour: 24, day: 60, week: 12 };
const fmt = (d: Date) => d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;

/** Whole-day dates only. Parsed as UTC midnight so a date never shifts with the server's time zone. */
export function parseDay(raw: unknown): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw ?? '').trim());
  if (!m) throw new BadRequestException('Enter the start date as YYYY-MM-DD.');
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) {
    throw new BadRequestException('That date does not exist.');
  }
  return d;
}

/** Last day the booking occupies. Hours stay within one day; weeks run 7 days each. */
export function bookingEnd(start: Date, rateUnit: string, units: number): Date {
  const days = rateUnit === 'week' ? units * 7 : rateUnit === 'day' ? units : 1;
  return new Date(start.getTime() + days * DAY - 1);
}

@Injectable()
export class BookingsService {
  constructor(private prisma: PrismaService, private notifications: NotificationService) {}

  private overlapping(equipmentId: string, start: Date, end: Date, status: string, excludeId?: string) {
    return this.prisma.equipmentBooking.findMany({
      where: {
        equipmentId,
        status,
        startDate: { lte: end },
        endDate: { gte: start },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
  }

  async create(renterId: string, body: any) {
    const equipment = await this.prisma.equipment.findUnique({ where: { id: String(body?.equipmentId ?? '') } });
    if (!equipment) throw new NotFoundException('Equipment not found.');
    if (equipment.ownerId === renterId) throw new BadRequestException('You cannot book your own equipment.');
    if (equipment.availability !== 'AVAILABLE') throw new BadRequestException('This equipment is not available right now.');

    const start = parseDay(body?.startDate);
    // Booking dates are UTC-midnight calendar dates; compare against the Lagos day.
    const lagosNow = new Date(Date.now() + 60 * 60 * 1000);
    const today = new Date(Date.UTC(lagosNow.getUTCFullYear(), lagosNow.getUTCMonth(), lagosNow.getUTCDate()) - 60 * 60 * 1000);
    if (start.getTime() < today.getTime()) throw new BadRequestException('The start date cannot be in the past.');
    if (start.getTime() > today.getTime() + 180 * DAY) throw new BadRequestException('You can book up to 180 days ahead.');

    const units = Number(body?.units);
    const max = MAX_UNITS[equipment.rateUnit] ?? 30;
    if (!Number.isInteger(units) || units < 1 || units > max) {
      throw new BadRequestException(`Choose between 1 and ${max} ${equipment.rateUnit}${max > 1 ? 's' : ''}.`);
    }
    const note = body?.note ? String(body.note).trim().slice(0, 300) : null;
    const end = bookingEnd(start, equipment.rateUnit, units);

    if ((await this.overlapping(equipment.id, start, end, 'APPROVED')).length) {
      throw new BadRequestException('The owner already has a confirmed booking on those dates. Choose other dates.');
    }
    const open = await this.prisma.equipmentBooking.count({ where: { equipmentId: equipment.id, renterId, status: 'REQUESTED' } });
    if (open >= 1) throw new BadRequestException('You already have a pending request for this equipment.');

    const total = Math.round(equipment.rentalRate * units * 100) / 100;
    const booking = await this.prisma.equipmentBooking.create({
      data: { equipmentId: equipment.id, renterId, ownerId: equipment.ownerId, startDate: start, endDate: end, units, totalAmount: total, note },
    });
    const renter = await this.prisma.farmer.findUnique({ where: { id: renterId }, select: { name: true } });
    await this.notifications.create(
      equipment.ownerId,
      `${renter?.name ?? 'Someone'} wants to rent your ${equipment.name} from ${fmt(start)} to ${fmt(end)} (${naira(total)}). Open Machinery > My bookings to respond.`,
      'BOOKING_REQUESTED',
    );
    return booking;
  }

  /** Confirmed date ranges so renters can pick free dates. */
  async busy(equipmentId: string) {
    const rows = await this.prisma.equipmentBooking.findMany({
      where: { equipmentId, status: 'APPROVED', endDate: { gte: new Date() } },
      orderBy: { startDate: 'asc' },
      select: { startDate: true, endDate: true },
    });
    return rows;
  }

  async mine(userId: string) {
    const rows = await this.prisma.equipmentBooking.findMany({
      where: { OR: [{ renterId: userId }, { ownerId: userId }] },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const equipment = await this.prisma.equipment.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.equipmentId))] } },
      select: { id: true, name: true, type: true, rentalRate: true, rateUnit: true, location: true },
    });
    const people = await this.prisma.farmer.findMany({
      where: { id: { in: [...new Set(rows.flatMap((r) => [r.renterId, r.ownerId]))] } },
      select: { id: true, name: true, phone: true },
    });
    const eq = new Map(equipment.map((e) => [e.id, e]));
    const pp = new Map(people.map((p) => [p.id, p]));
    return rows.map((r) => ({
      ...r,
      equipment: eq.get(r.equipmentId) ?? null,
      renter: pp.get(r.renterId) ?? null,
      owner: pp.get(r.ownerId) ?? null,
    }));
  }

  private async load(id: string) {
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id } });
    if (!b) throw new NotFoundException('Booking not found.');
    const eq = await this.prisma.equipment.findUnique({ where: { id: b.equipmentId }, select: { name: true } });
    return { b, name: eq?.name ?? 'equipment' };
  }

  async approve(ownerId: string, id: string) {
    const { b, name } = await this.load(id);
    if (b.ownerId !== ownerId) throw new ForbiddenException('Only the equipment owner can approve this.');
    if (b.status !== 'REQUESTED') throw new BadRequestException('This request was already handled.');
    if (b.endDate.getTime() < Date.now()) throw new BadRequestException('These dates have already passed.');
    const payOnline = rentalPaymentsOn();
    if (payOnline) {
      const owner = await this.prisma.farmer.findUnique({ where: { id: ownerId }, select: { bankName: true, bankAccountNumber: true, bankAccountName: true } });
      if (!owner?.bankName || !owner.bankAccountNumber || !owner.bankAccountName) {
        throw new BadRequestException('Add your bank account in Edit Profile first, so AgriFlow can pay you for this rental.');
      }
    }
    const due = new Date(Math.max(Math.min(Date.now() + 48 * 3600 * 1000, b.startDate.getTime() + DAY), Date.now() + 6 * 3600 * 1000));
    const result = await this.prisma.$transaction(async (tx) => {
      // Serialize approvals for this equipment, then re-check overlap while holding the lock.
      await tx.$queryRaw`SELECT "id" FROM "Equipment" WHERE "id" = ${b.equipmentId} FOR UPDATE`;
      const overlaps = await tx.equipmentBooking.findMany({
        where: { equipmentId: b.equipmentId, status: 'APPROVED', startDate: { lte: b.endDate }, endDate: { gte: b.startDate }, id: { not: id } },
        select: { id: true },
        take: 1,
      });
      if (overlaps.length) throw new BadRequestException('You already confirmed another booking on those dates.');
      const claimed = await tx.equipmentBooking.updateMany({
        where: { id, ownerId, status: 'REQUESTED' },
        data: payOnline ? { status: 'APPROVED', paymentStatus: 'UNPAID', paymentDueAt: due } : { status: 'APPROVED' },
      });
      if (claimed.count !== 1) throw new BadRequestException('This request was already handled.');
      const clashes = await tx.equipmentBooking.findMany({
        where: { equipmentId: b.equipmentId, status: 'REQUESTED', startDate: { lte: b.endDate }, endDate: { gte: b.startDate }, id: { not: id } },
        select: { id: true, renterId: true },
      });
      if (clashes.length) {
        await tx.equipmentBooking.updateMany({
          where: { id: { in: clashes.map((c) => c.id) }, status: 'REQUESTED' },
          data: { status: 'DECLINED', ownerNote: 'Those dates were taken by another booking.' },
        });
      }
      return { clashes };
    });
    await this.notifications.create(
      b.renterId,
      payOnline
        ? `Your booking of ${name} from ${fmt(b.startDate)} to ${fmt(b.endDate)} was approved. Pay ${naira(b.totalAmount)} within 48 hours to confirm it (Machinery > My bookings).`
        : `Your booking of ${name} from ${fmt(b.startDate)} to ${fmt(b.endDate)} was approved. Contact the owner to agree pickup and payment.`,
      'BOOKING_APPROVED',
    );
    for (const clash of result.clashes) {
      await this.notifications.create(clash.renterId, `Your request for ${name} was declined because those dates were taken.`, 'BOOKING_DECLINED').catch(() => undefined);
    }
    return { status: 'APPROVED' };
  }

  async decline(ownerId: string, id: string, reason: unknown) {
    const { b, name } = await this.load(id);
    if (b.ownerId !== ownerId) throw new ForbiddenException('Only the equipment owner can decline this.');
    const note = reason ? String(reason).trim().slice(0, 200) : null;
    const claimed = await this.prisma.equipmentBooking.updateMany({ where: { id, status: 'REQUESTED' }, data: { status: 'DECLINED', ownerNote: note } });
    if (claimed.count !== 1) throw new BadRequestException('This request was already handled.');
    await this.notifications.create(b.renterId, `Your request for ${name} was declined${note ? ': ' + note : '.'}`, 'BOOKING_DECLINED');
    return { status: 'DECLINED' };
  }

  async cancel(userId: string, id: string) {
    const { b, name } = await this.load(id);
    if (b.renterId !== userId && b.ownerId !== userId) throw new ForbiddenException('This is not your booking.');
    if (b.paymentStatus === 'PENDING_CONFIRMATION') throw new BadRequestException('Your bank transfer is being checked. You can cancel once AgriFlow has confirmed it.');
    if (b.disputeStatus === 'OPEN') throw new BadRequestException('A problem is being reviewed by AgriFlow.');
    const paid = b.paymentStatus === 'PAID';
    if (paid && userId === b.renterId && b.startDate.getTime() - Date.now() < DAY) {
      throw new BadRequestException('It is too late to cancel a paid booking. Contact the owner, or report a problem if something is wrong.');
    }
    const claimed = await this.prisma.equipmentBooking.updateMany({
      where: { id, status: { in: ['REQUESTED', 'APPROVED'] }, startDate: { gt: new Date(Date.now() - DAY) }, paymentStatus: b.paymentStatus, settlementStatus: 'NONE', disputeStatus: 'NONE' },
      data: paid ? { status: 'CANCELLED', settlementStatus: 'REFUND_PENDING' } : { status: 'CANCELLED' },
    });
    if (claimed.count !== 1) throw new BadRequestException('This booking can no longer be cancelled.');
    if (paid) {
      const admins = await this.prisma.farmer.findMany({ where: { isAdmin: true }, select: { id: true } });
      await Promise.allSettled([
        this.notifications.create(b.renterId, `Your ${name} booking was cancelled. Your payment of ${naira(b.totalAmount)} will be refunded.`, 'REFUND_QUEUED'),
        ...admins.map((a) => this.notifications.create(a.id, `A paid rental of ${name} was cancelled. Refund ${naira(b.totalAmount)} to the renter.`, 'PAYMENT_ATTENTION')),
      ]);
    }
    const other = userId === b.renterId ? b.ownerId : b.renterId;
    await this.notifications.create(other, `The booking of ${name} from ${fmt(b.startDate)} was cancelled by the ${userId === b.renterId ? 'renter' : 'owner'}.`, 'BOOKING_CANCELLED');
    return { status: 'CANCELLED' };
  }

  async complete(ownerId: string, id: string) {
    const { b } = await this.load(id);
    if (b.ownerId !== ownerId) throw new ForbiddenException('Only the equipment owner can complete this.');
    const claimed = await this.prisma.equipmentBooking.updateMany({
      where: { id, status: 'APPROVED', startDate: { lte: new Date() } },
      data: { status: 'COMPLETED' },
    });
    if (claimed.count !== 1) throw new BadRequestException('Only a confirmed booking that has started can be completed.');
    return { status: 'COMPLETED' };
  }

  async adminList(adminId: string) {
    const admin = await this.prisma.farmer.findUnique({ where: { id: adminId }, select: { isAdmin: true } });
    if (!admin?.isAdmin) throw new ForbiddenException('Administrator access required.');
    const rows = await this.prisma.equipmentBooking.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
    const equipment = await this.prisma.equipment.findMany({ where: { id: { in: rows.map((r) => r.equipmentId) } }, select: { id: true, name: true } });
    const people = await this.prisma.farmer.findMany({
      where: { id: { in: [...new Set(rows.flatMap((r) => [r.renterId, r.ownerId]))] } },
      select: { id: true, name: true, phone: true },
    });
    const eq = new Map(equipment.map((e) => [e.id, e.name]));
    const who = new Map(people.map((p) => [p.id, p]));
    return rows.map((r) => ({ ...r, equipmentName: eq.get(r.equipmentId) ?? null, renter: who.get(r.renterId) ?? null, owner: who.get(r.ownerId) ?? null }));
  }
}
