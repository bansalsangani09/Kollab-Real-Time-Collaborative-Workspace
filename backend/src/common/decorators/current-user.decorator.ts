import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const CurrentUser = createParamDecorator((key: string | undefined, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest<{ user?: Record<string, unknown> }>();
  return key ? request.user?.[key] : request.user;
});
