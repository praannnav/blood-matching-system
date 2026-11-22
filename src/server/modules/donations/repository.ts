import { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq, desc } from 'drizzle-orm';
import * as schema from '../../../db/schema';

export type DonationRecord = typeof schema.donations.$inferSelect;
export type NewDonationRecord = typeof schema.donations.$inferInsert;

export interface DonationRepository {
  findById(id: string): Promise<DonationRecord | null>;
  findByDonorId(donorId: string): Promise<DonationRecord[]>;
  create(record: NewDonationRecord): Promise<DonationRecord>;
  listAll(): Promise<DonationRecord[]>;
}

export class D1DonationRepository implements DonationRepository {
  constructor(private db: DrizzleD1Database<typeof schema>) {}

  async findById(id: string): Promise<DonationRecord | null> {
    const res = await this.db.select().from(schema.donations).where(eq(schema.donations.id, id)).get();
    return res || null;
  }

  async findByDonorId(donorId: string): Promise<DonationRecord[]> {
    return this.db.select()
      .from(schema.donations)
      .where(eq(schema.donations.donorId, donorId))
      .orderBy(desc(schema.donations.donationDate))
      .all();
  }

  async create(record: NewDonationRecord): Promise<DonationRecord> {
    return this.db.insert(schema.donations).values(record).returning().get();
  }

  async listAll(): Promise<DonationRecord[]> {
    return this.db.select().from(schema.donations).orderBy(desc(schema.donations.donationDate)).all();
  }
}

export class InMemoryDonationRepository implements DonationRepository {
  private donations: Map<string, DonationRecord> = new Map();

  async findById(id: string): Promise<DonationRecord | null> {
    return this.donations.get(id) || null;
  }

  async findByDonorId(donorId: string): Promise<DonationRecord[]> {
    return Array.from(this.donations.values())
      .filter(d => d.donorId === donorId)
      .sort((a, b) => b.donationDate.getTime() - a.donationDate.getTime());
  }

  async create(record: NewDonationRecord): Promise<DonationRecord> {
    const item: DonationRecord = {
      ...record,
      unitsDonated: record.unitsDonated ?? 1.0,
      status: record.status ?? 'COMPLETED',
      hospitalId: record.hospitalId || null,
      bloodBankId: record.bloodBankId || null,
      requestId: record.requestId || null,
      notes: record.notes || null,
      recordedBy: record.recordedBy || null,
      createdAt: record.createdAt || new Date(),
    };
    this.donations.set(item.id, item);
    return item;
  }

  async listAll(): Promise<DonationRecord[]> {
    return Array.from(this.donations.values()).sort((a, b) => b.donationDate.getTime() - a.donationDate.getTime());
  }
}
