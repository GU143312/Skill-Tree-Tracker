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
        if (version === '20261227020000_study_and_classroom') {
          await client.query(`INSERT INTO "CourseStudentPermission"
            (id, "courseId", "studentUserId", "canEditOfficialTree", "updatedAt")
            VALUES ('member', 'taught', 'learner', true, now())`);
          await client.query(`INSERT INTO "TreeSnapshot"
            (id, "treeId", revision, name, "createdBy", data)
            VALUES ('version', 'migration-test', 1, 'Before', 'teacher',
              '{"nodes":[{"id":"old1","title":"Known","quizVersion":1}],"edges":[]}')`);
        }
        const sql = readFileSync(join(root, version, 'migration.sql'), 'utf8');
        if (version === '20261227053000_content_revision') {
          // Compare the same published course with and without an oversized
          // legacy edition, then run the real migration on the pending draft.
          for (const size of [40, 41]) {
            await client.query('BEGIN');
            await client.query('UPDATE "Node" SET "pendingVersion"=NULL');
            await client.query(
              `INSERT INTO "AssessmentQuestion"
              (id,"nodeId",prompt,options,"correctOptionIndex",difficulty,status,"generationMode","createdBy","updatedAt")
              SELECT 'extra-'||i,'old2','question '||i,'["a","b","c","d"]',0,'medium','approved','manual','review',now()
              FROM generate_series(1,$1::int) AS i`,
              [size],
            );
            await client.query(sql);
            const migrated = await client.query(
              'SELECT studio FROM "Course" WHERE id=\'taught\'',
            );
            expect(migrated.rows).toEqual([{ studio: size === 40 }]);
            await client.query('ROLLBACK');
          }
        }
        await client.query(sql);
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
        (await client.query('SELECT id FROM "Course" WHERE studio')).rows,
      ).toEqual([]);
      expect(
        (
          await client.query(
            'SELECT id,status,audience FROM "Course" ORDER BY id',
          )
        ).rows,
      ).toEqual([
        { id: 'draft', status: 'draft', audience: 'open' },
        { id: 'taught', status: 'published', audience: 'open' },
      ]);
      expect(
        (
          await client.query(
            'SELECT "studentUserId","groupId","canEditOfficialTree" FROM "CourseStudentPermission"',
          )
        ).rows,
      ).toEqual([
        { studentUserId: 'learner', groupId: null, canEditOfficialTree: true },
      ]);
      expect(
        (await client.query('SELECT data FROM "TreeSnapshot"')).rows,
      ).toEqual([
        {
          data: {
            nodes: [{ id: 'old1', title: 'Known', quizVersion: 1 }],
            edges: [],
          },
        },
      ]);
      expect(
        (
          await client.query(
            'SELECT id FROM "AssessmentQuestion" WHERE hint IS NULL AND explanation IS NULL',
          )
        ).rowCount,
      ).toBe(4);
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
