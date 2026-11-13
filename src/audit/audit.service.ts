import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { AuditFilterInput, AuditLogEntry } from './audit.model';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(user: AuthUser | null, action: string, entity: string, entityId?: number | null, details = ''): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: user?.id ?? null,
          actor: user?.email ?? 'system',
          action,
          entity,
          entityId: entityId ?? null,
          details,
        },
      });
    } catch (err) {
      this.logger.error(`Failed to write audit entry ${action}: ${(err as Error).message}`);
    }
  }

  async list(filter: AuditFilterInput = {}): Promise<AuditLogEntry[]> {
    const where: Prisma.AuditLogWhereInput = {};
    if (filter.action) where.action = filter.action;
    if (filter.entity) where.entity = filter.entity;
    if (filter.actor) where.actor = { contains: filter.actor };
    return this.prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: Math.min(filter.limit ?? 100, 500),
    });
  }

  async actions(): Promise<string[]> {
    const rows = await this.prisma.auditLog.findMany({ distinct: ['action'], select: { action: true }, orderBy: { action: 'asc' } });
    return rows.map((r) => r.action);
  }
}
