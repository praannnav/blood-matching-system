import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { serveStatic } from 'hono/cloudflare-workers';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from '../db/schema';
import {
  dbContext,
  userRepoProxy,
  hospitalRepoProxy,
  bloodBankRepoProxy,
  donorRepoProxy,
  inventoryRepoProxy,
  donationRepoProxy,
  matchRepoProxy,
  requestRepoProxy,
  notificationRepoProxy,
  auditRepoProxy,
} from './db';

import { authRouter, resolveAuthSession } from '../server/modules/auth';
import { hospitalRouter } from '../server/modules/hospitals';
import { bloodBankRouter } from '../server/modules/blood-banks';
import { donorRouter } from '../server/modules/donors';
import { inventoryRouter } from '../server/modules/inventory';
import { requestRouter } from '../server/modules/requests';
import { matchRouter } from '../server/modules/matches';
import { donationRouter } from '../server/modules/donations';
import { notificationRouter } from '../server/modules/notifications';
import { adminRouter } from '../server/modules/admin';
import { NotificationService } from '../server/modules/notifications/service';
import { JwtPayload, DEFAULT_SESSION_SECRET } from '../server/utils/crypto';

import { healthRouter } from '../server/modules/health';

export type Bindings = {
  DB: D1Database;
  SESSION_SECRET?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_ID?: string;
  EMAIL_API_KEY?: string;
};

const app = new Hono<{ Bindings: Bindings; Variables: { user?: JwtPayload } }>();

// CORS middleware
app.use('*', cors({
  origin: '*',
  allowHeaders: ['Content-Type', 'Authorization', 'X-Test-User'],
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
}));

// D1 Context Middleware
app.use('/api/*', async (c, next) => {
  if (c.env?.DB) {
    const db = drizzle(c.env.DB, { schema });
    return dbContext.run(db, () => next());
  }
  return next();
});

// Auth Session Resolution Middleware
app.use('/api/*', async (c, next) => {
  const token = c.req.header('Authorization')?.replace(/^Bearer\s+/i, '');
  const secret = c.env?.SESSION_SECRET || DEFAULT_SESSION_SECRET;
  const session = await resolveAuthSession(token, secret);
  if (session) {
    c.set('user', session);
  }
  await next();
});

// Health check
app.route('/api/health', healthRouter);

// Mount Routes
app.route('/api/auth', authRouter(userRepoProxy, donorRepoProxy, (env) => (env as Bindings).SESSION_SECRET));
app.route('/api/hospitals', hospitalRouter(hospitalRepoProxy));
app.route('/api/blood-banks', bloodBankRouter(bloodBankRepoProxy));
app.route('/api/donors', donorRouter(donorRepoProxy, donationRepoProxy));
app.route('/api/inventory', inventoryRouter(inventoryRepoProxy));
app.route(
  '/api/requests',
  requestRouter(
    requestRepoProxy,
    inventoryRepoProxy,
    donorRepoProxy,
    donationRepoProxy,
    matchRepoProxy,
    hospitalRepoProxy,
    bloodBankRepoProxy,
    userRepoProxy,
    new NotificationService(notificationRepoProxy)
  )
);
app.route('/api/matches', matchRouter(matchRepoProxy, requestRepoProxy, donorRepoProxy, donationRepoProxy, inventoryRepoProxy));
app.route('/api/donations', donationRouter(donationRepoProxy));
app.route('/api/notifications', notificationRouter(notificationRepoProxy));
app.route(
  '/api/admin',
  adminRouter(
    auditRepoProxy,
    userRepoProxy,
    donorRepoProxy,
    requestRepoProxy,
    donationRepoProxy,
    hospitalRepoProxy,
    bloodBankRepoProxy,
    matchRepoProxy,
    inventoryRepoProxy
  )
);

// Fallback to static assets for PWA (Workers Site / Pages)
// @ts-ignore
import manifest from '__STATIC_CONTENT_MANIFEST';
app.use('/*', serveStatic({ root: './', manifest }));
app.get('*', serveStatic({ path: './index.html', manifest }));

export default app;
