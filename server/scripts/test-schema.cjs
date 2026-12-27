// One random PostgreSQL schema per run, even on a seeded test database.
// Do not import app modules or dotenv until TEST_DATABASE_URL is checked.
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { PrismaClient } = require('@prisma/client');
const { pgAdapter } = require('../dist/src/pg-adapter');

async function isolated(work) {
  assert(
    process.env.NODE_ENV !== 'production' && process.env.TEST_DATABASE_URL,
    'Use a local TEST_DATABASE_URL outside production',
  );
  const url = new URL(process.env.TEST_DATABASE_URL);
  assert(
    ['localhost', '[::1]', '127.0.0.1'].includes(url.hostname) &&
      ['postgres:', 'postgresql:'].includes(url.protocol),
    'Use a local TEST_DATABASE_URL',
  );
  url.search = '';
  const schema = 'stt_check_' + randomUUID().replaceAll('-', '');
  const pool = new Pool({
    connectionString: url.href,
    options: '-c search_path=' + schema,
  });
  let created = false,
    db;
  try {
    await pool.query('CREATE SCHEMA ' + schema);
    created = true;
    assert.equal(
      (await pool.query('SELECT current_schema() AS name')).rows[0].name,
      schema,
    );
    const dir = join(__dirname, '../prisma/migrations');
    for (const v of readdirSync(dir)
      .filter((n) => /^\d+_/.test(n))
      .sort()) {
      await pool.query(readFileSync(join(dir, v, 'migration.sql'), 'utf8'));
    }
    db = new PrismaClient({
      adapter: pgAdapter(pool, schema),
      log: [{ level: 'query', emit: 'event' }],
    });
    db.ensureReady = async () => {
      await db.$queryRaw`SELECT 1`;
      return true;
    };
    let queries = 0;
    db.$on('query', () => queries++);
    assert.equal(
      (await db.$queryRaw`SELECT current_schema() AS name`)[0].name,
      schema,
    );
    assert.equal(await db.user.count(), 0);
    return await work(db, () => queries);
  } finally {
    try {
      await db?.$disconnect();
    } finally {
      try {
        if (created) await pool.query('DROP SCHEMA ' + schema + ' CASCADE');
      } finally {
        await pool.end();
      }
    }
  }
}

async function localHttp(work) {
  return isolated(async (db, queries) => {
    Object.assign(process.env, {
      NODE_ENV: 'test',
      ENABLE_DEMO_SEED: 'false',
      DISABLE_HOCUSPOCUS: 'true',
      JWT_SECRET: randomUUID(),
      DATABASE_URL: '',
      ANTHROPIC_API_KEY: '',
      GEMINI_API_KEY: '',
    });
    const { Test } = require('@nestjs/testing');
    const { AppModule } = require('../dist/src/app.module');
    const { PrismaService } = require('../dist/src/prisma.service');
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    const app = mod.createNestApplication();
    try {
      await app.listen(0, '127.0.0.1');
      const host = await app.getUrl();
      const api = async (path, token, data, method = data ? 'POST' : 'GET') => {
        const res = await fetch(host + path, {
          method,
          body: JSON.stringify(data),
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { authorization: 'Bearer ' + token } : {}),
          },
        });
        assert(res.ok, method + ' ' + path + ' ' + res.status);
        return res.json();
      };
      return await work({ db, queries, api });
    } finally {
      await app.close();
    }
  });
}
module.exports = { isolated, localHttp };
