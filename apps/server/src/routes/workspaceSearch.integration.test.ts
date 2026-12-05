import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { randomUUID } from 'node:crypto';

// 実DBに対する統合テスト。INTEGRATION_DB=1 のときだけ動く（普段の pnpm test では実行されない）
// アプリ用ロールは DELETE できないため後始末はしない。毎回ユニークな名前で作り、使い捨てDB(CI / raisechat_test)でのみ実行する
const run = process.env.INTEGRATION_DB === '1' ? describe : describe.skip;

import pool from '../config/db.js';
import { signToken } from '../utils/jwt.js';
import workspacesRouter from './workspaces.js';

const sfx = () => randomUUID().slice(0, 8);

async function mkUser(label: string) {
  const username = `it_${label}_${sfx()}`;
  const { rows } = await pool.query(
    `INSERT INTO users (username, password_hash) VALUES ($1, 'x') RETURNING id`, [username]);
  return { id: rows[0].id as string, username };
}
async function mkWorkspace(ownerId: string) {
  const { rows } = await pool.query(
    `INSERT INTO workspaces (name, owner_id) VALUES ($1, $2) RETURNING id`, [`it-${sfx()}`, ownerId]);
  await pool.query(`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`, [rows[0].id, ownerId]);
  return rows[0].id as string;
}
async function addMember(wid: string, uid: string) {
  await pool.query(`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'member')`, [wid, uid]);
}
async function mkChannel(wid: string, createdBy: string, members: string[]) {
  const { rows } = await pool.query(
    `INSERT INTO channels (workspace_id, name, created_by) VALUES ($1, $2, $3) RETURNING id`, [wid, `ch-${sfx()}`, createdBy]);
  for (const m of members) {
    await pool.query(`INSERT INTO channel_members (channel_id, user_id) VALUES ($1, $2)`, [rows[0].id, m]);
  }
  return rows[0].id as string;
}
async function mkMessage(cid: string, uid: string, content: string, parentId?: string) {
  const { rows } = await pool.query(
    `INSERT INTO messages (channel_id, user_id, content, parent_id) VALUES ($1, $2, $3, $4) RETURNING id`,
    [cid, uid, content, parentId ?? null]);
  return rows[0].id as string;
}

run('GET /workspaces/:id/search（実DB）', () => {
  let app: express.Express;
  beforeAll(() => {
    process.env.JWT_SECRET = 'test-secret';
    app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use('/api/workspaces', workspacesRouter as unknown as express.Router);
  });
  afterAll(async () => { await pool.end(); });

  type U = { id: string; username: string };
  const search = (wid: string, q: string, u: U) =>
    request(app).get(`/api/workspaces/${wid}/search`).query({ q })
      .set('Cookie', `token=${signToken({ userId: u.id, username: u.username })}`);
  const ids = (res: request.Response): string[] => res.body.messages.map((m: { id: string }) => m.id);
  // 検索に使う言葉は毎回ユニークにして、ほかのテストのデータと混ざらないようにする
  const word = () => `tok${sfx()}`;

  // 2人（a: オーナー、b: 一般）が同じワークスペースにいる状態を用意する
  async function setup() {
    const a = await mkUser('a');
    const b = await mkUser('b');
    const wid = await mkWorkspace(a.id);
    await addMember(wid, b.id);
    return { a, b, wid };
  }

  it('参加中のチャンネルのメッセージは出る', async () => {
    const { a, b, wid } = await setup();
    const w = word();
    const cid = await mkChannel(wid, a.id, [a.id, b.id]);
    const mid = await mkMessage(cid, b.id, `hello ${w}`);
    const res = await search(wid, w, a);
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([mid]);
  });

  it('参加していないチャンネルのメッセージは出ない（参加している別の人には出る）', async () => {
    const { a, b, wid } = await setup();
    const w = word();
    const cid = await mkChannel(wid, b.id, [b.id]); // a は入っていない
    const mid = await mkMessage(cid, b.id, `secret ${w}`);
    expect(ids(await search(wid, w, a))).toEqual([]);
    expect(ids(await search(wid, w, b))).toEqual([mid]);
  });

  it('チャンネルから外された人には、そのチャンネルのメッセージが出ない', async () => {
    const { a, b, wid } = await setup();
    const w = word();
    const cid = await mkChannel(wid, a.id, [a.id, b.id]);
    const mid = await mkMessage(cid, b.id, `hello ${w}`);
    expect(ids(await search(wid, w, a))).toEqual([mid]);
    await pool.query(`UPDATE channel_members SET removed_at = NOW() WHERE channel_id = $1 AND user_id = $2`, [cid, a.id]);
    expect(ids(await search(wid, w, a))).toEqual([]);
    expect(ids(await search(wid, w, b))).toEqual([mid]); // 外されていない人には、今も出る
  });

  it('削除したメッセージと、削除したチャンネルのメッセージは出ない', async () => {
    const { a, b, wid } = await setup();
    const w = word();
    const c1 = await mkChannel(wid, a.id, [a.id, b.id]);
    const deleted = await mkMessage(c1, b.id, `gone ${w}`);
    const alive = await mkMessage(c1, b.id, `alive ${w}`);
    await pool.query(`UPDATE messages SET deleted_at = NOW() WHERE id = $1`, [deleted]);
    const c2 = await mkChannel(wid, a.id, [a.id, b.id]);
    await mkMessage(c2, b.id, `in deleted channel ${w}`);
    await pool.query(`UPDATE channels SET deleted_at = NOW() WHERE id = $1`, [c2]);
    expect(ids(await search(wid, w, a))).toEqual([alive]);
  });

  it('返信（スレッド内のメッセージ）は出ない', async () => {
    const { a, b, wid } = await setup();
    const w = word();
    const cid = await mkChannel(wid, a.id, [a.id, b.id]);
    const parent = await mkMessage(cid, b.id, 'parent text');
    await mkMessage(cid, b.id, `reply ${w}`, parent);
    const top = await mkMessage(cid, b.id, `top ${w}`);
    expect(ids(await search(wid, w, a))).toEqual([top]);
  });

  it('別のワークスペースのメッセージは出ない', async () => {
    const { a, b, wid } = await setup();
    const w = word();
    const wid2 = await mkWorkspace(a.id); // a は両方に参加している
    const c1 = await mkChannel(wid, a.id, [a.id, b.id]);
    const c2 = await mkChannel(wid2, a.id, [a.id]);
    const m1 = await mkMessage(c1, b.id, `one ${w}`);
    const m2 = await mkMessage(c2, a.id, `two ${w}`);
    expect(ids(await search(wid, w, a))).toEqual([m1]);
    expect(ids(await search(wid2, w, a))).toEqual([m2]);
  });

  it('ワークスペースのメンバーでない人と、キックされた人は 403', async () => {
    const { a, b, wid } = await setup();
    const w = word();
    const cid = await mkChannel(wid, a.id, [a.id, b.id]);
    await mkMessage(cid, a.id, `hello ${w}`);
    const outsider = await mkUser('out');
    const r1 = await search(wid, w, outsider);
    expect(r1.status).toBe(403);
    expect(r1.body.messages).toBeUndefined();
    await pool.query(`UPDATE workspace_members SET removed_at = NOW() WHERE workspace_id = $1 AND user_id = $2`, [wid, b.id]);
    expect((await search(wid, w, b)).status).toBe(403);
  });
});
