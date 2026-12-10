import { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq, and, sql } from 'drizzle-orm';
import * as schema from '../../../db/schema';
import { BloodGroup, ComponentType } from '../../../shared/schemas/request';

export type BloodInventoryRecord = typeof schema.bloodInventory.$inferSelect;
export type NewBloodInventoryRecord = typeof schema.bloodInventory.$inferInsert;
export type InventoryReservationRecord = typeof schema.inventoryReservations.$inferSelect;

export interface InventoryRepository {
  findById(id: string): Promise<BloodInventoryRecord | null>;
  findByBankAndBloodGroup(
    bloodBankId: string,
    bloodGroup: BloodGroup,
    componentType: ComponentType
  ): Promise<BloodInventoryRecord | null>;
  listByBloodBank(bloodBankId: string): Promise<BloodInventoryRecord[]>;
  listAll(filters?: { bloodGroup?: BloodGroup; componentType?: ComponentType }): Promise<BloodInventoryRecord[]>;
  createOrUpdate(item: NewBloodInventoryRecord): Promise<BloodInventoryRecord>;
  reserve(
    inventoryId: string,
    requestId: string,
    unitsToReserve: number
  ): Promise<{ success: boolean; reservedUnits: number; reservationId?: string }>;
  releaseReservation(reservationId: string): Promise<boolean>;
  consumeReservation(reservationId: string): Promise<boolean>;
  getReservationsByRequestId(requestId: string): Promise<InventoryReservationRecord[]>;
}

export class D1InventoryRepository implements InventoryRepository {
  constructor(private db: DrizzleD1Database<typeof schema>) {}

  async findById(id: string): Promise<BloodInventoryRecord | null> {
    const res = await this.db.select().from(schema.bloodInventory).where(eq(schema.bloodInventory.id, id)).get();
    return res || null;
  }

  async findByBankAndBloodGroup(
    bloodBankId: string,
    bloodGroup: BloodGroup,
    componentType: ComponentType
  ): Promise<BloodInventoryRecord | null> {
    const res = await this.db.select()
      .from(schema.bloodInventory)
      .where(
        and(
          eq(schema.bloodInventory.bloodBankId, bloodBankId),
          eq(schema.bloodInventory.bloodGroup, bloodGroup),
          eq(schema.bloodInventory.componentType, componentType)
        )
      )
      .get();
    return res || null;
  }

  async listByBloodBank(bloodBankId: string): Promise<BloodInventoryRecord[]> {
    return this.db.select()
      .from(schema.bloodInventory)
      .where(eq(schema.bloodInventory.bloodBankId, bloodBankId))
      .all();
  }

  async listAll(filters?: { bloodGroup?: BloodGroup; componentType?: ComponentType }): Promise<BloodInventoryRecord[]> {
    const conditions = [];
    if (filters?.bloodGroup) {
      conditions.push(eq(schema.bloodInventory.bloodGroup, filters.bloodGroup));
    }
    if (filters?.componentType) {
      conditions.push(eq(schema.bloodInventory.componentType, filters.componentType));
    }
    if (conditions.length > 0) {
      return this.db.select().from(schema.bloodInventory).where(and(...conditions)).all();
    }
    return this.db.select().from(schema.bloodInventory).all();
  }

  async createOrUpdate(item: NewBloodInventoryRecord): Promise<BloodInventoryRecord> {
    const existing = await this.findByBankAndBloodGroup(
      item.bloodBankId,
      item.bloodGroup as BloodGroup,
      item.componentType as ComponentType
    );
    if (existing) {
      return this.db.update(schema.bloodInventory)
        .set({
          totalUnits: item.totalUnits ?? existing.totalUnits,
          expiryDate: item.expiryDate || existing.expiryDate,
          lastUpdated: new Date(),
          updatedBy: item.updatedBy,
        })
        .where(eq(schema.bloodInventory.id, existing.id))
        .returning()
        .get();
    }

    return this.db.insert(schema.bloodInventory).values(item).returning().get();
  }

