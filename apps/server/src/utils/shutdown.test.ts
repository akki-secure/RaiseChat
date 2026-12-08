import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Server as IoServer } from 'socket.io';
import type { Pool } from 'pg';

vi.mock('./logger.js', () => ({ default: { info: vi.fn(), error: vi.fn() } }));

import { createShutdown } from './shutdown.js';

// 本物のサーバーと DB の代わりに、呼ばれた順番を記録する偽物を使う
function makeFakes() {
  const calls: string[] = [];
  const io = { close: vi.fn(async () => { calls.push('io.close'); }) } as unknown as IoServer;
  const pool = { end: vi.fn(async () => { calls.push('pool.end'); }) } as unknown as Pool;
  const exit = vi.fn((code: number) => { calls.push(`exit(${code})`); });
  return { calls, io, pool, exit };
}

describe('createShutdown（安全に止まる）', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('WebSocket を閉じる → DB を閉じる → 終了コード 0 の順に進む', async () => {
    const { calls, io, pool, exit } = makeFakes();
    await createShutdown({ io, pool, exit })('SIGTERM');
    expect(calls).toEqual(['io.close', 'pool.end', 'exit(0)']);
  });

  it('合図が2回来ても、片付けは1回だけ', async () => {
    const { io, pool, exit } = makeFakes();
    const shutdown = createShutdown({ io, pool, exit });
    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);
    expect(io.close).toHaveBeenCalledTimes(1);
    expect(pool.end).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('時間内に終わらなければ終了コード 1 で強制終了する', async () => {
    vi.useFakeTimers();
    const { pool, exit } = makeFakes();
    const io = { close: vi.fn(() => new Promise<void>(() => {})) } as unknown as IoServer; // いつまでも終わらない
    void createShutdown({ io, pool, exit, timeoutMs: 10_000 })('SIGTERM');

    await vi.advanceTimersByTimeAsync(9_999);
    expect(exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(exit).toHaveBeenCalledWith(1);
    expect(pool.end).not.toHaveBeenCalled();
  });

  it('DB を閉じるところでエラーが出たら終了コード 1 で止まる', async () => {
    const { io, exit } = makeFakes();
    const pool = { end: vi.fn(async () => { throw new Error('boom'); }) } as unknown as Pool;
    await createShutdown({ io, pool, exit })('SIGTERM');
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });
});
