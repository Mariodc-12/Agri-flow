import { Global, Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { PhoneVerificationService } from './phone-verification.service';
import { SmsModule } from '../notifications/sms.module';
import { KycMigrationService } from './kyc-migration.service';

@Global()
@Module({
  imports: [SmsModule],
  providers: [AuthService, KycMigrationService, PhoneVerificationService],
  exports: [AuthService, PhoneVerificationService],
})
export class AuthModule {}