  async reserve(
    inventoryId: string,
    requestId: string,
    unitsToReserve: number
  ): Promise<{ success: boolean; reservedUnits: number; reservationId?: string }> {
    const inv = await this.findById(inventoryId);
    if (!inv) return { success: false, reservedUnits: 0 };

    const available = Math.max(0, inv.totalUnits - inv.reservedUnits);
    const actualReserve = Math.min(available, unitsToReserve);

    if (actualReserve <= 0) {
      return { success: false, reservedUnits: 0 };
    }

    const reservationId = crypto.randomUUID();

    // D1 batch execution for atomicity
    await this.db.batch([
      this.db.update(schema.bloodInventory)
        .set({
          reservedUnits: sql`${schema.bloodInventory.reservedUnits} + ${actualReserve}`,
          lastUpdated: new Date(),
        })
        .where(eq(schema.bloodInventory.id, inventoryId)),
      this.db.insert(schema.inventoryReservations).values({
        id: reservationId,
        requestId,
        inventoryId,
        reservedUnits: actualReserve,
        status: 'ACTIVE',
        reservedAt: new Date(),
      }),
    ]);

    return { success: true, reservedUnits: actualReserve, reservationId };
  }

  async releaseReservation(reservationId: string): Promise<boolean> {
    const res = await this.db.select()
      .from(schema.inventoryReservations)
      .where(eq(schema.inventoryReservations.id, reservationId))
      .get();
    if (!res || res.status !== 'ACTIVE') return false;

    await this.db.batch([
      this.db.update(schema.bloodInventory)
        .set({
          reservedUnits: sql`MAX(0, ${schema.bloodInventory.reservedUnits} - ${res.reservedUnits})`,
          lastUpdated: new Date(),
        })
        .where(eq(schema.bloodInventory.id, res.inventoryId)),
      this.db.update(schema.inventoryReservations)
        .set({ status: 'RELEASED', releasedAt: new Date() })
        .where(eq(schema.inventoryReservations.id, reservationId)),
    ]);
    return true;
  }

  async consumeReservation(reservationId: string): Promise<boolean> {
    const res = await this.db.select()
      .from(schema.inventoryReservations)
      .where(eq(schema.inventoryReservations.id, reservationId))
      .get();
    if (!res || res.status !== 'ACTIVE') return false;

    await this.db.batch([
      this.db.update(schema.bloodInventory)
        .set({
          totalUnits: sql`MAX(0, ${schema.bloodInventory.totalUnits} - ${res.reservedUnits})`,
          reservedUnits: sql`MAX(0, ${schema.bloodInventory.reservedUnits} - ${res.reservedUnits})`,
          lastUpdated: new Date(),
        })
        .where(eq(schema.bloodInventory.id, res.inventoryId)),
      this.db.update(schema.inventoryReservations)
        .set({ status: 'CONSUMED', consumedAt: new Date() })
        .where(eq(schema.inventoryReservations.id, reservationId)),
    ]);
    return true;
  }

  async getReservationsByRequestId(requestId: string): Promise<InventoryReservationRecord[]> {
    return this.db.select()
      .from(schema.inventoryReservations)
      .where(eq(schema.inventoryReservations.requestId, requestId))
      .all();
  }
}

export class InMemoryInventoryRepository implements InventoryRepository {
  private inventory: Map<string, BloodInventoryRecord> = new Map();
  private reservations: Map<string, InventoryReservationRecord> = new Map();

  async findById(id: string): Promise<BloodInventoryRecord | null> {
    return this.inventory.get(id) || null;
  }

  async findByBankAndBloodGroup(
    bloodBankId: string,
    bloodGroup: BloodGroup,
    componentType: ComponentType
  ): Promise<BloodInventoryRecord | null> {
    for (const item of this.inventory.values()) {
      if (item.bloodBankId === bloodBankId && item.bloodGroup === bloodGroup && item.componentType === componentType) {
        return item;
      }
    }
    return null;
  }

