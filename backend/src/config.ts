import { z } from 'zod';

const optional = z.string().optional().transform(s => s || undefined);

const env = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(4000),
    /** 127.0.0.1 behind nginx, so nobody reaches the API directly with a forged X-Forwarded-For. */
    HOST: z.string().default('0.0.0.0'),
    MONGODB_URL: z.string().regex(/^mongodb(\+srv)?:\/\//, 'MONGODB_URL must start with mongodb:// or mongodb+srv://'),
    DB_POOL: z.coerce.number().default(20),
    /** Empty = in-memory Redis (dev only). */
    REDIS_URL: optional.pipe(z.url().optional()),
    CORS_ORIGINS: z.string().default('http://localhost:5173').transform(s => s.split(',')),
    // Only true behind nginx/LB; otherwise clients could spoof X-Forwarded-For and dodge rate limits
    TRUST_PROXY: z.stringbool().default(false),
    /** Base URL the API is reached at; upload URLs are built from it. */
    PUBLIC_URL: z.url().default('http://localhost:4000'),
    UPLOAD_DIR: z.string().default('./uploads'),
    /** HMAC key for OTP codes. */
    OTP_SECRET: z.string().min(32).default('dev-only-otp-secret-change-me-in-production'),
    /** SMS Hub India send URL with {phone} and {otp} placeholders. Empty = every OTP is 123456 (pre-launch only). */
    SMS_URL: optional,
    /** Android app hashes (one per signing key) allowed into the OTP SMS, comma separated; see lib/sms.ts. */
    SMS_APP_HASHES: z.string().default('').transform(s => s.split(',')),
    /** "+91XXXXXXXXXX:123456": that number always signs in with that code and gets no SMS (store review / demo). */
    FIXED_OTP: z.string().regex(/^\+91[6-9]\d{9}:\d{6}$/).optional().or(z.literal('').transform(() => undefined)),
    /** Public project id: sign-ins from outside India bring an ID token made for it (lib/firebase.ts). */
    FIREBASE_PROJECT_ID: z.string().default('orier-8fd47'),
    LIVEKIT_URL: optional,
    LIVEKIT_API_KEY: optional,
    LIVEKIT_API_SECRET: optional,
    /** Path to the Firebase service-account JSON. Empty = push disabled. */
    FCM_SERVICE_ACCOUNT: optional,
  })
  .refine(e => e.NODE_ENV !== 'production' || (e.REDIS_URL && !e.OTP_SECRET.startsWith('dev-only') && e.SMS_URL), {
    message: 'Production needs REDIS_URL, a real OTP_SECRET and SMS_URL (without it every code is 123456: anyone signs in as anyone)',
  })
  .parse(process.env);

export const config = { ...env, isProd: env.NODE_ENV === 'production', isTest: env.NODE_ENV === 'test' };
