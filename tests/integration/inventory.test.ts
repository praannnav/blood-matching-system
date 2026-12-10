import { describe, it, expect, beforeEach } from 'vitest';
import { InMemoryInventoryRepository } from '../../src/server/modules/inventory/repository';
import { calculateAndReserveInventory } from '../../src/server/modules/inventory/service';

describe('Inventory & Shortage Logic Integration', () => {
  let inventoryRepo: InMemoryInventoryRepository;

  beforeEach(async () => {
    inventoryRepo = new InMemoryInventoryRepository();
    // Seed blood bank inventory with 4 units of O+ Whole Blood
    await inventoryRepo.createOrUpdate({
      id: 'inv-1',
      bloodBankId: 'bank-1',
      bloodGroup: 'O+',
      componentType: 'WHOLE_BLOOD',
      totalUnits: 4,
      reservedUnits: 0,
      lastUpdated: new Date(),
    });
  });

  it('PDF Scenario 5.4: Request 6 units O+, 4 available -> reserves 4, shortage = 2', async () => {
    const result = await calculateAndReserveInventory(
      inventoryRepo,
      'bank-1',
      'O+',
      'WHOLE_BLOOD',
      6,
      'req-123'
    );

    expect(result.requiredUnits).toBe(6);
    expect(result.inventoryUnitsReserved).toBe(4);
    expect(result.shortageUnits).toBe(2);
    expect(result.isFullyFulfilledByInventory).toBe(false);
    expect(result.reservationId).toBeDefined();

    // Verify inventory state
    const inv = await inventoryRepo.findById('inv-1');
    expect(inv?.totalUnits).toBe(4);
    expect(inv?.reservedUnits).toBe(4); // All 4 reserved
  });

  it('Fully fulfills when inventory has equal or greater than required units', async () => {
    // Request 3 units when 4 available
    const result = await calculateAndReserveInventory(
      inventoryRepo,
      'bank-1',
      'O+',
      'WHOLE_BLOOD',
      3,
      'req-456'
    );

    expect(result.requiredUnits).toBe(3);
    expect(result.inventoryUnitsReserved).toBe(3);
    expect(result.shortageUnits).toBe(0);
    expect(result.isFullyFulfilledByInventory).toBe(true);

    const inv = await inventoryRepo.findById('inv-1');
    expect(inv?.reservedUnits).toBe(3);
  });

  it('Returns 100% shortage when zero stock is available', async () => {
    const result = await calculateAndReserveInventory(
      inventoryRepo,
      'bank-1',
      'AB-', // no stock seeded
      'WHOLE_BLOOD',
      5,
      'req-789'
    );

    expect(result.inventoryUnitsReserved).toBe(0);
    expect(result.shortageUnits).toBe(5);
    expect(result.isFullyFulfilledByInventory).toBe(false);
  });

  it('Releases reserved units when reservation is released (e.g. cancellation)', async () => {
    const res = await calculateAndReserveInventory(inventoryRepo, 'bank-1', 'O+', 'WHOLE_BLOOD', 2, 'req-1');
    expect(res.inventoryUnitsReserved).toBe(2);

    const released = await inventoryRepo.releaseReservation(res.reservationId!);
    expect(released).toBe(true);

    const inv = await inventoryRepo.findById('inv-1');
    expect(inv?.reservedUnits).toBe(0); // released back to available pool
  });

  it('Consumes stock when reservation is confirmed completed', async () => {
    const res = await calculateAndReserveInventory(inventoryRepo, 'bank-1', 'O+', 'WHOLE_BLOOD', 2, 'req-1');
    const consumed = await inventoryRepo.consumeReservation(res.reservationId!);
    expect(consumed).toBe(true);

    const inv = await inventoryRepo.findById('inv-1');
    expect(inv?.totalUnits).toBe(2); // 4 - 2 = 2
    expect(inv?.reservedUnits).toBe(0); // 2 - 2 = 0
  });

  it('Supports listAll querying across all blood banks with optional filters', async () => {
    await inventoryRepo.createOrUpdate({
      id: 'inv-2',
      bloodBankId: 'bank-2',
      bloodGroup: 'A+',
      componentType: 'PLATELETS',
      totalUnits: 10,
      reservedUnits: 1,
      lastUpdated: new Date(),
    });

    const all = await inventoryRepo.listAll();
    expect(all.length).toBe(2);

    const filteredGroup = await inventoryRepo.listAll({ bloodGroup: 'A+' });
    expect(filteredGroup.length).toBe(1);
    expect(filteredGroup[0].bloodGroup).toBe('A+');

    const filteredComponent = await inventoryRepo.listAll({ componentType: 'WHOLE_BLOOD' });
    expect(filteredComponent.length).toBe(1);
    expect(filteredComponent[0].id).toBe('inv-1');
  });
});
