import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../src/modules/auth/auth.service.js';

describe('AuthService (TDD Spec)', () => {
  const createDeps = () => {
    const usersService = {
      findByEmail: vi.fn(),
      findById: vi.fn(),
      createUser: vi.fn(),
    };
    const jwtService = {
      signAsync: vi.fn().mockResolvedValue('signed.jwt.token'),
    } as unknown as JwtService;
    const tx = {
      user: { create: vi.fn() },
      auditLog: { create: vi.fn().mockResolvedValue(undefined) },
    };
    const prisma = {
      $transaction: vi
        .fn()
        .mockImplementation(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    };
    const configService = {
      get: vi.fn((key: string, fallback?: string) => {
        if (key === 'JWT_EXPIRES_IN') return '1h';
        return fallback;
      }),
    };

    const service = new AuthService(
      usersService as never,
      jwtService,
      prisma as never,
      configService as never,
    );

    return { service, usersService, jwtService, tx, prisma };
  };

  it('registers a new USER with an Argon2id password hash and never leaks passwordHash', async () => {
    const { service, usersService, tx } = createDeps();
    usersService.findByEmail.mockResolvedValue(null);
    tx.user.create.mockImplementation(
      async ({ data }: { data: { email: string; name: string; passwordHash: string } }) => ({
        id: 'user-1',
        email: data.email,
        name: data.name,
        passwordHash: data.passwordHash,
        role: 'USER',
        createdAt: new Date('2026-12-12T00:00:00Z'),
      }),
    );

    const result = await service.register(
      {
        name: 'Aarav Mehta',
        email: 'AARAV@Example.com',
        password: 'CorrectHorseBattery99!',
      },
      'req-1',
    );

    expect(usersService.findByEmail).toHaveBeenCalledWith('aarav@example.com');
    const createdArg = tx.user.create.mock.calls[0]?.[0]?.data as {
      passwordHash: string;
      role: string;
    };
    expect(createdArg.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(createdArg.passwordHash).not.toContain('CorrectHorseBattery99!');
    expect(createdArg.role).toBe('USER');
    expect(result.accessToken).toBe('signed.jwt.token');
    expect(result.user).toEqual({
      id: 'user-1',
      name: 'Aarav Mehta',
      email: 'aarav@example.com',
      role: 'USER',
    });
    expect('passwordHash' in result.user).toBe(false);
  });

  it('rejects duplicate email registration with ConflictException', async () => {
    const { service, usersService } = createDeps();
    usersService.findByEmail.mockResolvedValue({
      id: 'existing-1',
      email: 'dup@example.com',
    });

    await expect(
      service.register({ name: 'Dup User', email: 'dup@example.com', password: 'Password123!' }),
    ).rejects.toThrow(ConflictException);
  });

  it('logs in with valid Argon2id credentials and rejects wrong passwords with generic UnauthorizedException', async () => {
    const { service, usersService } = createDeps();
    const passwordHash = await service.hashPassword('ValidSecret123!');
    usersService.findByEmail.mockResolvedValue({
      id: 'user-2',
      email: 'valid@example.com',
      name: 'Valid User',
      passwordHash,
      role: 'USER',
    });

    const loginOk = await service.login({
      email: 'VALID@example.com',
      password: 'ValidSecret123!',
    });
    expect(loginOk.accessToken).toBe('signed.jwt.token');
    expect(loginOk.user.email).toBe('valid@example.com');

    await expect(
      service.login({ email: 'valid@example.com', password: 'WrongPassword!' }),
    ).rejects.toThrow(UnauthorizedException);

    usersService.findByEmail.mockResolvedValue(null);
    await expect(
      service.login({ email: 'nobody@example.com', password: 'AnyPassword!' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
