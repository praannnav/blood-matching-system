import { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import * as schema from '../../../db/schema';
import { BloodGroup } from '../../../shared/schemas/request';

export type DonorProfileRecord = typeof schema.donorProfiles.$inferSelect;
export type NewDonorProfileRecord = typeof schema.donorProfiles.$inferInsert;

export interface DonorRepository {
  findById(id: string): Promise<DonorProfileRecord | null>;
  findByUserId(userId: string): Promise<DonorProfileRecord | null>;
  create(profile: NewDonorProfileRecord): Promise<DonorProfileRecord>;
  update(id: string, updates: Partial<NewDonorProfileRecord>): Promise<DonorProfileRecord | null>;
  findAvailableByBloodGroups(bloodGroups: BloodGroup[]): Promise<DonorProfileRecord[]>;
  listAll(): Promise<DonorProfileRecord[]>;
}

export class D1DonorRepository implements DonorRepository {
  constructor(private db: DrizzleD1Database<typeof schema>) {}

  async findById(id: string): Promise<DonorProfileRecord | null> {
    const res = await this.db.select().from(schema.donorProfiles).where(eq(schema.donorProfiles.id, id)).get();
    return res || null;
  }

  async findByUserId(userId: string): Promise<DonorProfileRecord | null> {
    const res = await this.db.select().from(schema.donorProfiles).where(eq(schema.donorProfiles.userId, userId)).get();
    return res || null;
  }

  async create(profile: NewDonorProfileRecord): Promise<DonorProfileRecord> {
    return this.db.insert(schema.donorProfiles).values(profile).returning().get();
  }

  async update(id: string, updates: Partial<NewDonorProfileRecord>): Promise<DonorProfileRecord | null> {
    const res = await this.db.update(schema.donorProfiles)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(schema.donorProfiles.id, id))
      .returning()
      .get();
    return res || null;
  }

  async findAvailableByBloodGroups(bloodGroups: BloodGroup[]): Promise<DonorProfileRecord[]> {
    if (bloodGroups.length === 0) return [];
    const all = await this.db.select().from(schema.donorProfiles).where(eq(schema.donorProfiles.isAvailable, true)).all();
    return all.filter(d => bloodGroups.includes(d.bloodGroup as BloodGroup));
  }

  async listAll(): Promise<DonorProfileRecord[]> {
    return this.db.select().from(schema.donorProfiles).all();
  }
}

export class InMemoryDonorRepository implements DonorRepository {
  private profiles: Map<string, DonorProfileRecord> = new Map();

  async findById(id: string): Promise<DonorProfileRecord | null> {
    return this.profiles.get(id) || null;
  }

  async findByUserId(userId: string): Promise<DonorProfileRecord | null> {
    for (const p of this.profiles.values()) {
      if (p.userId === userId) return p;
    }
    return null;
  }

  async create(profile: NewDonorProfileRecord): Promise<DonorProfileRecord> {
    const record: DonorProfileRecord = {
      ...profile,
      isAvailable: profile.isAvailable ?? true,
      latitude: profile.latitude ?? null,
      longitude: profile.longitude ?? null,
      locationUpdated: profile.locationUpdated ?? null,
      whatsappNumber: profile.whatsappNumber ?? null,
      pushSubscription: profile.pushSubscription ?? null,
      responseHistoryScore: profile.responseHistoryScore ?? 0.5,
      createdAt: profile.createdAt || new Date(),
      updatedAt: profile.updatedAt || new Date(),
    };
    this.profiles.set(record.id, record);
    return record;
  }

  async update(id: string, updates: Partial<NewDonorProfileRecord>): Promise<DonorProfileRecord | null> {
    const existing = this.profiles.get(id);
    if (!existing) return null;
    const updated: DonorProfileRecord = {
      ...existing,
      ...updates,
      updatedAt: new Date(),
    };
    this.profiles.set(id, updated);
    return updated;
  }

  async findAvailableByBloodGroups(bloodGroups: BloodGroup[]): Promise<DonorProfileRecord[]> {
    return Array.from(this.profiles.values()).filter(
      p => p.isAvailable && bloodGroups.includes(p.bloodGroup as BloodGroup)
    );
  }

  async listAll(): Promise<DonorProfileRecord[]> {
    return Array.from(this.profiles.values());
  }
}
