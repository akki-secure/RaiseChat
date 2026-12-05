import rateLimit from 'express-rate-limit';
import type { AuthRequest } from './auth.js';

// 認証エンドポイント: 15分に100回まで（ブルートフォース対策）
// 自分のログイン状態を読むだけの GET /me は、画面を開くたびに呼ばれるうえ攻撃に使えないので数えない
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method === 'GET' && req.path === '/me',
  message: { error: 'リクエストが多すぎます。しばらく待ってから再試行してください。' },
});

// メッセージ送信: 1分に60回まで（スパム対策）
// 認証の後ろで使う前提で、IPではなくユーザーIDで数える（同じIPの別ユーザーと枠を共有しない）
export const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req as AuthRequest).user!.userId,
  message: { error: 'メッセージの送信頻度が高すぎます。' },
});

// ファイルアップロード: 1分に10回まで
export const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'アップロード頻度が高すぎます。' },
});

// パスワードのリセット: ユーザー名+IP の組み合わせで、失敗(4xx)を15分に10回まで。成功(200)は数えない
// 秘密の質問の答えを総当たりで当てられないようにする
export const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${req.ip}:${String(req.body?.username ?? '').toLowerCase().slice(0, 50)}`,
  message: { error: '失敗が続いたため、しばらく待ってから再試行してください。' },
});
