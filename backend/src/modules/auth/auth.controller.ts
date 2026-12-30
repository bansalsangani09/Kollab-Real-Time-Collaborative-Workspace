import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { randomBytes } from 'crypto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/auth.decorators';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

const refreshCookie = 'kollab_refresh_token';
const csrfCookie = 'kollab_csrf_token';
const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: false,
  path: '/api/auth',
};

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public() @Post('register') async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.register(dto));
  }
  @Public() @Post('login') async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.login(dto));
  }
  @Public() @Post('refresh') async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.assertCsrf(req);
    const token = req.cookies?.[refreshCookie];
    if (!token) throw new UnauthorizedException('Refresh token required');
    return this.respond(res, await this.auth.refresh(token));
  }
  @Public() @Post('logout') async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.assertCsrf(req);
    await this.auth.logout(req.cookies?.[refreshCookie]);
    res.clearCookie(refreshCookie, cookieOptions);
    res.clearCookie(csrfCookie, { path: '/' });
    res.clearCookie(csrfCookie, { path: '/api/auth' });
    return { success: true };
  }
  @Get('me') async me(@CurrentUser('sub') userId: string) {
    return this.auth.me(userId);
  }

  private respond(
    res: Response,
    session: { refreshToken: string; user: unknown; accessToken: string },
  ) {
    const csrf = randomBytes(24).toString('hex');
    res.cookie(refreshCookie, session.refreshToken, cookieOptions);
    res.clearCookie(csrfCookie, { path: '/api/auth' });
    res.cookie(csrfCookie, csrf, {
      httpOnly: false,
      sameSite: 'lax',
      secure: false,
      path: '/',
    });
    return {
      accessToken: session.accessToken,
      user: session.user,
      csrfToken: csrf,
    };
  }
  private assertCsrf(req: Request, required = true) {
    const csrfCookieValue = req.cookies?.[csrfCookie];
    const header = req.get('x-csrf-token');
    if (required && (!csrfCookieValue || !header || csrfCookieValue !== header))
      throw new UnauthorizedException('CSRF validation failed');
  }
}
