import { PrismaService } from '../src/prisma/prisma.service';

/** The database itself must refuse bad rows. Runs against CI's migrated Postgres. */
const withDb = process.env.DATABASE_URL ? describe : describe.skip;

withDb('database guardrails (real database)', () => {
  let db: PrismaService;
  let seller: string;
  let buyer: string;
  let other: string;
  let product: string;
  let machine: string;

  beforeAll(async () => {
    db = new PrismaService();
    await db.$connect();
    const person = async (n: number) => {
      const phone = '070' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0') + n;
      const f = await db.farmer.create({ data: { name: 'Guard', phone, location: 'Ibadan' } });
      await db.buyer.create({ data: { id: f.id, name: 'Guard', phone } });
      return f.id;
    };
    [seller, buyer, other] = [await person(1), await person(2), await person(3)];
    product = (await db.product.create({ data: { crop: 'Maize', quantity: 1, unit: 'bags', price: 100, location: 'Ibadan', farmerId: seller } })).id;
    machine = (await db.equipment.create({ data: { name: 'T', type: 'Tractor', rentalRate: 100, rateUnit: 'day', location: 'Ibadan', ownerId: seller } })).id;
  });
  afterAll(() => db.$disconnect());

  const deal = (buyerId: string, status: string) =>
    db.transaction.create({ data: { productId: product, buyerId, farmerId: seller, totalAmount: 100, serviceFee: 3, status } });
  const booking = (renterId: string, status: string, from: string, to: string) =>
    db.equipmentBooking.create({ data: { equipmentId: machine, renterId, ownerId: seller, startDate: new Date(from), endDate: new Date(to), units: 1, totalAmount: 100, status } });

  it('refuses a price or quantity of zero or less', async () => {
    await expect(db.product.update({ where: { id: product }, data: { price: -1 } })).rejects.toThrow();
    await expect(db.product.update({ where: { id: product }, data: { quantity: 0 } })).rejects.toThrow();
  });

  it('refuses an unknown status', async () => {
    await expect(db.product.update({ where: { id: product }, data: { status: 'AVAILABEL' } })).rejects.toThrow();
  });

  it('refuses a second open deal for one product', async () => {
    await deal(buyer, 'AWAITING_PAYMENT');
    await expect(deal(other, 'LOCKED')).rejects.toThrow();
  });

  it('refuses overlapping confirmed bookings', async () => {
    await booking(buyer, 'APPROVED', '2027-03-01', '2027-03-03');
    await expect(booking(other, 'APPROVED', '2027-03-03', '2027-03-05')).rejects.toThrow();
    await expect(booking(other, 'APPROVED', '2027-03-04', '2027-03-05')).resolves.toBeDefined();
  });

  it('refuses orphaned rows', async () => {
    await expect(db.rating.create({ data: { transactionId: 'missing', farmerId: seller, buyerId: buyer, stars: 5 } })).rejects.toThrow();
    await expect(db.priceAlert.create({ data: { userId: 'missing', crop: 'Maize', direction: 'BELOW', target: 1 } })).rejects.toThrow();
  });

  it('refuses the same ID number on two accounts under review', async () => {
    const claim = (id: string) => db.farmer.update({ where: { id }, data: { kycStatus: 'PENDING', kycNinHash: 'same-' + seller } });
    await claim(buyer);
    await expect(claim(other)).rejects.toThrow();
  });

  it('records when a status changed', async () => {
    await db.product.update({ where: { id: product }, data: { status: 'SOLD' } });
    const history = await db.statusHistory.findMany({ where: { entity: 'Product', entityId: product }, orderBy: { id: 'asc' } });
    expect(history.map((h) => h.toStatus)).toEqual(['AVAILABLE', 'SOLD']);
  });
});
