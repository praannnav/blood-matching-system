import { z } from 'zod';
import { BloodGroupSchema } from './request';

export const UpdateDonorProfileSchema = z.object({
  bloodGroup: BloodGroupSchema.optional(),
  isAvailable: z.boolean().optional(),
  whatsappNumber: z.string().regex(/^\+?[0-9]{7,15}$/).optional(),
});
export type UpdateDonorProfileInput = z.infer<typeof UpdateDonorProfileSchema>;

export const UpdateLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export type UpdateLocationInput = z.infer<typeof UpdateLocationSchema>;

export const SavePushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string(),
  }),
});
export type SavePushSubscriptionInput = z.infer<typeof SavePushSubscriptionSchema>;
