import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, User } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

const safeUserSelect = { id: true, name: true, email: true, avatarUrl: true, createdAt: true, updatedAt: true } as const;
type SafeUser = Pick<User, keyof typeof safeUserSelect>;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService, private readonly config: ConfigService) {}

  async register(dto: RegisterDto) {
    const email = this.normalizeEmail(dto.email);
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('An account with this email already exists');
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.user.create({ data: { name: dto.name.trim(), email, passwordHash }, select: safeUserSelect });
    return this.issueSession(user);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: this.normalizeEmail(dto.email) } });
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) throw new UnauthorizedException('Invalid credentials');
    return this.issueSession(user);
  }

  async refresh(rawToken: string) {
    const tokenHash = this.hashToken(rawToken);
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash }, include: { user: { select: safeUserSelect } } });
    if (!stored || stored.revokedAt || stored.expiresAt <= new Date()) throw new UnauthorizedException('Invalid refresh token');
    const next = await this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
      return this.createRefreshToken(tx, stored.user);
    });
    return { user: stored.user, accessToken: this.createAccessToken(stored.user), refreshToken: next.rawToken };
  }

  async logout(rawToken?: string) {
    if (rawToken) await this.prisma.refreshToken.updateMany({ where: { tokenHash: this.hashToken(rawToken), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async me(userId: string) { return this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: safeUserSelect }); }

  private async issueSession(user: SafeUser) {
    const refresh = await this.createRefreshToken(this.prisma, user);
    return { user, accessToken: this.createAccessToken(user), refreshToken: refresh.rawToken };
  }

  private createAccessToken(user: SafeUser) {
    return this.jwt.sign({ sub: user.id, email: user.email }, { secret: this.config.getOrThrow<string>('jwtAccessSecret'), expiresIn: this.config.get<string>('jwtAccessExpiresIn', '15m') });
  }

  private async createRefreshToken(client: PrismaService | Prisma.TransactionClient, user: SafeUser) {
    const rawToken = randomBytes(48).toString('hex');
    const expiresAt = new Date(Date.now() + this.durationMs(this.config.get<string>('jwtRefreshExpiresIn', '7d')));
    await client.refreshToken.create({ data: { userId: user.id, tokenHash: this.hashToken(rawToken), expiresAt } });
    return { rawToken, expiresAt };
  }

  private normalizeEmail(email: string) { return email.trim().toLowerCase(); }
  private hashToken(token: string) { return createHash('sha256').update(token).digest('hex'); }
  private durationMs(value: string) { const match = /^(\d+)([smhd])$/.exec(value); if (!match) throw new Error('Invalid token duration'); const units = { s: 1000, m: 60000, h: 3600000, d: 86400000 }; return Number(match[1]) * units[match[2] as keyof typeof units]; }
}
