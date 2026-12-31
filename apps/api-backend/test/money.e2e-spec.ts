import { PrismaService } from '../src/prisma/prisma.service';

/** Exact money in the database, plain numbers in the app. Runs against CI's migrated Postgres. */
const withDb = process.env.DATABASE_URL ? describe : describe.skip;

withDb('money columns (real database)', () => {
  let db: PrismaService;
  let seller: string;

  beforeAll(async () => {
    db = new PrismaService();
    await db.$connect();
    const phone = '090' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
    seller = (await db.farmer.create({ data: { name: 'Money', phone, location: 'Ibadan' } })).id;
  });
  afterAll(() => db.$disconnect());

  const listing = (price: number) => db.product.create({ data: { crop: 'Money', quantity: 1, unit: 'bags', price, location: 'Ibadan', farmerId: seller } });

  it('returns numbers from reads, writes, relations, transactions and totals', async () => {
    const created = await listing(1234.57);
    expect(created.price).toBe(1234.57);
    await listing(0.1);
    await listing(0.2);
    const owner: any = await db.farmer.findUnique({ where: { id: seller }, include: { products: true } });
    expect(owner.products.every((p: any) => typeof p.price === 'number')).toBe(true);
    const inTx: any = await db.$transaction(async (tx) => tx.product.findUnique({ where: { id: created.id } }));
    expect(inTx.price).toBe(1234.57);
    // 1234.57 + 0.1 + 0.2 is exactly 1234.87 in NUMERIC.
    const total: any = await db.product.aggregate({ where: { farmerId: seller }, _sum: { price: true } });
    expect(total._sum.price).toBe(1234.87);
  });

  it('keeps only whole kobo', async () => {
    expect((await listing(10.005)).price).toBe(10.01);
  });
});
