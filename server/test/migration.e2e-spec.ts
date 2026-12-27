import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

describe('Legacy upgrade in an isolated PostgreSQL schema', () => {
  it('imports supported mastery only, keeps attempts, and separates drafts', async () => {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    const schema = 'migration_' + randomUUID().replaceAll('-', '');
    const root = join(__dirname, '../prisma/migrations');
    const versions = readdirSync(root)
      .filter((v) => /^\d+_/.test(v))
      .sort();
    try {
      await client.query('CREATE SCHEMA ' + schema);
      await client.query('SET search_path TO ' + schema);
      for (const version of versions) {
        if (version === '20261227010000_individual_learning')
          await client.query(
            readFileSync(join(__dirname, 'fixtures/legacy.sql'), 'utf8'),
          );
        await client.query(
          readFileSync(join(root, version, 'migration.sql'), 'utf8'),
        );
      }
      const completions = await client.query(
        'SELECT "nodeId","userId",version FROM "LearningCompletion"',
      );
      expect(completions.rows).toEqual([
        { nodeId: 'old1', userId: 'learner', version: 1 },
      ]);
      expect(
        (await client.query('SELECT id FROM "AssessmentAttempt"')).rowCount,
      ).toBe(4);
      expect(
        (await client.query('SELECT id FROM "Node" WHERE "pendingVersion"=2'))
          .rows,
      ).toEqual([{ id: 'old1' }]);
      expect(
        (await client.query('SELECT id,status FROM "Course" ORDER BY id')).rows,
      ).toEqual([
        { id: 'draft', status: 'draft' },
        { id: 'taught', status: 'published' },
      ]);
      expect(
        (await client.query('SELECT id FROM "Tree" WHERE "isPublic"')).rows,
      ).toEqual([{ id: 'migration-test' }]);
    } finally {
      await client.query('ROLLBACK');
      await client.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
      await client.end();
    }
  });
});
