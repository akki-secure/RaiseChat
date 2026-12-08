import type { Server as IoServer } from 'socket.io';
import type { Pool } from 'pg';
import logger from './logger.js';

type ShutdownDeps = {
  io: IoServer;
  pool: Pool;
  timeoutMs?: number;
  exit?: (code: number) => void;
};

// SIGTERM などを受けたら、受付停止 → WebSocket・HTTP を閉じる → DB 接続を閉じる → 終了、の順に止まる
export function createShutdown({ io, pool, timeoutMs = 10_000, exit = process.exit }: ShutdownDeps) {
  let started = false;
  return async (signal: string) => {
    if (started) return; // 2回目以降の合図は無視
    started = true;
    logger.info(`${signal} を受け取りました。安全に停止します`);

    // 片付けが終わらないときの保険
    const timer = setTimeout(() => {
      logger.error(`停止が ${timeoutMs}ms 以内に終わらないため強制終了します`);
      exit(1);
    }, timeoutMs);
    timer.unref();

    try {
      await io.close(); // WebSocket を切り、元の HTTP サーバーも閉じる（処理中のリクエストは終わるまで待つ）
      await pool.end(); // DB の接続をすべて閉じる
      logger.info('停止しました');
      clearTimeout(timer);
      exit(0);
    } catch (err) {
      logger.error('停止中にエラーが起きました', err);
      clearTimeout(timer);
      exit(1);
    }
  };
}

export function registerShutdown(deps: ShutdownDeps) {
  const shutdown = createShutdown(deps);
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}
