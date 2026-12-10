import { Hono } from 'hono';
import { InventoryRepository } from './repository';
import { UpdateInventorySchema } from '../../../shared/schemas/inventory';
import { BloodGroup, ComponentType } from '../../../shared/schemas/request';
import { JwtPayload } from '../../utils/crypto';

export function inventoryRouter(inventoryRepo: InventoryRepository) {
  const router = new Hono<{ Variables: { user?: JwtPayload } }>();

  // List stock for a blood bank or across all banks with optional filters
  router.get('/', async (c) => {
    const bloodBankId = c.req.query('bloodBankId');
    const bloodGroup = c.req.query('bloodGroup') as BloodGroup | undefined;
    const componentType = c.req.query('componentType') as ComponentType | undefined;

    if (bloodBankId) {
      const items = await inventoryRepo.listByBloodBank(bloodBankId);
      return c.json(items);
    }
    const items = await inventoryRepo.listAll({ bloodGroup, componentType });
    return c.json(items);
  });

  // Get specific inventory item
  router.get('/:id', async (c) => {
    const item = await inventoryRepo.findById(c.req.param('id'));
    if (!item) return c.json({ error: 'Inventory record not found' }, 404);
    return c.json(item);
  });

  // Create or update stock (Blood bank staff or Admin)
  router.post('/', async (c) => {
    const user = c.get('user');
    if (!user || !['BLOOD_BANK_STAFF', 'ADMIN'].includes(user.role)) {
      return c.json({ error: 'Unauthorized to update blood inventory' }, 403);
    }

    const body = await c.req.json();
    const parsed = UpdateInventorySchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const updated = await inventoryRepo.createOrUpdate({
      id: crypto.randomUUID(),
      bloodBankId: parsed.data.bloodBankId,
      bloodGroup: parsed.data.bloodGroup,
      componentType: parsed.data.componentType,
      totalUnits: parsed.data.totalUnits,
      expiryDate: parsed.data.expiryDate ? new Date(parsed.data.expiryDate) : null,
      lastUpdated: new Date(),
      updatedBy: user.id,
    });

    return c.json(updated, 200);
  });

  return router;
}
