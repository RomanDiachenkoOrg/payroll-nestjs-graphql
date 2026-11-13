import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { AuthUser, JwtPayload } from '../common/auth-user';
import { Role } from '../common/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AuthPayload, UserModel } from './auth.models';

export const INVALID_CREDENTIALS = 'Invalid email or password';

// Used to spend comparable time when the user does not exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  static hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 10);
  }

  toUserModel(u: { id: number; email: string; role: string; employeeId: number | null; departmentId: number | null; active: boolean; lastLoginAt?: Date | null }): UserModel {
    return { id: u.id, email: u.email, role: u.role as Role, employeeId: u.employeeId, departmentId: u.departmentId, active: u.active, lastLoginAt: u.lastLoginAt ?? null };
  }

  async validateCredentials(email: string, password: string): Promise<UserModel> {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok || !user.active) throw new UnauthorizedException(INVALID_CREDENTIALS);
    return this.toUserModel(user);
  }

  async login(email: string, password: string): Promise<AuthPayload> {
    const user = await this.validateCredentials(email, password);
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = await this.jwt.signAsync(payload);
    await this.audit.log({ ...user }, 'auth.login', 'user', user.id);
    return { accessToken, user };
  }

  /** Resolves a token into the current user, or null when invalid. */
  async userFromToken(token: string): Promise<AuthUser | null> {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      return null;
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.active) return null;
    return { id: user.id, email: user.email, role: user.role as Role, employeeId: user.employeeId, departmentId: user.departmentId };
  }

  async listUsers(): Promise<UserModel[]> {
    const users = await this.prisma.user.findMany({ orderBy: [{ role: 'asc' }, { email: 'asc' }] });
    return users.map((u) => this.toUserModel(u));
  }
}
