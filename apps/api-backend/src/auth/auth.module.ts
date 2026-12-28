import { Global, Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { KycMigrationService } from './kyc-migration.service';

@Global()
@Module({
  providers: [AuthService, KycMigrationService],
  exports: [AuthService],
})
export class AuthModule {}
