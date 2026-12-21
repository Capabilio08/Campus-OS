import { z } from 'zod';

const schema = z.object({
  SUPABASE_URL: z.string().url(),
  DATABASE_URL: z.string().min(1), // pooled connection string for the erp_app role
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20), // server-only; never expose to the browser
  PII_KEY: z.string().min(40), // 32 random bytes, base64. Losing it makes encrypted fields unreadable.
  STORAGE_DRIVER: z.enum(['local', 'supabase']).default('local'), // local disk for development, supabase for production
  STORAGE_DIR: z.string().default('.storage'),
  STORAGE_BUCKET: z.string().default('erp-documents'),
  PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid environment: ${fields}`);
  }
  return parsed.data;
}
