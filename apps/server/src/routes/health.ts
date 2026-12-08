import { Router } from 'express';
import pool from '../config/db.js';
import logger from '../utils/logger.js';

const router = Router();

// アプリが動いているかだけを見る（DB は見ない）
router.get('/', (_req, res) => {
  res.json({ status: 'ok' });
});

// DB にもつながり、仕事ができる状態かを見る（ALB のヘルスチェック用）
router.get('/ready', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (err) {
    logger.error('readiness check failed: DB に接続できません', err); // 中身はログだけ。外には出さない
    res.status(503).json({ status: 'unavailable' });
  }
});

export default router;
