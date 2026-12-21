import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { createRemoteJWKSet } from 'jose';
import { Pool } from 'pg';
import { AppModule } from './app.module';
import { loadConfig } from './config';
import { SupabaseIdentityAdmin } from './platform/members';
import { PiiCrypto } from './platform/pii';
import { LocalDiskStore, SupabaseStorageStore } from './modules/documents/file-store';
import multipart from '@fastify/multipart';
import { poolRunner } from './platform/pg-runner';

async function bootstrap(): Promise<void> {
  const cfg = loadConfig();
  const issuer = `${cfg.SUPABASE_URL}/auth/v1`;
  const deps = {
    runner: poolRunner(new Pool({ connectionString: cfg.DATABASE_URL, max: 10, connectionTimeoutMillis: 10_000, statement_timeout: 20_000, idle_in_transaction_session_timeout: 30_000 })),
    jwks: createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)),
    issuer,
  };
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.register(deps, {
    admin: new SupabaseIdentityAdmin(cfg.SUPABASE_URL, cfg.SUPABASE_SERVICE_ROLE_KEY),
    redirectTo: `${cfg.WEB_ORIGIN}/auth/confirm`,
  }, new PiiCrypto(cfg.PII_KEY),
    cfg.STORAGE_DRIVER === 'supabase'
      ? new SupabaseStorageStore(cfg.SUPABASE_URL, cfg.SUPABASE_SERVICE_ROLE_KEY, cfg.STORAGE_BUCKET)
      : new LocalDiskStore(cfg.STORAGE_DIR)), new FastifyAdapter());
  await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024 + 1, files: 1 } });
  app.enableCors({ origin: cfg.WEB_ORIGIN, credentials: true });
  await app.listen(cfg.PORT, '0.0.0.0');
}

bootstrap().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
