import { FarmerController } from './farmer.controller';
import { ForbiddenException } from '@nestjs/common';

describe('FarmerController', () => {
  const controller = new FarmerController({ findOne: jest.fn() } as any, {} as any, {} as any);

  it('only lets users read their own profile', async () => {
    await expect(controller.getProfile('me', 'someone-else')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('only lets users edit their own profile', async () => {
    await expect(controller.updateProfile('me', 'someone-else', { name: 'x' })).rejects.toBeInstanceOf(ForbiddenException);
  });
});
