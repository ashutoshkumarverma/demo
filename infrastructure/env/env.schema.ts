import crypto from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1).default('file:./dev.db'),
  AUTH_TOKEN_SECRET: z.string().min(16).optional(),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  LOCAL_STORAGE_DIR: z.string().min(1).default('./storage/private'),
  S3_BUCKET: z.string().optional().default(''),
  S3_REGION: z.string().optional().default(''),
  S3_ENDPOINT: z.string().optional().default(''),
  FCM_PROJECT_ID: z.string().optional().default(''),
  APP_URL: z.string().optional().default('http://localhost:3000'),
});

export type AppEnvironment = z.infer<typeof envSchema> & {
  resolvedStorageDir: string;
  effectiveAuthSecret: string;
};

let cachedEnv: AppEnvironment | null = null;
const ephemeralDevSecret = crypto.randomBytes(32).toString('hex');

export function loadEnvironment(): AppEnvironment {
  if (cachedEnv) return cachedEnv;

  const parsed = envSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    PORT: process.env.PORT,
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_TOKEN_SECRET: process.env.AUTH_TOKEN_SECRET || undefined,
    STORAGE_DRIVER: process.env.STORAGE_DRIVER,
    LOCAL_STORAGE_DIR: process.env.LOCAL_STORAGE_DIR,
    S3_BUCKET: process.env.S3_BUCKET,
    S3_REGION: process.env.S3_REGION,
    S3_ENDPOINT: process.env.S3_ENDPOINT,
    FCM_PROJECT_ID: process.env.FCM_PROJECT_ID,
    APP_URL: process.env.APP_URL,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  if (parsed.data.NODE_ENV === 'production' && !parsed.data.AUTH_TOKEN_SECRET) {
    throw new Error('AUTH_TOKEN_SECRET is mandatory when NODE_ENV=production.');
  }

  cachedEnv = {
    ...parsed.data,
    resolvedStorageDir: path.resolve(process.cwd(), parsed.data.LOCAL_STORAGE_DIR),
    effectiveAuthSecret: parsed.data.AUTH_TOKEN_SECRET ?? ephemeralDevSecret,
  };

  return cachedEnv;
}
