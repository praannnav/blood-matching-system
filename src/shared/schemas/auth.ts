import { z } from 'zod';

export const UserRoleSchema = z.enum([
  'PATIENT',
  'DONOR',
  'HOSPITAL_STAFF',
  'BLOOD_BANK_STAFF',
  'ADMIN'
]);

export type UserRole = z.infer<typeof UserRoleSchema>;

export const RegisterUserSchema = z.object({
  fullName: z.string().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().email('Invalid email address'),
  phone: z.string().regex(/^\+?[0-9]{7,15}$/, 'Invalid phone number format').optional(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  role: z.enum(['PATIENT', 'DONOR']), // Staff accounts are created by admins
  bloodGroup: z.enum(['A+','A-','B+','B-','AB+','AB-','O+','O-']).optional(), // required if role is DONOR
  whatsappNumber: z.string().regex(/^\+?[0-9]{7,15}$/).optional(),
});

export type RegisterUserInput = z.infer<typeof RegisterUserSchema>;

export const LoginUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, 'Password is required'),
});

export type LoginUserInput = z.infer<typeof LoginUserSchema>;
