import { z } from 'zod';

export const MatchStatusSchema = z.enum([
  'NOTIFIED',
  'ACCEPTED',
  'REJECTED',
  'EXPIRED',
  'DONATED'
]);
export type MatchStatus = z.infer<typeof MatchStatusSchema>;

export const RespondMatchSchema = z.object({
  action: z.enum(['ACCEPT', 'REJECT']),
});
export type RespondMatchInput = z.infer<typeof RespondMatchSchema>;

export const ConfirmDonationSchema = z.object({
  matchId: z.string().min(1),
  unitsDonated: z.number().positive().default(1.0),
  notes: z.string().max(500).optional(),
});
export type ConfirmDonationInput = z.infer<typeof ConfirmDonationSchema>;
