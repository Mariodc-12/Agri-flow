import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service';
import { ProductService } from '../src/product/product.service';
import { BookingsService } from '../src/bookings/bookings.service';
import { NotificationService } from '../src/notifications/notification.service';

/** Runs against a real Postgres with the migrations applied (CI). Skipped when there is no database. */
const withDb = process.env.DATABASE_URL ? describe : describe.skip;

withDb('money and booking races (real database)', () => {
  let db: PrismaService;
  let products: ProductService;
  let bookings: BookingsService;
  const sms = { sendSms: jest.fn().mockResolvedValue(undefined) };

  beforeAll(async () => {
    db = new PrismaService();
    await db.$connect();
    const notifications = new NotificationService(db);
    products = new ProductService(db, sms as any, notifications, { sweepIfStale: jest.fn() } as any);
    bookings = new BookingsService(db, notifications);
  });
  afterAll(() => db.$disconnect());

  const phone = () => '080' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

  async function person() {
    const p = phone();
    const farmer = await db.farmer.create({ data: { name: 'Test ' + randomUUID().slice(0, 6), phone: p, location: 'Ibadan', accountType: 'BOTH' } });
    await db.buyer.create({ data: { id: farmer.id, name: farmer.name, phone: p } });
    return farmer.id;
  }

  /** A listing with two pending offers: A waits for the seller, B waits for the buyer. */
  async function listing() {
    const [seller, a, b] = [await person(), await person(), await person()];
    const product = await db.product.create({ data: { crop: 'Maize', quantity: 10, unit: 'bags', price: 1000, location: 'Ibadan', farmerId: seller } });
    const offer = (buyerId: string, offerBy: string) =>
      db.transaction.create({ data: { productId: product.id, buyerId, farmerId: seller, totalAmount: 900, serviceFee: 27, status: 'PENDING', offerBy } });
    return { seller, a, b, product, offerA: await offer(a, 'BUYER'), offerB: await offer(b, 'FARMER') };
  }

  const open = (productId: string) => db.transaction.count({ where: { productId, status: 'AWAITING_PAYMENT' } });
  const status = async (id: string) => (await db.product.findUnique({ where: { id } }))!.status;

  it('lets only one of two simultaneous accepts win', async () => {
    for (let i = 0; i < 5; i++) {
      const x = await listing();
      const done = await Promise.allSettled([products.acceptOffer(x.offerA.id, x.seller), products.acceptOffer(x.offerB.id, x.b)]);
      expect(done.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(await open(x.product.id)).toBe(1);
      expect(await status(x.product.id)).toBe('RESERVED_AWAITING_PAYMENT');
    }
  });

  it('never ends up sold with a deal awaiting payment', async () => {
    for (let i = 0; i < 5; i++) {
      const x = await listing();
      const done = await Promise.allSettled([products.acceptOffer(x.offerA.id, x.seller), products.markAsSold(x.product.id, x.seller)]);
      expect(done.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect([await status(x.product.id), await open(x.product.id)]).not.toEqual(['SOLD', 1]);
      expect(await db.transaction.count({ where: { productId: x.product.id, status: 'PENDING' } })).toBe(0);
    }
  });

  it('keeps the accepted deal when the SMS provider fails', async () => {
    const x = await listing();
    sms.sendSms.mockRejectedValueOnce(new Error('provider down'));
    await expect(products.acceptOffer(x.offerA.id, x.seller)).resolves.toMatchObject({ status: 'AWAITING_PAYMENT' });
  });

  it('completes the deal and the product together or not at all', async () => {
    const x = await listing();
    await db.transaction.update({ where: { id: x.offerA.id }, data: { status: 'LOCKED', paymentStatus: 'PAID' } });
    await db.$executeRawUnsafe(
      `CREATE OR REPLACE FUNCTION test_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id = '${x.product.id}' THEN RAISE EXCEPTION 'boom'; END IF; RETURN NEW; END $$`,
    );
    await db.$executeRawUnsafe(`CREATE TRIGGER test_fail BEFORE UPDATE ON "Product" FOR EACH ROW EXECUTE FUNCTION test_fail()`);
    try {
      await expect(products.completeTransaction(x.offerA.id, x.a)).rejects.toThrow();
      expect((await db.transaction.findUnique({ where: { id: x.offerA.id } }))!.status).toBe('LOCKED');
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER test_fail ON "Product"`);
    }
  });

  it('approves only one of two overlapping booking requests', async () => {
    for (let i = 0; i < 5; i++) {
      const [owner, r1, r2] = [await person(), await person(), await person()];
      const machine = await db.equipment.create({ data: { name: 'Tractor', type: 'Tractor', rentalRate: 100, rateUnit: 'day', location: 'Ibadan', ownerId: owner } });
      const day = (n: number) => new Date(Date.now() + n * 86400000);
      const request = (renterId: string) =>
        db.equipmentBooking.create({ data: { equipmentId: machine.id, renterId, ownerId: owner, startDate: day(5), endDate: day(7), units: 3, totalAmount: 300 } });
      const [one, two] = [await request(r1), await request(r2)];
      await Promise.allSettled([bookings.approve(owner, one.id), bookings.approve(owner, two.id)]);
      expect(await db.equipmentBooking.count({ where: { equipmentId: machine.id, status: 'APPROVED' } })).toBe(1);
    }
  });
});
