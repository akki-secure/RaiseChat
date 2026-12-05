import { describe, it, expect } from 'vitest';
import { buildSsl } from './db.js';

describe('buildSsl（DBへのSSL接続の設定）', () => {
  it('DB_SSL が無ければ SSL を使わない（手元の Docker 用）', () => {
    expect(buildSsl({})).toBeUndefined();
  });

  it('DB_SSL=false なら SSL を使わない', () => {
    expect(buildSsl({ DB_SSL: 'false' })).toBeUndefined();
  });

  it('DB_SSL=true なら証明書を確かめる設定になる', () => {
    expect(buildSsl({ DB_SSL: 'true' })).toEqual({ rejectUnauthorized: true });
  });

  it('DB_SSL=true と DB_SSL_CA があれば、その CA 証明書も渡す', () => {
    expect(buildSsl({ DB_SSL: 'true', DB_SSL_CA: 'dummy-ca' })).toEqual({
      rejectUnauthorized: true,
      ca: 'dummy-ca',
    });
  });
});
