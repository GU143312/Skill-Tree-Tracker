import * as dotenv from 'dotenv';
import * as path from 'path';

const envTestPath = path.resolve(__dirname, '../.env.test');
const fallbackEnvPath = path.resolve(__dirname, '../.env');

dotenv.config({ path: envTestPath });
dotenv.config({ path: fallbackEnvPath });

if (!process.env.DISABLE_HOCUSPOCUS) {
  process.env.DISABLE_HOCUSPOCUS = 'true';
}

// Keep e2e deterministic and offline-safe:
// assessment e2e expects mock/fallback behavior, not external provider calls.
process.env.ANTHROPIC_API_KEY = '';
process.env.GEMINI_API_KEY = '';
