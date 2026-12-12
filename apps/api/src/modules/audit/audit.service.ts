import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'accesstoken',
  'access_token',
  'token',
  'secret',
  'authorization',
]);

export function redactSensitiveFields(value: unknown): unknown {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveFields(item));
  }
  const output: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      output[k] = '[REDACTED]';
    } else {
      output[k] = redactSensitiveFields(v);
    }
  }
  return output;
}

export interface AuditRecordInput {
  actorId?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId?: string;
  beforeState?: unknown;
  afterState?: unknown;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditRecordInput, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    await client.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorRole: input.actorRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        requestId: input.requestId ?? null,
        beforeState:
          input.beforeState !== undefined
            ? (redactSensitiveFields(input.beforeState) as Prisma.InputJsonValue)
            : undefined,
        afterState:
          input.afterState !== undefined
            ? (redactSensitiveFields(input.afterState) as Prisma.InputJsonValue)
            : undefined,
      },
    });
  }
}
