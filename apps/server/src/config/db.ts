import { Pool } from 'pg';
import logger from '../utils/logger.js';

// DB_SSL=true のときだけ SSL でつなぐ。手元の Docker は SSL なしなので、書かなければ今までどおり
export function buildSsl(env: NodeJS.ProcessEnv) {
  if (env.DB_SSL !== 'true') return undefined;
  // RDS の証明書は Node が最初から信頼していないので、AWS が配る CA 証明書の中身を DB_SSL_CA で渡す
  const ca = env.DB_SSL_CA;
  return { rejectUnauthorized: true, ...(ca ? { ca } : {}) };
}

const pool = new Pool({
  host:     process.env.DB_HOST,
  port:     parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME,
  user:     process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: buildSsl(process.env),
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

pool.on('error', (err) => {
  logger.error('PostgreSQL pool error', err);
  process.exit(1);
});

export default pool;
