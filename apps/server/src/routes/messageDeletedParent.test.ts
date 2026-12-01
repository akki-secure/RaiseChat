import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';

const query = vi.fn();
const connect = vi.fn();
vi.mock('../config/db.js', () => ({
  default: { query: (...a: unknown[]) => query(...a), connect: () => connect() },
}));

import { signToken } from '../utils/jwt.js';
import messagesRouter from './messages.js';

const CID = '55555555-5555-4555-8555-555555555555';
const MID = '77777777-7777-4777-8777-777777777777';
const cookie = () => `token=${signToken({ userId: 'u1', username: 'taro' })}`;
let app: express.Express;

beforeAll(() => {
  process.env.JWT_SECRET = 'test-secret';
  app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/channels/:cid/messages', messagesRouter as unknown as express.Router);
});

beforeEach(() => {
  query.mockReset();
  connect.mockReset();
});

describe('削除済みの親投稿', () => {
  it('親が削除済みでも、返信一覧を取得できる', async () => {
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM channel_members')) return { rows: [{}] };
      if (sql.includes('SELECT channel_id FROM messages')) {
        return { rows: sql.includes('deleted_at') ? [] : [{ channel_id: CID }] };
      }
      return { rows: [{ id: 'r1', content: '返信' }] };
    });
    const res = await request(app)
      .get(`/api/channels/${CID}/messages/${MID}/thread`)
      .set('Cookie', cookie());
    expect(res.status).toBe(200);
    expect(res.body.replies).toEqual([{ id: 'r1', content: '返信' }]);
  });

  it('返信先が見つからなければ 404 で、保存しない', async () => {
    query.mockImplementation(async (sql: string) =>
      sql.includes('FROM channel_members') ? { rows: [{}] } : { rows: [] }
    );
    const res = await request(app)
      .post(`/api/channels/${CID}/messages`)
      .set('Cookie', cookie())
      .send({ content: '返信', parent_id: MID });
    expect(res.status).toBe(404);
    expect(connect).not.toHaveBeenCalled();
  });
});
