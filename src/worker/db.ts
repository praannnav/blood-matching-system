// @ts-ignore
import { AsyncLocalStorage } from 'node:async_hooks';
import { DrizzleD1Database } from 'drizzle-orm/d1';
import * as schema from '../db/schema';
import { D1UserRepository } from '../server/modules/auth/repository';
import { D1HospitalRepository } from '../server/modules/hospitals/repository';
import { D1BloodBankRepository } from '../server/modules/blood-banks/repository';
import { D1DonorRepository } from '../server/modules/donors/repository';
import { D1InventoryRepository } from '../server/modules/inventory/repository';
import { D1DonationRepository } from '../server/modules/donations/repository';
import { D1MatchRepository } from '../server/modules/matches/repository';
import { D1RequestRepository } from '../server/modules/requests/repository';
import { D1NotificationRepository } from '../server/modules/notifications/repository';
import { D1AuditRepository } from '../server/modules/admin/repository';

export const dbContext = new AsyncLocalStorage<DrizzleD1Database<typeof schema>>();

export function getDb(): DrizzleD1Database<typeof schema> {
  const db = dbContext.getStore();
  if (!db) {
    throw new Error('Database context not found. Make sure dbContext middleware is active.');
  }
  return db;
}

export const userRepoProxy = new Proxy({} as D1UserRepository, {
  get: (_, prop) => {
    const repo = new D1UserRepository(getDb());
    return (repo as any)[prop]?.bind(repo);
  },
});

export const hospitalRepoProxy = new Proxy({} as D1HospitalRepository, {
  get: (_, prop) => {
    const repo = new D1HospitalRepository(getDb());
    return (repo as any)[prop]?.bind(repo);
  },
});

export const bloodBankRepoProxy = new Proxy({} as D1BloodBankRepository, {
  get: (_, prop) => {
    const repo = new D1BloodBankRepository(getDb());
    return (repo as any)[prop]?.bind(repo);
  },
});

export const donorRepoProxy = new Proxy({} as D1DonorRepository, {
  get: (_, prop) => {
    const repo = new D1DonorRepository(getDb());
    return (repo as any)[prop]?.bind(repo);
  },
});

export const inventoryRepoProxy = new Proxy({} as D1InventoryRepository, {
  get: (_, prop) => {
    const repo = new D1InventoryRepository(getDb());
    return (repo as any)[prop]?.bind(repo);
  },
});

export const donationRepoProxy = new Proxy({} as D1DonationRepository, {
  get: (_, prop) => {
    const repo = new D1DonationRepository(getDb());
    return (repo as any)[prop]?.bind(repo);
  },
});

export const matchRepoProxy = new Proxy({} as D1MatchRepository, {
  get: (_, prop) => {
    const repo = new D1MatchRepository(getDb());
    return (repo as any)[prop]?.bind(repo);
  },
});

export const requestRepoProxy = new Proxy({} as D1RequestRepository, {
  get: (_, prop) => {
    const repo = new D1RequestRepository(getDb());
    return (repo as any)[prop]?.bind(repo);
  },
});

export const notificationRepoProxy = new Proxy({} as D1NotificationRepository, {
  get: (_, prop) => {
    const repo = new D1NotificationRepository(getDb());
    return (repo as any)[prop]?.bind(repo);
  },
});

export const auditRepoProxy = new Proxy({} as D1AuditRepository, {
  get: (_, prop) => {
    const repo = new D1AuditRepository(getDb());
    return (repo as any)[prop]?.bind(repo);
  },
});
