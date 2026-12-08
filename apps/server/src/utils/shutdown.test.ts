import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Server as HttpServer } from 'http';
import type { Server as IoServer } from 'socket.io';
import type { Pool } from 'pg';

vi.mock('./logger.js', () => ({ default: { info: vi.fn(), error: vi.fn() } }));

import { createShutdown } from './shutdown.js';

// 本物のサーバーと DB の代わりに、呼ばれた順番を記録する偽物を使う
function makeFakes() {
  const calls: string[] = [];
  const httpServer = { closeIdleConnections: vi.fn() } as unknown as HttpServer;
  const io = { close: vi.fn(async () => { calls.push('io.close'); }) } as unknown as IoServer;
  const pool = { end: vi.fn(async () => { calls.push('pool.end'); }) } as unknown as Pool;
  const exit = vi.fn((code: number) => { calls.push(`exit(${code})`); });
  return { calls, httpServer, io, pool, exit };
}

describe('createShutdown（安全に止まる）', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('WebSocket を閉じる → DB を閉じる → 終了コード 0 の順に進む', async () => {
    const { calls, httpServer, io, pool, exit } = makeFakes();
    await createShutdown({ httpServer, io, pool, exit })('SIGTERM');
    expect(calls).toEqual(['io.close', 'pool.end', 'exit(0)']);
  });

  it('合図が2回来ても、片付けは1回だけ', async () => {
    const { httpServer, io, pool, exit } = makeFakes();
    const shutdown = createShutdown({ httpServer, io, pool, exit });
    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);
    expect(io.close).toHaveBeenCalledTimes(1);
    expect(pool.end).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('25秒以内に終わらなければ終了コード 1 で強制終了する', async () => {
    vi.useFakeTimers();
    const { httpServer, pool, exit } = makeFakes();
    const io = { close: vi.fn(() => new Promise<void>(() => {})) } as unknown as IoServer; // いつまでも終わらない
    void createShutdown({ httpServer, io, pool, exit })('SIGTERM');

    await vi.advanceTimersByTimeAsync(24_999);
    expect(exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(exit).toHaveBeenCalledWith(1);
    expect(pool.end).not.toHaveBeenCalled();
  });

  it('DB を閉じるところでエラーが出たら終了コード 1 で止まる', async () => {
    const { httpServer, io, exit } = makeFakes();
    const pool = { end: vi.fn(async () => { throw new Error('boom'); }) } as unknown as Pool;
    await createShutdown({ httpServer, io, pool, exit })('SIGTERM');
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('止める間、待機中（keep-alive）の接続を定期的に閉じ、終わったらやめる', async () => {
    vi.useFakeTimers();
    const { httpServer, pool, exit } = makeFakes();
    let finishClose!: () => void;
    const io = { close: vi.fn(() => new Promise<void>((r) => { finishClose = r; })) } as unknown as IoServer;
    const done = createShutdown({ httpServer, io, pool, exit })('SIGTERM');

    await vi.advanceTimersByTimeAsync(1_000);
    expect(httpServer.closeIdleConnections).toHaveBeenCalled(); // 閉じ終わるのを待つ間に呼ばれている

    finishClose();
    await done;
    const count = vi.mocked(httpServer.closeIdleConnections).mock.calls.length;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(httpServer.closeIdleConnections).toHaveBeenCalledTimes(count); // 止まったあとは呼ばれない
    expect(exit).toHaveBeenCalledWith(0);
  });
});
