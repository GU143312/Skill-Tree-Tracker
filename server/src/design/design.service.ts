import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type CourseDesign, type Tree } from '@prisma/client';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types';
import { HocusPocusService } from '../collab/hocuspocus.service';
import { PrismaService } from '../prisma.service';
import {
  asMetadata,
  canRead,
  graphAccess,
  lockGraph,
} from '../tree/graph-state';
import { graphImpact, verifyImpact } from '../tree/snapshots';
import { getKit, listKits, resource } from './kits';
import { compare, readLive, release, type Live } from './live';
import {
  documentSchema,
  inspect,
  materialSchema,
  newAssessment,
  recoverItemKeys,
  type CourseDocument,
  type Issue,
  type Stamp,
  type publishSchema,
  type saveSchema,
} from './document';

type Tx = Prisma.TransactionClient;
type Context = {
  sourceKey: string | null;
  tx: Tx;
  tree: Tree;
  draft: CourseDesign | null;
  live: Live;
};
function teacher(user: AuthUser) {
  if (user.role !== 'teacher')
    throw new ForbiddenException('Only teachers can design courses.');
}
function verifyStamp(ctx: Context, stamp: Stamp, rebase = false) {
  const { draft, tree } = ctx;
  if (
    (draft?.id ?? null) !== stamp.draftId ||
    (draft?.revision ?? 0) !== stamp.expectedRevision ||
    tree.contentRevision !== stamp.baseRevision ||
    (!rebase && draft && draft.baseRevision !== tree.contentRevision)
  )
    throw new ConflictException(
      'The draft or live course changed. Compare versions before saving.',
    );
}
function validation(
  document: CourseDocument,
  live: Live,
  sourceKey: string | null,
) {
  const issues = inspect(document, live.document);
  const owners = new Map<string, string>();
  for (const [key, node] of live.nodes)
    for (const q of node.assessmentQuestions) owners.set(q.itemKey, key);
  for (const lesson of document.lessons)
    lesson.questions.forEach((q, i) => {
      if (!q.itemKey && live.all.get(lesson.key)?.questions.length)
        issues.push({
          code: 'identity',
          key: lesson.key,
          question: i,
          level: 'warning',
        });
      if (
        q.itemKey &&
        owners.has(q.itemKey) &&
        owners.get(q.itemKey) !== lesson.key
      )
        issues.push({
          code: 'itemKey',
          key: lesson.key,
          question: i,
          level: 'error',
        });
    });
  for (const l of document.lessons) {
    if (l.project && sourceKey !== 'python-orders')
      issues.push({ code: 'project', key: l.key, level: 'error' });
    const old = live.all.get(l.key);
    if (
      old &&
      live.nodes.get(l.key)?.archivedAt &&
      newAssessment(l, old) &&
      l.mastery === 'unset'
    )
      issues.push({ code: 'mastery', key: l.key, level: 'error' });
  }
  for (const key of live.pending)
    issues.push({ code: 'pending', key, level: 'error' });
  return issues;
}
async function result(ctx: Context) {
  const { tx, tree, live, draft } = ctx;
  const document = draft
    ? recoverItemKeys(documentSchema.parse(draft.data), live.all)
    : live.document;
  const issues: Issue[] = validation(document, live, ctx.sourceKey);
  const changes = compare(document, live);
  const affected = changes.flatMap((c) => {
    const node = live.nodes.get(c.key);
    return node &&
      c.kinds.some((k) => ['quiz', 'retire', 'feedback'].includes(k))
      ? [{ nodeId: node.id, version: node.quizVersion }]
      : [];
  });
  const completions = affected.length
    ? await tx.learningCompletion.groupBy({
        by: ['nodeId'],
        where: { OR: affected },
        _count: true,
      })
    : [];
  const totals = new Map(completions.map((r) => [r.nodeId, r._count]));
  // Aggregate over current scored editions. Private drafts and self-checks
  // never enter the instructor's publication review.
  const attempts = affected.length
    ? await tx.$queryRaw<
        { nodeId: string; inProgress: number; unresolved: number }[]
      >`
    WITH open AS (
      SELECT a."nodeId",a."userId",a."questionId",bool_or(a."isCorrect") AS passed
      FROM "AssessmentAttempt" a
      JOIN "AssessmentQuestion" q ON q.id=a."questionId" AND q."nodeId"=a."nodeId"
      JOIN "Node" n ON n.id=a."nodeId" AND q.version=n."quizVersion"
      JOIN "User" u ON u.id=a."userId" AND u.role='student'
      LEFT JOIN "LearningCompletion" c ON c."nodeId"=n.id AND c."userId"=u.id AND c.version=q.version
      WHERE c."userId" IS NULL AND q.status='approved'
        AND n.id IN (${Prisma.join(affected.map((n) => n.nodeId))})
      GROUP BY a."nodeId",a."userId",a."questionId"
    )
    SELECT "nodeId",count(DISTINCT "userId")::int AS "inProgress",
      (count(*) FILTER (WHERE NOT passed))::int AS unresolved FROM open GROUP BY "nodeId"
  `
    : [];
  const underway = new Map(attempts.map((a) => [a.nodeId, a]));
  return {
    sourceKey: ctx.sourceKey,
    draftId: draft?.id ?? null,
    revision: draft?.revision ?? 0,
    baseRevision: draft?.baseRevision ?? tree.contentRevision,
    liveRevision: tree.contentRevision,
    updatedAt: draft?.updatedAt ?? null,
    document,
    live: live.document,
    quizVersions: Object.fromEntries(
      live.document.lessons.map((l) => [
        l.key,
        live.nodes.get(l.key)!.quizVersion,
      ]),
    ),
    inferred: live.inferred,
    impact: { ...(await graphImpact(tx, tree.id)), revision: tree.revision },
    issues,
    changes: changes.map((c) => {
      const id = live.nodes.get(c.key)?.id ?? '';
      const completions = totals.get(id) ?? 0;
      const { inProgress = 0, unresolved = 0 } = underway.get(id) ?? {};
      const policy = document.lessons.find((l) => l.key === c.key)?.mastery;
      return {
        ...c,
        completions,
        inProgress,
        unresolved,
        retake: c.kinds.includes('quiz')
          ? inProgress + (policy === 'retake' ? completions : 0)
          : 0,
      };
    }),
  };
}

