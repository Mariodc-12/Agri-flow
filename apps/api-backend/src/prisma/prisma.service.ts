import { Injectable, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

/**
 * Money columns are NUMERIC in the database, which Prisma returns as Decimal objects. The API and app
 * work in numbers (exact for amounts of this size with two decimals), so convert on the way out.
 * Code must wrap money read from the database in Number() to satisfy the types.
 */
export function moneyToNumber(value: any): any {
  if (Prisma.Decimal.isDecimal(value)) return (value as Prisma.Decimal).toNumber();
  if (Array.isArray(value)) return value.map(moneyToNumber);
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      for (const key of Object.keys(value)) value[key] = moneyToNumber(value[key]);
    }
  }
  return value;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  [x: string]: any;
  constructor() {
    const url = process.env.DATABASE_URL;
    const pool = new Pool({
      connectionString: url,
      // A database on this machine (tests, CI) has no TLS; hosted ones do.
      ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url ?? '') ? false : { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });

    const adapter = new PrismaPg(pool);
    super({ adapter });
    // Interactive transactions inherit this too.
    return this.$extends({
      query: { $allOperations: async ({ args, query }: any) => moneyToNumber(await query(args)) },
    }) as unknown as PrismaService;
  }

  async onModuleInit() {
    await this.$connect();
  }
}