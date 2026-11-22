import { z } from 'zod';

export const BloodGroupSchema = z.enum(['A+','A-','B+','B-','AB+','AB-','O+','O-']);
export type BloodGroup = z.infer<typeof BloodGroupSchema>;

export const ComponentTypeSchema = z.enum([
  'WHOLE_BLOOD',
  'RED_CELLS',
  'PLASMA',
  'PLATELETS',
  'CRYOPRECIPITATE'
]);
export type ComponentType = z.infer<typeof ComponentTypeSchema>;

export const UrgencySchema = z.enum(['EMERGENCY', 'URGENT', 'ROUTINE']);
export type Urgency = z.infer<typeof UrgencySchema>;

export const RequestStatusSchema = z.enum([
  'PENDING',
  'VERIFIED',
  'INVENTORY_CHECKING',
  'PARTIALLY_FULFILLED',
  'FULFILLED',
  'DONOR_MATCHING',
  'CANCELLED',
  'EXPIRED'
]);
export type RequestStatus = z.infer<typeof RequestStatusSchema>;

export const CreateBloodRequestSchema = z.object({
  patientName: z.string().min(1).optional(),
  bloodGroup: BloodGroupSchema,
  componentType: ComponentTypeSchema,
  requiredUnits: z.number().positive('Units must be greater than 0').max(50),
  urgency: UrgencySchema,
  hospitalId: z.string().min(1, 'Hospital ID is required'),
  requiredBy: z.string().datetime().optional(),
  notes: z.string().max(500).optional(),
});
export type CreateBloodRequestInput = z.infer<typeof CreateBloodRequestSchema>;

export const VerifyBloodRequestSchema = z.object({
  bloodBankId: z.string().optional(), // Specific blood bank to reserve from (if omitted, searches verified banks)
  notes: z.string().max(500).optional(),
});
export type VerifyBloodRequestInput = z.infer<typeof VerifyBloodRequestSchema>;
