import { sqliteTable, text, integer, real, uniqueIndex } from 'drizzle-orm/sqlite-core';

// ── USERS ──────────────────────────────────────────────
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  phone: text('phone'),
  passwordHash: text('password_hash').notNull(),
  passwordSalt: text('password_salt').notNull(),
  role: text('role').notNull(), // 'PATIENT' | 'DONOR' | 'HOSPITAL_STAFF' | 'BLOOD_BANK_STAFF' | 'ADMIN'
  fullName: text('full_name').notNull(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  isVerified: integer('is_verified', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
});

// ── HOSPITALS ──────────────────────────────────────────
export const hospitals = sqliteTable('hospitals', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  address: text('address').notNull(),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  phone: text('phone').notNull(),
  isVerified: integer('is_verified', { mode: 'boolean' }).notNull().default(false),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
});

// ── BLOOD BANKS ────────────────────────────────────────
export const bloodBanks = sqliteTable('blood_banks', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  hospitalId: text('hospital_id').references(() => hospitals.id),
  address: text('address').notNull(),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  phone: text('phone').notNull(),
  isVerified: integer('is_verified', { mode: 'boolean' }).notNull().default(false),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
});

// ── DONOR PROFILES ─────────────────────────────────────
export const donorProfiles = sqliteTable('donor_profiles', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  bloodGroup: text('blood_group').notNull(), // 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-'
  isAvailable: integer('is_available', { mode: 'boolean' }).notNull().default(true),
  latitude: real('latitude'),
  longitude: real('longitude'),
  locationUpdated: integer('location_updated', { mode: 'timestamp' }),
  whatsappNumber: text('whatsapp_number'),
  pushSubscription: text('push_subscription'), // JSON string
  responseHistoryScore: real('response_history_score').notNull().default(0.5),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
});

// ── BLOOD INVENTORY ────────────────────────────────────
export const bloodInventory = sqliteTable('blood_inventory', {
  id: text('id').primaryKey(),
  bloodBankId: text('blood_bank_id').notNull().references(() => bloodBanks.id),
  bloodGroup: text('blood_group').notNull(), // 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-'
  componentType: text('component_type').notNull(), // 'WHOLE_BLOOD' | 'RED_CELLS' | 'PLASMA' | 'PLATELETS' | 'CRYOPRECIPITATE'
  totalUnits: real('total_units').notNull().default(0),
  reservedUnits: real('reserved_units').notNull().default(0),
  expiryDate: integer('expiry_date', { mode: 'timestamp' }),
  lastUpdated: integer('last_updated', { mode: 'timestamp' }).notNull(),
  updatedBy: text('updated_by').references(() => users.id),
}, (table) => ({
  uniqInventory: uniqueIndex('inv_bank_blood_component').on(table.bloodBankId, table.bloodGroup, table.componentType),
}));

// ── BLOOD REQUESTS ─────────────────────────────────────
export const bloodRequests = sqliteTable('blood_requests', {
  id: text('id').primaryKey(),
  requesterId: text('requester_id').notNull().references(() => users.id),
  patientName: text('patient_name'),
  bloodGroup: text('blood_group').notNull(),
  componentType: text('component_type').notNull(),
  requiredUnits: real('required_units').notNull(),
  urgency: text('urgency').notNull(), // 'EMERGENCY' | 'URGENT' | 'ROUTINE'
  hospitalId: text('hospital_id').notNull().references(() => hospitals.id),
  requiredBy: integer('required_by', { mode: 'timestamp' }),
  status: text('status').notNull().default('PENDING'),
  // 'PENDING' | 'VERIFIED' | 'INVENTORY_CHECKING' | 'PARTIALLY_FULFILLED' | 'FULFILLED' | 'DONOR_MATCHING' | 'CANCELLED' | 'EXPIRED'
  inventoryUnits: real('inventory_units').notNull().default(0),
  donorUnitsRequired: real('donor_units_required').notNull().default(0),
  verifiedBy: text('verified_by').references(() => users.id),
  verifiedAt: integer('verified_at', { mode: 'timestamp' }),
  notes: text('notes'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
});

// ── INVENTORY RESERVATIONS (atomic lock) ───────────────
export const inventoryReservations = sqliteTable('inventory_reservations', {
  id: text('id').primaryKey(),
  requestId: text('request_id').notNull().references(() => bloodRequests.id),
  inventoryId: text('inventory_id').notNull().references(() => bloodInventory.id),
  reservedUnits: real('reserved_units').notNull(),
  status: text('status').notNull().default('ACTIVE'), // 'ACTIVE' | 'CONSUMED' | 'RELEASED' | 'EXPIRED'
  reservedAt: integer('reserved_at', { mode: 'timestamp' }).notNull(),
  consumedAt: integer('consumed_at', { mode: 'timestamp' }),
  releasedAt: integer('released_at', { mode: 'timestamp' }),
});

// ── DONATIONS (full history for 6-month rule) ───────────
export const donations = sqliteTable('donations', {
  id: text('id').primaryKey(),
  donorId: text('donor_id').notNull().references(() => donorProfiles.id),
  donationDate: integer('donation_date', { mode: 'timestamp' }).notNull(),
  bloodGroup: text('blood_group').notNull(),
  unitsDonated: real('units_donated').notNull().default(1.0),
  hospitalId: text('hospital_id').references(() => hospitals.id),
  bloodBankId: text('blood_bank_id').references(() => bloodBanks.id),
  requestId: text('request_id').references(() => bloodRequests.id),
  status: text('status').notNull().default('COMPLETED'), // 'COMPLETED' | 'CANCELLED' | 'PENDING'
  notes: text('notes'),
  recordedBy: text('recorded_by').references(() => users.id),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
});

// ── DONOR MATCHES ──────────────────────────────────────
export const donorMatches = sqliteTable('donor_matches', {
  id: text('id').primaryKey(),
  requestId: text('request_id').notNull().references(() => bloodRequests.id),
  donorId: text('donor_id').notNull().references(() => donorProfiles.id),
  distanceKm: real('distance_km'),
  compatibilityScore: real('compatibility_score'),
  rankScore: real('rank_score'),
  status: text('status').notNull().default('NOTIFIED'),
  // 'NOTIFIED' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'DONATED'
  notifiedAt: integer('notified_at', { mode: 'timestamp' }),
  respondedAt: integer('responded_at', { mode: 'timestamp' }),
  donationId: text('donation_id').references(() => donations.id),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
});

// ── NOTIFICATIONS ──────────────────────────────────────
export const notifications = sqliteTable('notifications', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.id),
  matchId: text('match_id').references(() => donorMatches.id),
  requestId: text('request_id').references(() => bloodRequests.id),
  channel: text('channel').notNull(), // 'WEB_PUSH' | 'WHATSAPP' | 'EMAIL'
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'SENT' | 'DELIVERED' | 'FAILED' | 'RETRYING'
  payload: text('payload'), // JSON
  sentAt: integer('sent_at', { mode: 'timestamp' }),
  deliveredAt: integer('delivered_at', { mode: 'timestamp' }),
  retryCount: integer('retry_count').notNull().default(0),
  errorMsg: text('error_msg'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
});

// ── AUDIT LOGS ─────────────────────────────────────────
export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  actorId: text('actor_id').references(() => users.id),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: text('resource_id').notNull(),
  details: text('details'),
  ipAddress: text('ip_address'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
});

// ── CONFIG ─────────────────────────────────────────────
export const config = sqliteTable('config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedBy: text('updated_by').references(() => users.id),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
});
