import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { randomUUID } from 'crypto';
import path from 'path';

// キーが両方そろっているときだけ使う。なければ指定せず、SDK が IAM ロールなどを自動で探す
export function buildS3Config(env: NodeJS.ProcessEnv = process.env) {
  const accessKeyId = env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = env.AWS_SECRET_ACCESS_KEY;
  return {
    region: env.AWS_REGION!,
    ...(accessKeyId && secretAccessKey
      ? { credentials: { accessKeyId, secretAccessKey } }
      : {}),
  };
}

const s3 = new S3Client(buildS3Config());

export async function uploadToS3(file: Express.Multer.File): Promise<string> {
  const ext = path.extname(file.originalname).toLowerCase();
  const key = `uploads/${randomUUID()}${ext}`;

  await s3.send(new PutObjectCommand({
    Bucket:      process.env.S3_BUCKET_NAME!,
    Key:         key,
    Body:        file.buffer,
    ContentType: file.mimetype,
  }));

  return `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;
}
