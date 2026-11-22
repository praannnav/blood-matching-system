import { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import * as schema from '../../../db/schema';

export type BloodBankRecord = typeof schema.bloodBanks.$inferSelect;
export type NewBloodBankRecord = typeof schema.bloodBanks.$inferInsert;

export interface BloodBankRepository {
  findById(id: string): Promise<BloodBankRecord | null>;
  create(bank: NewBloodBankRecord): Promise<BloodBankRecord>;
  update(id: string, updates: Partial<NewBloodBankRecord>): Promise<BloodBankRecord | null>;
  listVerified(): Promise<BloodBankRecord[]>;
  listAll(): Promise<BloodBankRecord[]>;
}

export class D1BloodBankRepository implements BloodBankRepository {
  constructor(private db: DrizzleD1Database<typeof schema>) {}

  async findById(id: string): Promise<BloodBankRecord | null> {
    const res = await this.db.select().from(schema.bloodBanks).where(eq(schema.bloodBanks.id, id)).get();
    return res || null;
  }

  async create(bank: NewBloodBankRecord): Promise<BloodBankRecord> {
    return this.db.insert(schema.bloodBanks).values(bank).returning().get();
  }

  async update(id: string, updates: Partial<NewBloodBankRecord>): Promise<BloodBankRecord | null> {
    const res = await this.db.update(schema.bloodBanks)
      .set(updates)
      .where(eq(schema.bloodBanks.id, id))
      .returning()
      .get();
    return res || null;
  }

  async listVerified(): Promise<BloodBankRecord[]> {
    return this.db.select().from(schema.bloodBanks).where(eq(schema.bloodBanks.isVerified, true)).all();
  }

  async listAll(): Promise<BloodBankRecord[]> {
    return this.db.select().from(schema.bloodBanks).all();
  }
}

export class InMemoryBloodBankRepository implements BloodBankRepository {
  private banks: Map<string, BloodBankRecord> = new Map();

  async findById(id: string): Promise<BloodBankRecord | null> {
    return this.banks.get(id) || null;
  }

  async create(bank: NewBloodBankRecord): Promise<BloodBankRecord> {
    const record: BloodBankRecord = {
      ...bank,
      hospitalId: bank.hospitalId || null,
      isVerified: bank.isVerified ?? false,
      isActive: bank.isActive ?? true,
      address: bank.address,
      phone: bank.phone,
      createdAt: bank.createdAt || new Date(),
    };
    this.banks.set(record.id, record);
    return record;
  }

  async update(id: string, updates: Partial<NewBloodBankRecord>): Promise<BloodBankRecord | null> {
    const existing = this.banks.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...updates };
    this.banks.set(id, updated);
    return updated;
  }

  async listVerified(): Promise<BloodBankRecord[]> {
    return Array.from(this.banks.values()).filter(b => b.isVerified && b.isActive);
  }

  async listAll(): Promise<BloodBankRecord[]> {
    return Array.from(this.banks.values());
  }
}
