import { describe, it, expect } from 'vitest';
import { buildS3Config } from './s3.js';

describe('buildS3Config（S3の認証設定）', () => {
  it('キーが両方あれば credentials を渡す（手元の開発用）', () => {
    expect(
      buildS3Config({ AWS_REGION: 'ap-northeast-1', AWS_ACCESS_KEY_ID: 'a', AWS_SECRET_ACCESS_KEY: 'b' }),
    ).toEqual({
      region: 'ap-northeast-1',
      credentials: { accessKeyId: 'a', secretAccessKey: 'b' },
    });
  });

  it('キーがなければ credentials を渡さない（IAM ロールを SDK に探させる）', () => {
    expect(buildS3Config({ AWS_REGION: 'ap-northeast-1' })).toEqual({ region: 'ap-northeast-1' });
  });

  it('片方だけなら credentials を渡さない', () => {
    expect(buildS3Config({ AWS_REGION: 'ap-northeast-1', AWS_ACCESS_KEY_ID: 'a' })).toEqual({
      region: 'ap-northeast-1',
    });
  });
});
