/* eslint-disable @typescript-eslint/no-explicit-any */
import * as bcrypt from 'bcrypt';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../src/modules/auth/auth.service';

describe('AuthService', () => {
  const user = { id: 'user-1', name: 'Ada', email: 'ada@example.com', avatarUrl: null, createdAt: new Date(), updatedAt: new Date() };
  let prisma: any;
  let jwt: any;
  let service: AuthService;

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn(), create: jest.fn(), findUniqueOrThrow: jest.fn() },
      refreshToken: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
      $transaction: jest.fn(async (callback: (tx: any) => unknown) => callback(prisma)),
    };
    jwt = { sign: jest.fn().mockReturnValue('access-token') };
    service = new AuthService(prisma, jwt, { get: jest.fn((key: string, fallback?: string) => ({ jwtAccessExpiresIn: '15m', jwtRefreshExpiresIn: '7d' }[key] ?? fallback)), getOrThrow: jest.fn((key: string) => key) } as any);
  });

  it('registers a user and returns safe session data', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue(user);
    prisma.refreshToken.create.mockResolvedValue({});
    const result = await service.register({ name: 'Ada', email: ' ADA@EXAMPLE.COM ', password: 'password123' });
    expect(prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ email: 'ada@example.com' }) }));
    expect(result).toEqual(expect.objectContaining({ accessToken: 'access-token', user }));
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('rejects duplicate email registration', async () => {
    prisma.user.findUnique.mockResolvedValue(user);
    await expect(service.register({ name: 'Ada', email: 'ada@example.com', password: 'password123' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('logs in with a valid password and rejects an incorrect password', async () => {
    const passwordHash = await bcrypt.hash('password123', 4);
    prisma.user.findUnique.mockResolvedValue({ ...user, passwordHash });
    prisma.refreshToken.create.mockResolvedValue({});
    await expect(service.login({ email: 'ada@example.com', password: 'password123' })).resolves.toEqual(expect.objectContaining({ accessToken: 'access-token' }));
    await expect(service.login({ email: 'ada@example.com', password: 'wrong-password' })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rotates a valid refresh token and rejects revoked tokens', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({ id: 'refresh-1', revokedAt: null, expiresAt: new Date(Date.now() + 10000), user });
    prisma.refreshToken.create.mockResolvedValue({});
    await expect(service.refresh('old-token')).resolves.toEqual(expect.objectContaining({ accessToken: 'access-token', user }));
    expect(prisma.refreshToken.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'refresh-1' }, data: { revokedAt: expect.any(Date) } }));
    prisma.refreshToken.findUnique.mockResolvedValue({ id: 'refresh-1', revokedAt: new Date(), expiresAt: new Date(Date.now() + 10000), user });
    await expect(service.refresh('old-token')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('revokes a refresh token on logout', async () => {
    await service.logout('refresh-token');
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { revokedAt: expect.any(Date) } }));
  });
});
