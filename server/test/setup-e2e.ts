import { config } from 'dotenv';
import { resolve } from 'node:path';

config({ path: resolve(__dirname, '../.env.test'), quiet: true });
if (process.env.TEST_DATABASE_URL)
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
if (!process.env.DATABASE_URL)
  throw new Error(
    'E2E needs a migrated and seeded test database. Set TEST_DATABASE_URL or use server/.env.test.',
  );
process.env.NODE_ENV = 'test';
process.env.DISABLE_HOCUSPOCUS = 'true';
process.env.ENABLE_DEMO_SEED = 'false';
process.env.GEMINI_API_KEY = '';
process.env.ANTHROPIC_API_KEY = '';
