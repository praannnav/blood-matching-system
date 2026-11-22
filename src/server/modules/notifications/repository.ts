import { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq, desc } from 'drizzle-orm';
import * as schema from '../../../db/schema';

export type NotificationRecord = typeof schema.notifications.$inferSelect;
export type NewNotificationRecord = typeof schema.notifications.$inferInsert;

export interface NotificationRepository {
  findById(id: string): Promise<NotificationRecord | null>;
  create(record: NewNotificationRecord): Promise<NotificationRecord>;
  updateStatus(
    id: string,
    status: 'PENDING' | 'SENT' | 'DELIVERED' | 'FAILED' | 'RETRYING',
    errorMsg?: string
  ): Promise<NotificationRecord | null>;
  listByUserId(userId: string): Promise<NotificationRecord[]>;
  listPending(): Promise<NotificationRecord[]>;
}

export class D1NotificationRepository implements NotificationRepository {
  constructor(private db: DrizzleD1Database<typeof schema>) {}

  async findById(id: string): Promise<NotificationRecord | null> {
    const res = await this.db.select().from(schema.notifications).where(eq(schema.notifications.id, id)).get();
    return res || null;
  }

  async create(record: NewNotificationRecord): Promise<NotificationRecord> {
    return this.db.insert(schema.notifications).values(record).returning().get();
  }

  async updateStatus(
    id: string,
    status: 'PENDING' | 'SENT' | 'DELIVERED' | 'FAILED' | 'RETRYING',
    errorMsg?: string
  ): Promise<NotificationRecord | null> {
    const res = await this.db.update(schema.notifications)
      .set({
        status,
        sentAt: status === 'SENT' ? new Date() : undefined,
        deliveredAt: status === 'DELIVERED' ? new Date() : undefined,
        errorMsg: errorMsg || null,
      })
      .where(eq(schema.notifications.id, id))
      .returning()
      .get();
    return res || null;
  }

  async listByUserId(userId: string): Promise<NotificationRecord[]> {
    return this.db.select()
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, userId))
      .orderBy(desc(schema.notifications.createdAt))
      .all();
  }

  async listPending(): Promise<NotificationRecord[]> {
    return this.db.select()
      .from(schema.notifications)
      .where(eq(schema.notifications.status, 'PENDING'))
      .all();
  }
}

export class InMemoryNotificationRepository implements NotificationRepository {
  private notifications: Map<string, NotificationRecord> = new Map();

  async findById(id: string): Promise<NotificationRecord | null> {
    return this.notifications.get(id) || null;
  }

  async create(record: NewNotificationRecord): Promise<NotificationRecord> {
    const item: NotificationRecord = {
      ...record,
      userId: record.userId || null,
      matchId: record.matchId || null,
      requestId: record.requestId || null,
      status: record.status || 'PENDING',
      payload: record.payload || null,
      sentAt: record.sentAt || null,
      deliveredAt: record.deliveredAt || null,
      retryCount: record.retryCount ?? 0,
      errorMsg: record.errorMsg || null,
      createdAt: record.createdAt || new Date(),
    };
    this.notifications.set(item.id, item);
    return item;
  }

  async updateStatus(
    id: string,
    status: 'PENDING' | 'SENT' | 'DELIVERED' | 'FAILED' | 'RETRYING',
    errorMsg?: string
  ): Promise<NotificationRecord | null> {
    const existing = this.notifications.get(id);
    if (!existing) return null;
    const updated: NotificationRecord = {
      ...existing,
      status,
      sentAt: status === 'SENT' ? new Date() : existing.sentAt,
      deliveredAt: status === 'DELIVERED' ? new Date() : existing.deliveredAt,
      errorMsg: errorMsg || null,
    };
    this.notifications.set(id, updated);
    return updated;
  }

  async listByUserId(userId: string): Promise<NotificationRecord[]> {
    return Array.from(this.notifications.values())
      .filter(n => n.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async listPending(): Promise<NotificationRecord[]> {
    return Array.from(this.notifications.values()).filter(n => n.status === 'PENDING');
  }
}
