import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { encryptIdNumber, hashIdNumber, isEncrypted, kycEncryptionConfigured } from './kyc-crypto';

/**
 * One-time, idempotent conversion of any ID numbers still stored as plain text.
 * Runs at startup only when KYC_ENCRYPTION_KEY is configured.
 */
@Injectable()
export class KycMigrationService implements OnModuleInit {
  private readonly log = new Logger('KycMigration');
  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    if (!kycEncryptionConfigured()) {
      this.log.warn('KYC_ENCRYPTION_KEY is not set: ID numbers cannot be stored until it is configured.');
      return;
    }
    try {
      const rows = await this.prisma.farmer.findMany({
        where: { kycNin: { not: null } },
        select: { id: true, kycNin: true },
      });
      let converted = 0;
      for (const row of rows) {
        if (!row.kycNin || isEncrypted(row.kycNin)) continue;
        const plain = String(row.kycNin);
        await this.prisma.farmer.update({
          where: { id: row.id },
          data: { kycNin: encryptIdNumber(plain), kycNinLast4: plain.slice(-4), kycNinHash: hashIdNumber(plain) },
        });
        converted++;
      }
      if (converted) this.log.log(`Encrypted ${converted} stored ID number(s).`);
    } catch (e: any) {
      this.log.error('Could not encrypt legacy ID numbers: ' + e?.message);
    }
  }
}
