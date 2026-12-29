import { Test, TestingModule } from '@nestjs/testing';
import { FarmerController } from './farmer.controller';
import { FarmerService } from './farmer.service';
import { AuthService } from '../auth/auth.service';
import { PhoneVerificationService } from '../auth/phone-verification.service';

describe('FarmerController', () => {
  let controller: FarmerController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [FarmerController],
      providers: [
        { provide: FarmerService, useValue: {} },
        { provide: AuthService, useValue: {} },
        { provide: PhoneVerificationService, useValue: {} },
      ],
    }).compile();

    controller = module.get<FarmerController>(FarmerController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