  async listByBloodBank(bloodBankId: string): Promise<BloodInventoryRecord[]> {
    return Array.from(this.inventory.values()).filter(item => item.bloodBankId === bloodBankId);
  }

  async listAll(filters?: { bloodGroup?: BloodGroup; componentType?: ComponentType }): Promise<BloodInventoryRecord[]> {
    let list = Array.from(this.inventory.values());
    if (filters?.bloodGroup) {
      list = list.filter(item => item.bloodGroup === filters.bloodGroup);
    }
    if (filters?.componentType) {
      list = list.filter(item => item.componentType === filters.componentType);
    }
    return list;
  }

  async createOrUpdate(item: NewBloodInventoryRecord): Promise<BloodInventoryRecord> {
    const existing = await this.findByBankAndBloodGroup(
      item.bloodBankId,
      item.bloodGroup as BloodGroup,
      item.componentType as ComponentType
    );
    if (existing) {
      const updated: BloodInventoryRecord = {
        ...existing,
        totalUnits: item.totalUnits ?? existing.totalUnits,
        expiryDate: item.expiryDate || existing.expiryDate,
        lastUpdated: new Date(),
        updatedBy: item.updatedBy || null,
      };
      this.inventory.set(existing.id, updated);
      return updated;
    }

    const record: BloodInventoryRecord = {
      ...item,
      totalUnits: item.totalUnits ?? 0,
      reservedUnits: item.reservedUnits ?? 0,
      expiryDate: item.expiryDate || null,
      lastUpdated: new Date(),
      updatedBy: item.updatedBy || null,
    };
    this.inventory.set(record.id, record);
    return record;
  }

  async reserve(
    inventoryId: string,
    requestId: string,
    unitsToReserve: number
  ): Promise<{ success: boolean; reservedUnits: number; reservationId?: string }> {
    const inv = this.inventory.get(inventoryId);
    if (!inv) return { success: false, reservedUnits: 0 };

    const available = Math.max(0, inv.totalUnits - inv.reservedUnits);
    const actualReserve = Math.min(available, unitsToReserve);

    if (actualReserve <= 0) {
      return { success: false, reservedUnits: 0 };
    }

    inv.reservedUnits += actualReserve;
    inv.lastUpdated = new Date();

    const reservationId = crypto.randomUUID();
    const reservation: InventoryReservationRecord = {
      id: reservationId,
      requestId,
      inventoryId,
      reservedUnits: actualReserve,
      status: 'ACTIVE',
      reservedAt: new Date(),
      consumedAt: null,
      releasedAt: null,
    };
    this.reservations.set(reservationId, reservation);

    return { success: true, reservedUnits: actualReserve, reservationId };
  }

  async releaseReservation(reservationId: string): Promise<boolean> {
    const res = this.reservations.get(reservationId);
    if (!res || res.status !== 'ACTIVE') return false;

    const inv = this.inventory.get(res.inventoryId);
    if (inv) {
      inv.reservedUnits = Math.max(0, inv.reservedUnits - res.reservedUnits);
      inv.lastUpdated = new Date();
    }
    res.status = 'RELEASED';
    res.releasedAt = new Date();
    return true;
  }

  async consumeReservation(reservationId: string): Promise<boolean> {
    const res = this.reservations.get(reservationId);
    if (!res || res.status !== 'ACTIVE') return false;

    const inv = this.inventory.get(res.inventoryId);
    if (inv) {
      inv.totalUnits = Math.max(0, inv.totalUnits - res.reservedUnits);
      inv.reservedUnits = Math.max(0, inv.reservedUnits - res.reservedUnits);
      inv.lastUpdated = new Date();
    }
    res.status = 'CONSUMED';
    res.consumedAt = new Date();
    return true;
  }

  async getReservationsByRequestId(requestId: string): Promise<InventoryReservationRecord[]> {
    return Array.from(this.reservations.values()).filter(r => r.requestId === requestId);
  }
}
