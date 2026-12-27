// Run with a disposable local test database after building the backend.
// Migrations and fixtures live only in the random private schema below.
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { CourseService } = require('../dist/src/courses/course.service');
const { LearningService } = require('../dist/src/learning/learning.service');

const student = {
  userId: 'learner',
  role: 'student',
  displayName: 'Learner',
  email: 'student@example.test',
};
const ownerUserId = 'instructor';

// Preserve the original public 2e36bd0 list query shape for comparison.
// Actual SQL counts can differ from the number of API calls because Prisma
// automatically batches some findUnique calls.
async function baseline(db) {
  await db.ensureReady();
  const courses = await db.course.findMany({
    where: { officialTree: { isPublic: true } },
    include: {
      owner: { select: { id: true, displayName: true, email: true } },
      officialTree: {
        select: {
          id: true,
          title: true,
          description: true,
          isPublic: true,
          treeType: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
  return Promise.all(
    courses.map(async (course) => {
      const courseId = course.id;
      const [permission, tree] = await Promise.all([
        db.courseStudentPermission.findUnique({
          where: {
            courseId_studentUserId: { courseId, studentUserId: student.userId },
          },
        }),
        db.tree.findFirst({
          where: {
            courseId,
            ownerUserId: student.userId,
            treeType: 'personal',
          },
          select: { id: true },
        }),
      ]);
      return {
        ...course,
        canEditOfficialTree: permission?.canEditOfficialTree ?? false,
        myPersonalTreeId: tree?.id ?? null,
      };
    }),
  );
}

async function fixtures(db, from, to) {
  const courses = Array.from({ length: to - from }, (_, i) => ({
    id: 'course' + (from + i),
    title: 'Course ' + (from + i),
    officialTreeId: 'tree' + (from + i),
    ownerUserId,
    status: 'published',
  }));
  await db.tree.createMany({
    data: courses.map((c) => ({
      id: c.officialTreeId,
      ownerUserId,
      title: c.title,
    })),
  });
  await db.course.createMany({ data: courses });
  for (const c of courses)
    await db.tree.update({
      where: { id: c.officialTreeId },
      data: { courseId: c.id },
    });
  await db.courseStudentPermission.createMany({
    data: courses.map((c) => ({
      studentUserId: student.userId,
      courseId: c.id,
    })),
  });
  const nodes = courses.flatMap((c) =>
    Array.from({ length: 6 }, (_, i) => ({
      id: c.id + '-' + i,
      title: 'Lesson ' + i,
      treeId: c.officialTreeId,
    })),
  );
  await db.node.createMany({ data: nodes });
  await db.edge.createMany({
    data: courses.flatMap((c) =>
      Array.from({ length: 5 }, (_, i) => ({
        treeId: c.officialTreeId,
        sourceNodeId: c.id + '-' + i,
        targetNodeId: c.id + '-' + (i + 1),
      })),
    ),
  });
  await db.assessmentQuestion.createMany({
    data: nodes.map((n) => ({
      id: 'q' + n.id,
      nodeId: n.id,
      prompt: 'Select A',
      options: ['A', 'B', 'C', 'D'],
      correctOptionIndex: 0,
      difficulty: 'easy',
      status: 'approved',
      generationMode: 'manual',
      createdBy: ownerUserId,
    })),
  });
  await db.assessmentAttempt.createMany({
    data: courses.map((c) => ({
      nodeId: c.id + '-0',
      userId: student.userId,
      questionId: 'q' + c.id + '-0',
      isCorrect: false,
      selectedOptionIndex: 1,
      status: 'failed',
    })),
  });
}

async function main() {
  const url = new URL(process.env.TEST_DATABASE_URL);
  assert(
    ['localhost', '[::1]', '127.0.0.1'].includes(url.hostname),
    'Use a local TEST_DATABASE_URL',
  );
  url.search = '';
  const schema = 'learning_bench_' + randomUUID().replaceAll('-', '');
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
    const migrations = join(__dirname, '../prisma/migrations');
    for (const version of readdirSync(migrations)
      .filter((v) => /^\d+_/.test(v))
      .sort()) {
      await pool.query(
        readFileSync(join(migrations, version, 'migration.sql'), 'utf8'),
      );
    }
    db = new PrismaClient({
      adapter: new PrismaPg(pool, { schema }),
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
    const catalog = new CourseService(db),
      learning = new LearningService(db);
    await db.user.createMany({
      data: [
        {
          id: student.userId,
          email: student.email,
          role: 'student',
          passwordHash: 'unused',
          displayName: student.displayName,
        },
        {
          id: ownerUserId,
          email: 'teacher@example.test',
          role: 'teacher',
          passwordHash: 'unused',
          displayName: 'Teacher',
        },
      ],
    });
    const results = [];
    let from = 0;
    for (const size of [10, 100]) {
      await fixtures(db, from, size);
      from = size;
      const endpoints = [
        ['baseline', () => baseline(db)],
        ['courses', () => catalog.listCourses(student)],
        ['overview', () => learning.overview(student)],
      ];
      for (const [method, call] of endpoints) {
        const measured = [];
        for (let i = 0; i < 9; i++) {
          queries = 0;
          const started = performance.now();
          const result = await call();
          const elapsed = performance.now() - started;
          assert.equal((result.trees ?? result).length, size);
          if (method === 'overview') assert.equal(result.mistakes.length, size);
          if (i >= 2) measured.push({ queries, elapsed });
        }
        const times = measured.map((m) => m.elapsed).sort((a, b) => a - b);
        const counts = measured.map((m) => m.queries);
        assert(Math.min(...counts) > 0, 'Query events missing');
        results.push({
          size,
          method,
          sqlMin: Math.min(...counts),
          sqlMax: Math.max(...counts),
          medianMs: +times[3].toFixed(2),
        });
      }
    }
    console.table(results);
    for (const method of ['courses', 'overview']) {
      const [small, big] = results.filter((r) => r.method === method);
      assert(
        big.sqlMax <= small.sqlMax + 1,
        method + ' query count scales with the number of courses',
      );
    }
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
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
