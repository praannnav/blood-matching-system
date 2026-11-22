import { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import * as schema from '../../../db/schema';

export type HospitalRecord = typeof schema.hospitals.$inferSelect;
export type NewHospitalRecord = typeof schema.hospitals.$inferInsert;

export interface HospitalRepository {
  findById(id: string): Promise<HospitalRecord | null>;
  create(hospital: NewHospitalRecord): Promise<HospitalRecord>;
  update(id: string, updates: Partial<NewHospitalRecord>): Promise<HospitalRecord | null>;
  listVerified(): Promise<HospitalRecord[]>;
  listAll(): Promise<HospitalRecord[]>;
}

export class D1HospitalRepository implements HospitalRepository {
  constructor(private db: DrizzleD1Database<typeof schema>) {}

  async findById(id: string): Promise<HospitalRecord | null> {
    const res = await this.db.select().from(schema.hospitals).where(eq(schema.hospitals.id, id)).get();
    return res || null;
  }

  async create(hospital: NewHospitalRecord): Promise<HospitalRecord> {
    return this.db.insert(schema.hospitals).values(hospital).returning().get();
  }

  async update(id: string, updates: Partial<NewHospitalRecord>): Promise<HospitalRecord | null> {
    const res = await this.db.update(schema.hospitals)
      .set(updates)
      .where(eq(schema.hospitals.id, id))
      .returning()
      .get();
    return res || null;
  }

  async listVerified(): Promise<HospitalRecord[]> {
    return this.db.select().from(schema.hospitals).where(eq(schema.hospitals.isVerified, true)).all();
  }

  async listAll(): Promise<HospitalRecord[]> {
    return this.db.select().from(schema.hospitals).all();
  }
}

export class InMemoryHospitalRepository implements HospitalRepository {
  private hospitals: Map<string, HospitalRecord> = new Map();

  async findById(id: string): Promise<HospitalRecord | null> {
    return this.hospitals.get(id) || null;
  }

  async create(hospital: NewHospitalRecord): Promise<HospitalRecord> {
    const record: HospitalRecord = {
      ...hospital,
      isVerified: hospital.isVerified ?? false,
      isActive: hospital.isActive ?? true,
      address: hospital.address,
      phone: hospital.phone,
      createdAt: hospital.createdAt || new Date(),
    };
    this.hospitals.set(record.id, record);
    return record;
  }

  async update(id: string, updates: Partial<NewHospitalRecord>): Promise<HospitalRecord | null> {
    const existing = this.hospitals.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...updates };
    this.hospitals.set(id, updated);
    return updated;
  }

  async listVerified(): Promise<HospitalRecord[]> {
    return Array.from(this.hospitals.values()).filter(h => h.isVerified && h.isActive);
  }

  async listAll(): Promise<HospitalRecord[]> {
    return Array.from(this.hospitals.values());
  }
}
