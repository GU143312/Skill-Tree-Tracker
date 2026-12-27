import { config } from 'dotenv';
import { resolve } from 'node:path';

// Do not silently inherit a developer's normal DATABASE_URL for mutating tests.
const settings = config({
  path: resolve(__dirname, '../.env.test'),
  quiet: true,
});
const target = process.env.TEST_DATABASE_URL || settings.parsed?.DATABASE_URL;
if (!target)
  throw new Error(
    'E2E needs an isolated database. Set TEST_DATABASE_URL or use server/.env.test.',
  );
process.env.DATABASE_URL = target;
process.env.NODE_ENV = 'test';
process.env.DISABLE_HOCUSPOCUS = 'true';
process.env.ENABLE_DEMO_SEED = 'false';
process.env.GEMINI_API_KEY = '';
process.env.ANTHROPIC_API_KEY = '';
