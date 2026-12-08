import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// 本物の DB の代わりに偽物を使う
const query = vi.fn();
vi.mock('../config/db.js', () => ({ default: { query: (...a: unknown[]) => query(...a) } }));
vi.mock('../utils/logger.js', () => ({ default: { info: vi.fn(), error: vi.fn() } }));

import healthRouter from './health.js';

let app: express.Express;

beforeAll(() => {
  app = express();
  app.use('/health', healthRouter);
});

beforeEach(() => {
  query.mockReset();
});

describe('ヘルスチェック', () => {
  it('/health は DB に問い合わせず 200', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(query).not.toHaveBeenCalled();
  });

  it('/health/ready は DB が返事をすれば 200', async () => {
    query.mockResolvedValue({ rows: [{ '?column?': 1 }] });
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('/health/ready は DB が失敗すれば 503 で、エラーの中身は返さない', async () => {
    query.mockRejectedValue(new Error('connect ECONNREFUSED db.secret-host.internal:5432'));
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable' });
    expect(res.text).not.toContain('secret-host');
  });
});
