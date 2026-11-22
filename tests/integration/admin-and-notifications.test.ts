import { describe, it, expect, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { hospitalRouter } from '../../src/server/modules/hospitals';
import { bloodBankRouter } from '../../src/server/modules/blood-banks';
import { adminRouter } from '../../src/server/modules/admin';
import { notificationRouter } from '../../src/server/modules/notifications';
import { InMemoryHospitalRepository } from '../../src/server/modules/hospitals/repository';
import { InMemoryBloodBankRepository } from '../../src/server/modules/blood-banks/repository';
import { InMemoryAuditRepository } from '../../src/server/modules/admin/repository';
import { InMemoryUserRepository } from '../../src/server/modules/auth/repository';
import { InMemoryDonorRepository } from '../../src/server/modules/donors/repository';
import { InMemoryRequestRepository } from '../../src/server/modules/requests/repository';
import { InMemoryDonationRepository } from '../../src/server/modules/donations/repository';
import { InMemoryNotificationRepository } from '../../src/server/modules/notifications/repository';

describe('Hospitals, Blood Banks, Admin & Notifications Integration', () => {
  let app: any;
  let hospitalRepo: InMemoryHospitalRepository;
  let bloodBankRepo: InMemoryBloodBankRepository;
  let auditRepo: InMemoryAuditRepository;
  let userRepo: InMemoryUserRepository;
  let donorRepo: InMemoryDonorRepository;
  let requestRepo: InMemoryRequestRepository;
  let donationRepo: InMemoryDonationRepository;
  let notifRepo: InMemoryNotificationRepository;

  beforeEach(() => {
    hospitalRepo = new InMemoryHospitalRepository();
    bloodBankRepo = new InMemoryBloodBankRepository();
    auditRepo = new InMemoryAuditRepository();
    userRepo = new InMemoryUserRepository();
    donorRepo = new InMemoryDonorRepository();
    requestRepo = new InMemoryRequestRepository();
    donationRepo = new InMemoryDonationRepository();
    notifRepo = new InMemoryNotificationRepository();

    app = new Hono();
    app.use('*', async (c: any, next: any) => {
      const header = c.req.header('X-Test-User');
      if (header) {
        c.set('user', JSON.parse(header));
      }
      await next();
    });

    app.route('/api/hospitals', hospitalRouter(hospitalRepo));
    app.route('/api/blood-banks', bloodBankRouter(bloodBankRepo));
    app.route('/api/admin', adminRouter(auditRepo, userRepo, donorRepo, requestRepo, donationRepo, hospitalRepo, bloodBankRepo));
    app.route('/api/notifications', notificationRouter(notifRepo));
  });

  it('Allows admin to register new hospitals and blood banks', async () => {
    // Admin creates hospital
    const hospRes = await app.request('/api/hospitals', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'admin-1', role: 'ADMIN' }),
      },
      body: JSON.stringify({
        name: 'Apollo Emergency',
        address: 'Bannerghatta Rd',
        latitude: 12.8900,
        longitude: 77.5900,
        phone: '080-22223333',
      }),
    });
    expect(hospRes.status).toBe(201);
    const hosp = await hospRes.json() as any;

    // Admin creates blood bank
    const bankRes = await app.request('/api/blood-banks', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'admin-1', role: 'ADMIN' }),
      },
      body: JSON.stringify({
        name: 'Apollo Rotary Blood Bank',
        hospitalId: hosp.id,
        address: 'Bannerghatta Rd Basement',
        latitude: 12.8900,
        longitude: 77.5900,
        phone: '080-44445555',
      }),
    });
    expect(bankRes.status).toBe(201);
  });

  it('Rejects non-admins from registering hospitals', async () => {
    const res = await app.request('/api/hospitals', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'patient-1', role: 'PATIENT' }),
      },
      body: JSON.stringify({ name: 'Fake Hosp' }),
    });
    expect(res.status).toBe(403);
  });

  it('Allows admin to provision verified staff accounts and records audit log', async () => {
    const res = await app.request('/api/admin/create-staff', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'admin-1', role: 'ADMIN' }),
      },
      body: JSON.stringify({
        email: 'staff@apollo.org',
        password: 'staffPassword123!',
        fullName: 'Dr. Ramesh Staff',
        phone: '9888877777',
        role: 'HOSPITAL_STAFF',
      }),
    });

    expect(res.status).toBe(201);
    const staff = await res.json() as any;
    expect(staff.role).toBe('HOSPITAL_STAFF');

    // Check audit log was created
    const logs = await auditRepo.listRecent(10);
    expect(logs.length).toBe(1);
    expect(logs[0].action).toBe('CREATE_STAFF_ACCOUNT');
  });

  it('Retrieves notifications scoped to authenticated user', async () => {
    await notifRepo.create({
      id: 'notif-1',
      userId: 'user-donor-1',
      channel: 'WEB_PUSH',
      status: 'SENT',
      payload: JSON.stringify({ message: 'Emergency match found' }),
      createdAt: new Date(),
    });

    const res = await app.request('/api/notifications', {
      method: 'GET',
      headers: {
        'X-Test-User': JSON.stringify({ id: 'user-donor-1', role: 'DONOR' }),
      },
    });

    expect(res.status).toBe(200);
    const notifs = await res.json() as any[];
    expect(notifs.length).toBe(1);
    expect(notifs[0].id).toBe('notif-1');
  });
});