@Injectable()
export class DesignService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly collab: HocusPocusService,
  ) {}

  kits(user: AuthUser) {
    teacher(user);
    return listKits();
  }
  kit(user: AuthUser, key: string) {
    teacher(user);
    return getKit(key);
  }

  async asset(user: AuthUser, nodeId: string, name: string) {
    const node = await this.prisma.node.findFirst({
      where: { id: nodeId, archivedAt: null },
      include: { tree: { include: graphAccess(user.userId) } },
    });
    if (!node || !canRead(user, node.tree))
      throw new NotFoundException('Lesson unavailable.');
    const material = materialSchema.safeParse(asMetadata(node.metadata).lesson);
    if (!material.success || !material.data.assets.some((a) => a === name))
      throw new NotFoundException('File not in this lesson.');
    return resource(name);
  }

  private async create(
    tx: Tx,
    author: string,
    title: string,
    description: string,
    document: CourseDocument,
    source?: { key: string; version: string },
  ) {
    const tree = await tx.tree.create({
      data: {
        title,
        description,
        ownerUserId: author,
        isPublic: false,
        treeType: 'official',
      },
    });
    const course = await tx.course.create({
      data: {
        ownerUserId: author,
        title,
        description,
        officialTreeId: tree.id,
        studio: true,
        sourceKey: source?.key,
        sourceVersion: source?.version,
        status: 'draft',
        design: {
          create: {
            authorUserId: author,
            baseRevision: tree.contentRevision,
            data: {
              ...document,
              lessons: document.lessons.map((l) => ({
                ...l,
                questions: l.questions.map((q) => {
                  return { ...q, itemKey: randomUUID() };
                }),
              })),
            },
          },
        },
      },
    });
    await tx.tree.update({
      where: { id: tree.id },
      data: { courseId: course.id },
    });
    return { courseId: course.id, created: true };
  }

  async install(user: AuthUser, key: string) {
    teacher(user);
    const { info, document } = getKit(key);
    return this.prisma.$transaction(async (tx) => {
      await lockGraph(tx, 'install:' + user.userId + ':' + key);
      const existing = await tx.course.findFirst({
        where: { ownerUserId: user.userId, sourceKey: key },
      });
      if (existing)
        return {
          courseId: existing.id,
          created: false,
          updateAvailable: existing.sourceVersion !== info.version,
        };
      return this.create(
        tx,
        user.userId,
        info.title,
        info.description,
        document,
        info,
      );
    });
  }
  async copy(user: AuthUser, id: string, title: string) {
    return this.withCourse(user, id, true, (ctx) =>
      this.create(ctx.tx, user.userId, title, ctx.tree.description ?? '', {
        ...ctx.live.document,
        lessons: ctx.live.document.lessons.map((lesson) => {
          const duplicate = { ...lesson };
          delete duplicate.project;
          return duplicate;
        }),
        syllabus: { ...ctx.live.document.syllabus, memo: '' },
      }),
    );
  }
  private async withCourse<T>(
    user: AuthUser,
    id: string,
    write: boolean,
    fn: (ctx: Context) => Promise<T>,
  ) {
    teacher(user);
    return this.prisma.$transaction(
      async (tx) => {
        const ref = await tx.course.findUnique({
          where: { id },
          select: { officialTreeId: true, ownerUserId: true, sourceKey: true },
        });
        if (!ref) throw new NotFoundException('Missing course.');
        if (ref.ownerUserId !== user.userId)
          throw new ForbiddenException(
            'This course belongs to another teacher.',
          );
        if (write) await lockGraph(tx, ref.officialTreeId);
        const tree = await tx.tree.findUnique({
          where: {
            id: ref.officialTreeId,
            ownerUserId: user.userId,
            courseId: id,
          },
        });
        if (!tree) throw new NotFoundException('Official tree unavailable.');
        const draft = await tx.courseDesign.findUnique({
          where: { courseId: id },
        });
        if (draft && draft.authorUserId !== user.userId)
          throw new ForbiddenException();
        const live = await readLive(tx, tree);
        return fn({ tx, tree, draft, live, sourceKey: ref.sourceKey });
      },
      {
        isolationLevel: write
          ? Prisma.TransactionIsolationLevel.ReadCommitted
          : Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 20000,
      },
    );
  }
  get(user: AuthUser, id: string) {
    return this.withCourse(user, id, false, result);
  }
  save(user: AuthUser, id: string, input: z.infer<typeof saveSchema>) {
    return this.withCourse(user, id, true, async (ctx) => {
      verifyStamp(ctx, input, input.rebase);
      if (ctx.live.pending.length)
        throw new BadRequestException(
          '请先处理官方树的待审核题组。 · Resolve pending quizzes before starting a design.',
        );
      const data = {
        data: recoverItemKeys(input.document, ctx.live.all),
        baseRevision: ctx.tree.contentRevision,
      };
      if (!ctx.draft)
        await ctx.tx.course.updateMany({
          where: { id, studio: false },
          data: { studio: true },
        });
      const draft = await ctx.tx.courseDesign.upsert({
        where: { courseId: id },
        create: { ...data, authorUserId: user.userId, courseId: id },
        update: { ...data, revision: { increment: 1 } },
      });
      return result({ ...ctx, draft });
    });
  }
  discard(user: AuthUser, id: string, input: Stamp) {
    return this.withCourse(user, id, true, async (ctx) => {
      verifyStamp(ctx, input, true);
      await ctx.tx.courseDesign.deleteMany({
        where: { courseId: id, authorUserId: user.userId },
      });
      return result({ ...ctx, draft: null });
    });
  }
  async publish(
    user: AuthUser,
    id: string,
    input: z.infer<typeof publishSchema>,
  ) {
    const done = await this.withCourse(user, id, true, async (ctx) => {
      verifyStamp(ctx, input);
      const { tx, tree, draft, live } = ctx;
      if (!draft)
        throw new BadRequestException('Save the design before publishing.');
      const document = recoverItemKeys(
        documentSchema.parse(draft.data),
        live.all,
      );
      const issues = validation(document, live, ctx.sourceKey);
      if (
        issues.some((i) => i.level === 'error') ||
        (!input.acceptWarnings && issues.length)
      )
        throw new BadRequestException({
          message: 'Review the publication checks.',
          issues,
        });
      const impact = await graphImpact(tx, tree.id);
      verifyImpact(impact, input.impactToken, tree.revision);
      return {
        treeId: tree.id,
        result: await release(tx, tree, id, user.userId, document, live),
      };
    });
    this.collab.published(done.treeId, done.result.revision);
    return done.result;
  }
}
