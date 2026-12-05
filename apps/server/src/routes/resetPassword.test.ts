import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import bcrypt from 'bcrypt';

const query = vi.fn();
vi.mock('../config/db.js', () => ({
  default: { query: (...a: unknown[]) => query(...a) },
}));

import authRouter from './auth.js';

const GOOD_PW = 'Newpass#2026';
const body = (over: Record<string, unknown> = {}) => ({ username: 'taro', answer: 'blue', newPassword: GOOD_PW, ...over });
let answerHash: string;

// リミッターはモジュール内にカウンタを持つので、テストごとに読み直す
async function buildApp() {
  vi.resetModules();
  const { resetPasswordLimiter } = await import('../middleware/rateLimiter.js');
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/auth/reset-password', resetPasswordLimiter);
  app.use('/api/auth', authRouter as unknown as express.Router);
  return app;
}

beforeAll(async () => {
  process.env.JWT_SECRET = 'test-secret';
  answerHash = await bcrypt.hash('blue', 4);
});

let app: express.Express;
beforeEach(async () => {
  query.mockReset();
  app = await buildApp();
});

const userRow = (security_answer_hash: string | null) =>
  query.mockImplementation(async (sql: string) =>
    sql.startsWith('SELECT id, security_answer_hash')
      ? { rows: [{ id: 'u1', security_answer_hash }] }
      : { rows: [] }
  );
const post = (b = body()) => request(app).post('/api/auth/reset-password').send(b);

describe('POST /reset-password', () => {
  it('ユーザーがいない場合と、答えが違う場合で、ステータスも文も同じ（401）', async () => {
    query.mockResolvedValue({ rows: [] });
    const noUser = await post();
    userRow(answerHash);
    const wrong = await post(body({ answer: 'red' }));
    expect(noUser.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(noUser.body).toEqual(wrong.body);
  });

  it('秘密の質問が設定されていないユーザーも、同じ返事（401）', async () => {
    userRow(null);
    const res = await post();
    const wrong = await (async () => { userRow(answerHash); return post(body({ answer: 'red' })); })();
    expect(res.status).toBe(401);
    expect(res.body).toEqual(wrong.body);
  });

  it('答えが正しければ 200 で、パスワードを更新する', async () => {
    userRow(answerHash);
    const res = await post();
    expect(res.status).toBe(200);
    expect(query.mock.calls.some((c) => String(c[0]).includes('SET password_hash'))).toBe(true);
  });

  it('弱いパスワードは 400（DB を見る前）', async () => {
    const res = await post(body({ newPassword: 'abc' }));
    expect(res.status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });
});

describe('resetPasswordLimiter', () => {
  it('同じユーザー名で失敗が10回続くと、11回目が 429 になる', async () => {
    userRow(answerHash);
    for (let i = 0; i < 10; i++) {
      expect((await post(body({ answer: 'red' }))).status).toBe(401);
    }
    expect((await post(body({ answer: 'red' }))).status).toBe(429);
  });

  it('別のユーザー名は、数え方が別になる', async () => {
    userRow(answerHash);
    for (let i = 0; i < 10; i++) await post(body({ answer: 'red' }));
    expect((await post(body({ username: 'hanako', answer: 'red' }))).status).toBe(401);
  });

  // 成功のたびに bcrypt(強度12)でパスワードを変換するので、時間がかかる
  it('成功は数えない（成功を11回しても 429 にならない）', async () => {
    userRow(answerHash);
    for (let i = 0; i < 11; i++) {
      expect((await post()).status).toBe(200);
    }
  }, 30000);
});
