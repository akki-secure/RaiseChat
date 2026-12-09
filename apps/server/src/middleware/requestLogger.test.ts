import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// 本物のログ出力の代わりに偽物を使い、記録された内容を確かめる
const info = vi.fn();
const warn = vi.fn();
const error = vi.fn();
vi.mock('../utils/logger.js', () => ({
  default: {
    info: (...a: unknown[]) => info(...a),
    warn: (...a: unknown[]) => warn(...a),
    error: (...a: unknown[]) => error(...a),
  },
}));

import { requestLogger } from './requestLogger.js';

let app: express.Express;

beforeAll(() => {
  app = express();
  app.use(requestLogger);

  // 入口を分けたルーター（baseUrl が付く）
  const sub = express.Router();
  sub.get('/ready', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/health', sub);

  // 入口を分けない普通のパス
  app.get('/plain', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.get('/bad', (_req, res) => {
    res.status(400).json({ error: 'bad' });
  });
  app.get('/boom', (_req, res) => {
    res.status(500).json({ error: 'boom' });
  });
});

beforeEach(() => {
  info.mockReset();
  warn.mockReset();
  error.mockReset();
});

// finish イベントはレスポンス送信後に発火するため、少し待つ
const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('requestLogger', () => {
  it('入口を分けたルーターでも、前半を含む完全なパスを記録する', async () => {
    await request(app).get('/health/ready');
    await flush();
    expect(info).toHaveBeenCalledTimes(1);
    const [message, meta] = info.mock.calls[0];
    expect(message).toContain('GET /health/ready 200');
    expect(meta.path).toBe('/health/ready');
  });

  it('入口を分けていない普通のパスもそのまま記録する', async () => {
    await request(app).get('/plain');
    await flush();
    const [message, meta] = info.mock.calls[0];
    expect(message).toContain('GET /plain 200');
    expect(meta.path).toBe('/plain');
  });

  it('400番台は warn、500番台は error で記録する', async () => {
    await request(app).get('/bad');
    await request(app).get('/boom');
    await flush();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    expect(info).not.toHaveBeenCalled();
  });
});
