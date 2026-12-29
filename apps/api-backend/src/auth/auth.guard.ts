import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from './public.decorator';
import { verifyToken } from './jwt.util';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const header: string = req.headers?.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Please log in to continue.');
    }
    try {
      const payload = verifyToken(token);
      const account = await this.prisma.farmer.findUnique({
        where: { id: payload.sub },
        select: { id: true, isSuspended: true, tokenVersion: true },
      });
      if (!account || account.isSuspended) {
        throw new UnauthorizedException('This account is unavailable. Contact AgriFlow support.');
      }
      // Tokens issued before a password change/reset carry an older version and stop working.
      if ((payload.tv ?? 0) !== (account.tokenVersion ?? 0)) {
        throw new UnauthorizedException('Your session has expired. Please log in again.');
      }
      req.user = { id: payload.sub };
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('Your session has expired. Please log in again.');
    }
  }
}
