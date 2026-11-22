import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { healthRouter } from '../../src/server/modules/health';

describe('Health Module', () => {
  it('responds with healthy status on /api/health', async () => {
    const app = new Hono();
    app.route('/api/health', healthRouter);

    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.status).toBe('healthy');
    expect(body.service).toBe('Blood Emergency Matching PWA');
  });
});
