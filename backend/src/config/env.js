import { z } from 'zod';

const optional = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  SUPABASE_PUBLISHABLE_KEY: z.string().trim().min(20),
  SUPABASE_SECRET_KEY: optional,
  // Older projects call the same key "service_role"; accept either name.
  SUPABASE_SERVICE_ROLE_KEY: optional,
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
  CLIENT_IP_HEADER: optional,
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DOCUMENT_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
  // "Forgot password" emails.
  RESEND_API_KEY: optional,
  EMAIL_FROM: optional,
  WEB_URL: optional.pipe(z.url({ protocol: /^https?$/ }).optional()),
  // The AI assistant and AI reading of documents (Google Gemini). The models
  // are tried in this order; each has its own free limit.
  GEMINI_API_KEY: optional,
  GEMINI_MODEL: z.string().trim().min(1).default('gemini-3.5-flash-lite,gemini-3.1-flash-lite'),
  GEMINI_DOCUMENT_MODEL: z.string().trim().min(1).default('gemini-4-hydrogen,gemini-3.5-flash-lite'),
  GEMINI_EMBEDDING_MODEL: z.string().trim().min(1).default('gemini-embedding-2'),
});

const trimSlashes = (address) => address?.replace(/\/+$/, '');
const list = (text) =>
  text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

/**
 * Reads and checks the server configuration. Throws with a readable list of
 * problems instead of starting with a half-working setup.
 */
export function loadConfig(source = process.env) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'config'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid server configuration. ${problems}`);
  }
  const env = parsed.data;
  const corsOrigins = list(env.CORS_ORIGINS).map(trimSlashes);
  return {
    env: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    port: env.PORT,
    supabase: {
      url: trimSlashes(env.SUPABASE_URL),
      publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
      secretKey: env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY,
    },
    corsOrigins,
    // Where links in emails lead. Never taken from a request, which anyone could make up.
    webUrl: trimSlashes(env.WEB_URL) ?? corsOrigins.find((origin) => !origin.includes('*')),
    email: {
      apiKey: env.RESEND_API_KEY,
      // Resend's own test address: it only reaches the person who owns the Resend account.
      from: env.EMAIL_FROM ?? 'OMSU-GUIDE <onboarding@resend.dev>',
    },
    ai: {
      apiKey: env.GEMINI_API_KEY,
      models: list(env.GEMINI_MODEL),
      documentModels: list(env.GEMINI_DOCUMENT_MODEL),
      embeddingModel: env.GEMINI_EMBEDDING_MODEL,
    },
    trustProxy: env.TRUST_PROXY,
    clientIpHeader: env.CLIENT_IP_HEADER?.toLowerCase(),
    logLevel: env.LOG_LEVEL,
    documentUrlTtl: env.DOCUMENT_URL_TTL_SECONDS,
    storageBucket: 'academic-documents',
  };
}
