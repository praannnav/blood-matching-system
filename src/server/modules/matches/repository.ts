import { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq, desc } from 'drizzle-orm';
import * as schema from '../../../db/schema';
import { MatchStatus } from '../../../shared/schemas/match';

export type DonorMatchRecord = typeof schema.donorMatches.$inferSelect;
export type NewDonorMatchRecord = typeof schema.donorMatches.$inferInsert;

export interface MatchRepository {
  findById(id: string): Promise<DonorMatchRecord | null>;
  findByRequestId(requestId: string): Promise<DonorMatchRecord[]>;
  findByDonorId(donorId: string): Promise<DonorMatchRecord[]>;
  create(match: NewDonorMatchRecord): Promise<DonorMatchRecord>;
  createBatch(matches: NewDonorMatchRecord[]): Promise<DonorMatchRecord[]>;
  updateStatus(
    id: string,
    status: MatchStatus,
    respondedAt?: Date,
    donationId?: string
  ): Promise<DonorMatchRecord | null>;
  listAll(): Promise<DonorMatchRecord[]>;
}

export class D1MatchRepository implements MatchRepository {
  constructor(private db: DrizzleD1Database<typeof schema>) {}

  async findById(id: string): Promise<DonorMatchRecord | null> {
    const res = await this.db.select().from(schema.donorMatches).where(eq(schema.donorMatches.id, id)).get();
    return res || null;
  }

  async findByRequestId(requestId: string): Promise<DonorMatchRecord[]> {
    return this.db.select()
      .from(schema.donorMatches)
      .where(eq(schema.donorMatches.requestId, requestId))
      .orderBy(desc(schema.donorMatches.rankScore))
      .all();
  }

  async findByDonorId(donorId: string): Promise<DonorMatchRecord[]> {
    return this.db.select()
      .from(schema.donorMatches)
      .where(eq(schema.donorMatches.donorId, donorId))
      .orderBy(desc(schema.donorMatches.createdAt))
      .all();
  }

  async create(match: NewDonorMatchRecord): Promise<DonorMatchRecord> {
    return this.db.insert(schema.donorMatches).values(match).returning().get();
  }

  async createBatch(matches: NewDonorMatchRecord[]): Promise<DonorMatchRecord[]> {
    if (matches.length === 0) return [];
    return this.db.insert(schema.donorMatches).values(matches).returning().all();
  }

  async updateStatus(
    id: string,
    status: MatchStatus,
    respondedAt?: Date,
    donationId?: string
  ): Promise<DonorMatchRecord | null> {
    const res = await this.db.update(schema.donorMatches)
      .set({
        status,
        respondedAt: respondedAt || new Date(),
        donationId: donationId || null,
      })
      .where(eq(schema.donorMatches.id, id))
      .returning()
      .get();
    return res || null;
  }

  async listAll(): Promise<DonorMatchRecord[]> {
    return this.db.select().from(schema.donorMatches).all();
  }
}

export class InMemoryMatchRepository implements MatchRepository {
  private matches: Map<string, DonorMatchRecord> = new Map();

  async findById(id: string): Promise<DonorMatchRecord | null> {
    return this.matches.get(id) || null;
  }

  async findByRequestId(requestId: string): Promise<DonorMatchRecord[]> {
    return Array.from(this.matches.values())
      .filter(m => m.requestId === requestId)
      .sort((a, b) => (b.rankScore || 0) - (a.rankScore || 0));
  }

  async findByDonorId(donorId: string): Promise<DonorMatchRecord[]> {
    return Array.from(this.matches.values())
      .filter(m => m.donorId === donorId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async create(match: NewDonorMatchRecord): Promise<DonorMatchRecord> {
    const record: DonorMatchRecord = {
      ...match,
      distanceKm: match.distanceKm ?? null,
      compatibilityScore: match.compatibilityScore ?? null,
      rankScore: match.rankScore ?? null,
      status: match.status ?? 'NOTIFIED',
      notifiedAt: match.notifiedAt ?? new Date(),
      respondedAt: match.respondedAt ?? null,
      donationId: match.donationId ?? null,
      createdAt: match.createdAt || new Date(),
    };
    this.matches.set(record.id, record);
    return record;
  }

  async createBatch(matches: NewDonorMatchRecord[]): Promise<DonorMatchRecord[]> {
    const results: DonorMatchRecord[] = [];
    for (const m of matches) {
      results.push(await this.create(m));
    }
    return results;
  }

  async updateStatus(
    id: string,
    status: MatchStatus,
    respondedAt?: Date,
    donationId?: string
  ): Promise<DonorMatchRecord | null> {
    const existing = this.matches.get(id);
    if (!existing) return null;
    const updated: DonorMatchRecord = {
      ...existing,
      status,
      respondedAt: respondedAt || new Date(),
      donationId: donationId || existing.donationId,
    };
    this.matches.set(id, updated);
    return updated;
  }

  async listAll(): Promise<DonorMatchRecord[]> {
    return Array.from(this.matches.values());
  }
}
