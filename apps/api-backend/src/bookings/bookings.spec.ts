import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { BookingsService, bookingEnd, parseDay } from './bookings.service';

const eq = { id: 'e1', ownerId: 'o1', name: 'Tractor', rentalRate: 20000, rateUnit: 'day', availability: 'AVAILABLE' };
const future = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

function make(over: any = {}) {
  const prisma: any = {
    equipment: { findUnique: jest.fn().mockResolvedValue(eq), findMany: jest.fn().mockResolvedValue([]) },
    equipmentBooking: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'b1', ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    farmer: { findUnique: jest.fn().mockResolvedValue({ name: 'Renter' }), findMany: jest.fn().mockResolvedValue([]) },
    ...over,
  };
  prisma.$queryRaw = jest.fn().mockResolvedValue([{ id: 'e1' }]);
  prisma.$transaction = jest.fn(async (callback: any) => callback(prisma));
  const notifications: any = { create: jest.fn().mockResolvedValue({}) };
  return { svc: new BookingsService(prisma, notifications), prisma, notifications };
}

describe('date helpers', () => {
  it('parses only real YYYY-MM-DD dates', () => {
    expect(parseDay('2027-02-03').toISOString()).toBe('2027-02-03T00:00:00.000Z');
    expect(() => parseDay('2027-02-30')).toThrow(BadRequestException);
    expect(() => parseDay('tomorrow')).toThrow(BadRequestException);
  });
  it('works out the last day of a booking', () => {
    const s = parseDay('2027-03-01');
    expect(bookingEnd(s, 'day', 3).toISOString()).toBe('2027-03-03T23:59:59.999Z');
    expect(bookingEnd(s, 'week', 1).toISOString()).toBe('2027-03-07T23:59:59.999Z');
    expect(bookingEnd(s, 'hour', 5).toISOString()).toBe('2027-03-01T23:59:59.999Z');
  });
});

describe('BookingsService', () => {
  it('prices a request from the rate and notifies the owner', async () => {
    const { svc, prisma, notifications } = make();
    await svc.create('r1', { equipmentId: 'e1', startDate: future(3), units: 3 });
    expect(prisma.equipmentBooking.create.mock.calls[0][0].data.totalAmount).toBe(60000);
    expect(notifications.create).toHaveBeenCalledWith('o1', expect.stringContaining('Tractor'), 'BOOKING_REQUESTED');
  });

  it('rejects own equipment, past dates, bad units and clashes with confirmed bookings', async () => {
    await expect(make().svc.create('o1', { equipmentId: 'e1', startDate: future(3), units: 1 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(make().svc.create('r1', { equipmentId: 'e1', startDate: '2020-01-01', units: 1 })).rejects.toThrow('past');
    await expect(make().svc.create('r1', { equipmentId: 'e1', startDate: future(3), units: 0 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(make().svc.create('r1', { equipmentId: 'e1', startDate: future(3), units: 99 })).rejects.toBeInstanceOf(BadRequestException);
    const busy = make();
    busy.prisma.equipmentBooking.findMany.mockResolvedValue([{ id: 'x' }]);
    await expect(busy.svc.create('r1', { equipmentId: 'e1', startDate: future(3), units: 2 })).rejects.toThrow('confirmed booking');
  });

  it('only the owner approves, and clashing requests are declined', async () => {
    const { svc, prisma, notifications } = make();
    const b = { id: 'b1', equipmentId: 'e1', renterId: 'r1', ownerId: 'o1', status: 'REQUESTED', startDate: new Date(Date.now() + 86400000), endDate: new Date(Date.now() + 2 * 86400000) };
    prisma.equipmentBooking.findUnique.mockResolvedValue(b);
    await expect(svc.approve('stranger', 'b1')).rejects.toBeInstanceOf(ForbiddenException);
    prisma.equipmentBooking.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'c1', renterId: 'r2' }]);
    await svc.approve('o1', 'b1');
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(notifications.create).toHaveBeenCalledWith('r1', expect.any(String), 'BOOKING_APPROVED');
    expect(notifications.create).toHaveBeenCalledWith('r2', expect.any(String), 'BOOKING_DECLINED');
  });

  it('refuses to handle the same request twice', async () => {
    const { svc, prisma } = make();
    prisma.equipmentBooking.findUnique.mockResolvedValue({ id: 'b1', equipmentId: 'e1', renterId: 'r1', ownerId: 'o1', status: 'REQUESTED', startDate: new Date(), endDate: new Date(Date.now() + 86400000) });
    prisma.equipmentBooking.updateMany.mockResolvedValue({ count: 0 });
    await expect(svc.decline('o1', 'b1', 'no')).rejects.toThrow('already handled');
  });
});
