import { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import * as schema from '../../../db/schema';

export type UserRecord = typeof schema.users.$inferSelect;
export type NewUserRecord = typeof schema.users.$inferInsert;

export interface UserRepository {
  findById(id: string): Promise<UserRecord | null>;
  findByEmail(email: string): Promise<UserRecord | null>;
  create(user: NewUserRecord): Promise<UserRecord>;
  update(id: string, updates: Partial<NewUserRecord>): Promise<UserRecord | null>;
  listAll(): Promise<UserRecord[]>;
}

export class D1UserRepository implements UserRepository {
  constructor(private db: DrizzleD1Database<typeof schema>) {}

  async findById(id: string): Promise<UserRecord | null> {
    const res = await this.db.select().from(schema.users).where(eq(schema.users.id, id)).get();
    return res || null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const res = await this.db.select().from(schema.users).where(eq(schema.users.email, email.toLowerCase().trim())).get();
    return res || null;
  }

  async create(user: NewUserRecord): Promise<UserRecord> {
    const inserted = await this.db.insert(schema.users).values({
      ...user,
      email: user.email.toLowerCase().trim(),
    }).returning().get();
    return inserted;
  }

  async update(id: string, updates: Partial<NewUserRecord>): Promise<UserRecord | null> {
    const updated = await this.db.update(schema.users)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(schema.users.id, id))
      .returning()
      .get();
    return updated || null;
  }

  async listAll(): Promise<UserRecord[]> {
    return this.db.select().from(schema.users).all();
  }
}

export class InMemoryUserRepository implements UserRepository {
  private users: Map<string, UserRecord> = new Map();

  async findById(id: string): Promise<UserRecord | null> {
    return this.users.get(id) || null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.toLowerCase().trim();
    for (const u of this.users.values()) {
      if (u.email === normalized) return u;
    }
    return null;
  }

  async create(user: NewUserRecord): Promise<UserRecord> {
    const record: UserRecord = {
      ...user,
      email: user.email.toLowerCase().trim(),
      phone: user.phone || null,
      isActive: user.isActive ?? true,
      isVerified: user.isVerified ?? false,
      createdAt: user.createdAt || new Date(),
      updatedAt: user.updatedAt || new Date(),
    };
    this.users.set(record.id, record);
    return record;
  }

  async update(id: string, updates: Partial<NewUserRecord>): Promise<UserRecord | null> {
    const existing = this.users.get(id);
    if (!existing) return null;
    const updated: UserRecord = {
      ...existing,
      ...updates,
      updatedAt: new Date(),
    };
    this.users.set(id, updated);
    return updated;
  }

  async listAll(): Promise<UserRecord[]> {
    return Array.from(this.users.values());
  }
}
