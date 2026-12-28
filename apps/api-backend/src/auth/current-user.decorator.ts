import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** The authenticated user's id, taken from the verified JWT (never from the request body). */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  return ctx.switchToHttp().getRequest().user?.id;
});
