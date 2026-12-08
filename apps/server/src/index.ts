import 'dotenv/config';
import http from 'http';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';

import authRouter from './routes/auth.js';
import totpRouter from './features/totp/totpRouter.js';
import passkeyRouter from './features/passkey/passkeyRouter.js';
import mfaRouter from './features/mfa/mfaRouter.js';
import { loginLimiter } from './features/mfa/loginLimiter.js';
import moderationRouter from './features/moderation/moderationRouter.js';
import workspacesRouter from './routes/workspaces.js';
import channelsRouter from './routes/channels.js';
import messagesRouter from './routes/messages.js';
import reactionsRouter from './routes/reactions.js';
import dmsRouter from './routes/dms.js';
import uploadRouter from './routes/upload.js';
import healthRouter from './routes/health.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { authLimiter, resetPasswordLimiter, uploadLimiter } from './middleware/rateLimiter.js';
import { initSocket } from './socket/index.js';
import { applyTrustProxy } from './config/proxy.js';
import pool from './config/db.js';
import { registerShutdown } from './utils/shutdown.js';
import logger from './utils/logger.js';

const app = express();
applyTrustProxy(app, process.env.TRUST_PROXY_HOPS);
const httpServer = http.createServer(app);

// ── セキュリティ ──
app.use(helmet());
const allowedOrigins = (process.env.CORS_ORIGIN ?? '').split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error(`CORS: ${origin} is not allowed`));
  },
  credentials: true,
}));
// グローバルレート制限: 15分に300回
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
}));

// ── パーサー ──
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// ── リクエストログ ──
app.use(requestLogger);

// ── ルーティング ──
app.use('/api/auth/reset-password',               resetPasswordLimiter);
app.use('/api/auth/login',                        loginLimiter);
app.use('/api/auth',                              authLimiter, authRouter);
app.use('/api/workspaces/:wid/members',           moderationRouter);
app.use('/api/workspaces',                        workspacesRouter);
app.use('/api/workspaces/:wid/channels',          channelsRouter);
app.use('/api/channels/:cid/messages',            messagesRouter);
app.use('/api/messages/:mid/reactions',           reactionsRouter);
app.use('/api/workspaces/:wid/dms',               dmsRouter);
app.use('/api/upload',                            uploadLimiter, uploadRouter);
app.use('/api/totp',                              totpRouter);
app.use('/api/passkey',                           passkeyRouter);
app.use('/api/mfa',                               mfaRouter);

app.use('/health', healthRouter);

// ── エラーハンドラ ──
app.use(errorHandler);

// ── Socket.io ──
const io = initSocket(httpServer);

const PORT = parseInt(process.env.PORT ?? '4000', 10);
httpServer.listen(PORT, () => {
  logger.info(`Server running on port ${PORT}`);
});

registerShutdown({ httpServer, io, pool });
