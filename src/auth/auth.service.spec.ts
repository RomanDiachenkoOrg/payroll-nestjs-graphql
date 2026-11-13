import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const hash = bcrypt.hashSync('Passw0rd!', 4);
  const user = { id: 1, email: 'admin@acme.test', passwordHash: hash, role: 'ADMIN', employeeId: null, departmentId: null, active: true };
  let prisma: { user: { findUnique: jest.Mock; update: jest.Mock } };
  let service: AuthService;
  const jwt = new JwtService({ secret: 'test', signOptions: { expiresIn: '1h' } });

  beforeEach(() => {
    prisma = { user: { findUnique: jest.fn(), update: jest.fn() } };
    const audit = { log: jest.fn() } as unknown as AuditService;
    service = new AuthService(prisma as unknown as PrismaService, jwt, audit);
  });

  it.each([
    ['wrong password', user, 'nope'],
    ['unknown user', null, 'Passw0rd!'],
    ['inactive user', { ...user, active: false }, 'Passw0rd!'],
  ])('rejects %s', async (_name, found, password) => {
    prisma.user.findUnique.mockResolvedValue(found);
    await expect(service.validateCredentials('admin@acme.test', password)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('issues a token that resolves back to the user', async () => {
    prisma.user.findUnique.mockResolvedValue(user);
    const result = await service.login('Admin@Acme.test ', 'Passw0rd!');
    expect(result.user.email).toBe('admin@acme.test');
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'admin@acme.test' } });

    const resolved = await service.userFromToken(result.accessToken);
    expect(resolved).toMatchObject({ id: 1, role: 'ADMIN' });
  });

  it('returns null for a tampered token', async () => {
    expect(await service.userFromToken('not.a.token')).toBeNull();
  });
});
