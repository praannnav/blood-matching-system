import { DrizzleD1Database } from 'drizzle-orm/d1';
import { desc } from 'drizzle-orm';
import * as schema from '../../../db/schema';

export type AuditLogRecord = typeof schema.auditLogs.$inferSelect;
export type NewAuditLogRecord = typeof schema.auditLogs.$inferInsert;

export interface AuditRepository {
  create(log: NewAuditLogRecord): Promise<AuditLogRecord>;
  listRecent(limit?: number): Promise<AuditLogRecord[]>;
}

export class D1AuditRepository implements AuditRepository {
  constructor(private db: DrizzleD1Database<typeof schema>) {}

  async create(log: NewAuditLogRecord): Promise<AuditLogRecord> {
    return this.db.insert(schema.auditLogs).values(log).returning().get();
  }

  async listRecent(limit = 100): Promise<AuditLogRecord[]> {
    return this.db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.createdAt)).limit(limit).all();
  }
}

export class InMemoryAuditRepository implements AuditRepository {
  private logs: AuditLogRecord[] = [];

  async create(log: NewAuditLogRecord): Promise<AuditLogRecord> {
    const record: AuditLogRecord = {
      ...log,
      actorId: log.actorId || null,
      details: log.details || null,
      ipAddress: log.ipAddress || null,
      createdAt: log.createdAt || new Date(),
    };
    this.logs.unshift(record);
    return record;
  }

  async listRecent(limit = 100): Promise<AuditLogRecord[]> {
    return this.logs.slice(0, limit);
  }
}
