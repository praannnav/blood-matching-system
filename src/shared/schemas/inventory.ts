import { z } from 'zod';
import { BloodGroupSchema, ComponentTypeSchema } from './request';

export const UpdateInventorySchema = z.object({
  bloodBankId: z.string().min(1),
  bloodGroup: BloodGroupSchema,
  componentType: ComponentTypeSchema,
  totalUnits: z.number().min(0, 'Total units cannot be negative'),
  expiryDate: z.string().datetime().optional(),
});
export type UpdateInventoryInput = z.infer<typeof UpdateInventorySchema>;

export const AdjustStockSchema = z.object({
  deltaUnits: z.number(), // positive to add stock, negative to reduce
});
export type AdjustStockInput = z.infer<typeof AdjustStockSchema>;
