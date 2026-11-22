import { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq, desc } from 'drizzle-orm';
import * as schema from '../../../db/schema';
import { RequestStatus } from '../../../shared/schemas/request';

export type BloodRequestRecord = typeof schema.bloodRequests.$inferSelect;
export type NewBloodRequestRecord = typeof schema.bloodRequests.$inferInsert;

export interface RequestRepository {
  findById(id: string): Promise<BloodRequestRecord | null>;
  create(req: NewBloodRequestRecord): Promise<BloodRequestRecord>;
  listAll(): Promise<BloodRequestRecord[]>;
  listByHospital(hospitalId: string): Promise<BloodRequestRecord[]>;
  listByRequester(userId: string): Promise<BloodRequestRecord[]>;
  updateStatus(
    id: string,
    status: RequestStatus,
    verifiedBy?: string,
    verifiedAt?: Date
  ): Promise<BloodRequestRecord | null>;
  updateFulfillment(
    id: string,
    inventoryUnits: number,
    donorUnitsRequired: number,
    status: RequestStatus
  ): Promise<BloodRequestRecord | null>;
}

export class D1RequestRepository implements RequestRepository {
  constructor(private db: DrizzleD1Database<typeof schema>) {}

  async findById(id: string): Promise<BloodRequestRecord | null> {
    const res = await this.db.select().from(schema.bloodRequests).where(eq(schema.bloodRequests.id, id)).get();
    return res || null;
  }

  async create(req: NewBloodRequestRecord): Promise<BloodRequestRecord> {
    return this.db.insert(schema.bloodRequests).values(req).returning().get();
  }

  async listAll(): Promise<BloodRequestRecord[]> {
    return this.db.select().from(schema.bloodRequests).orderBy(desc(schema.bloodRequests.createdAt)).all();
  }

  async listByHospital(hospitalId: string): Promise<BloodRequestRecord[]> {
    return this.db.select()
      .from(schema.bloodRequests)
      .where(eq(schema.bloodRequests.hospitalId, hospitalId))
      .orderBy(desc(schema.bloodRequests.createdAt))
      .all();
  }

  async listByRequester(userId: string): Promise<BloodRequestRecord[]> {
    return this.db.select()
      .from(schema.bloodRequests)
      .where(eq(schema.bloodRequests.requesterId, userId))
      .orderBy(desc(schema.bloodRequests.createdAt))
      .all();
  }

  async updateStatus(
    id: string,
    status: RequestStatus,
    verifiedBy?: string,
    verifiedAt?: Date
  ): Promise<BloodRequestRecord | null> {
    const res = await this.db.update(schema.bloodRequests)
      .set({
        status,
        verifiedBy: verifiedBy || null,
        verifiedAt: verifiedAt || null,
        updatedAt: new Date(),
      })
      .where(eq(schema.bloodRequests.id, id))
      .returning()
      .get();
    return res || null;
  }

  async updateFulfillment(
    id: string,
    inventoryUnits: number,
    donorUnitsRequired: number,
    status: RequestStatus
  ): Promise<BloodRequestRecord | null> {
    const res = await this.db.update(schema.bloodRequests)
      .set({
        inventoryUnits,
        donorUnitsRequired,
        status,
        updatedAt: new Date(),
      })
      .where(eq(schema.bloodRequests.id, id))
      .returning()
      .get();
    return res || null;
  }
}

export class InMemoryRequestRepository implements RequestRepository {
  private requests: Map<string, BloodRequestRecord> = new Map();

  async findById(id: string): Promise<BloodRequestRecord | null> {
    return this.requests.get(id) || null;
  }

  async create(req: NewBloodRequestRecord): Promise<BloodRequestRecord> {
    const record: BloodRequestRecord = {
      ...req,
      patientName: req.patientName || null,
      requiredBy: req.requiredBy || null,
      status: req.status || 'PENDING',
      inventoryUnits: req.inventoryUnits ?? 0,
      donorUnitsRequired: req.donorUnitsRequired ?? 0,
      verifiedBy: req.verifiedBy || null,
      verifiedAt: req.verifiedAt || null,
      notes: req.notes || null,
      createdAt: req.createdAt || new Date(),
      updatedAt: req.updatedAt || new Date(),
    };
    this.requests.set(record.id, record);
    return record;
  }

  async listAll(): Promise<BloodRequestRecord[]> {
    return Array.from(this.requests.values()).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async listByHospital(hospitalId: string): Promise<BloodRequestRecord[]> {
    return Array.from(this.requests.values())
      .filter(r => r.hospitalId === hospitalId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async listByRequester(userId: string): Promise<BloodRequestRecord[]> {
    return Array.from(this.requests.values())
      .filter(r => r.requesterId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async updateStatus(
    id: string,
    status: RequestStatus,
    verifiedBy?: string,
    verifiedAt?: Date
  ): Promise<BloodRequestRecord | null> {
    const existing = this.requests.get(id);
    if (!existing) return null;
    const updated: BloodRequestRecord = {
      ...existing,
      status,
      verifiedBy: verifiedBy || existing.verifiedBy,
      verifiedAt: verifiedAt || existing.verifiedAt,
      updatedAt: new Date(),
    };
    this.requests.set(id, updated);
    return updated;
  }

  async updateFulfillment(
    id: string,
    inventoryUnits: number,
    donorUnitsRequired: number,
    status: RequestStatus
  ): Promise<BloodRequestRecord | null> {
    const existing = this.requests.get(id);
    if (!existing) return null;
    const updated: BloodRequestRecord = {
      ...existing,
      inventoryUnits,
      donorUnitsRequired,
      status,
      updatedAt: new Date(),
    };
    this.requests.set(id, updated);
    return updated;
  }
}
