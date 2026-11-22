import { InventoryRepository } from './repository';
import { BloodGroup, ComponentType } from '../../../shared/schemas/request';

export interface InventoryShortageResult {
  requiredUnits: number;
  inventoryUnitsReserved: number;
  shortageUnits: number;
  reservationId?: string;
  isFullyFulfilledByInventory: boolean;
}

/**
 * Executes core inventory check and atomic reservation:
 * 1. Checks available units in blood bank
 * 2. Reserves up to the available quantity
 * 3. Calculates remaining shortage
 */
export async function calculateAndReserveInventory(
  inventoryRepo: InventoryRepository,
  bloodBankId: string,
  bloodGroup: BloodGroup,
  componentType: ComponentType,
  requiredUnits: number,
  requestId: string
): Promise<InventoryShortageResult> {
  const stock = await inventoryRepo.findByBankAndBloodGroup(bloodBankId, bloodGroup, componentType);
  const available = stock ? Math.max(0, stock.totalUnits - stock.reservedUnits) : 0;

  if (available <= 0) {
    return {
      requiredUnits,
      inventoryUnitsReserved: 0,
      shortageUnits: requiredUnits,
      isFullyFulfilledByInventory: false,
    };
  }

  const unitsToReserve = Math.min(available, requiredUnits);
  const reservationResult = await inventoryRepo.reserve(stock!.id, requestId, unitsToReserve);

  const reserved = reservationResult.success ? reservationResult.reservedUnits : 0;
  const shortage = Math.max(0, requiredUnits - reserved);

  return {
    requiredUnits,
    inventoryUnitsReserved: reserved,
    shortageUnits: shortage,
    reservationId: reservationResult.reservationId,
    isFullyFulfilledByInventory: shortage === 0,
  };
}
