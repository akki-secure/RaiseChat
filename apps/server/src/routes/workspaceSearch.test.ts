import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';

const query = vi.fn();
vi.mock('../config/db.js', () => ({
  default: { query: (...a: unknown[]) => query(...a) },
}));

import { signToken } from '../utils/jwt.js';
import workspacesRouter from './workspaces.js';

const WID = '11111111-1111-4111-8111-111111111111';
let app: express.Express;

beforeAll(() => {
  process.env.JWT_SECRET = 'test-secret';
  app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/workspaces', workspacesRouter as unknown as express.Router);
});

beforeEach(() => {
  query.mockReset();
});

const search = (q = 'hello') =>
  request(app)
    .get(`/api/workspaces/${WID}/search`)
    .query({ q })
    .set('Cookie', `token=${signToken({ userId: 'u1', username: 'taro' })}`);

// 検索 SQL（messages を探す呼び出し）だけを取り出す
const searchCall = () => query.mock.calls.find((c) => String(c[0]).includes('FROM messages'));

describe('GET /workspaces/:id/search のチャンネル参加チェック', () => {
  it('参加中のチャンネルだけに絞る SQL を、自分の ID 付きで実行する', async () => {
    query.mockImplementation(async (sql: string) =>
      sql.includes('workspace_members') ? { rows: [{}] } : { rows: [] }
    );
    const res = await search();
    expect(res.status).toBe(200);
    const [sql, params] = searchCall()!;
    expect(sql).toContain('JOIN channel_members cm');
    expect(sql).toContain('cm.removed_at IS NULL');
    expect(params).toEqual([WID, 'hello', 'u1']);
  });

  it('ワークスペースのメンバーでなければ 403 で、検索しない', async () => {
    query.mockResolvedValue({ rows: [] });
    const res = await search();
    expect(res.status).toBe(403);
    expect(searchCall()).toBeUndefined();
  });
});
