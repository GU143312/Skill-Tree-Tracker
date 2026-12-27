import { BadRequestException, ConflictException } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import {
  Prisma,
  type Node,
  type AssessmentQuestion,
  type Tree,
} from '@prisma/client';
import { taskIdentity } from './task';
import { asMetadata, bumpGraph } from '../tree/graph-state';
import { presentationOf, presentQuestions } from './presentation';
import { layoutDraft } from '../tree/layout';
import { captureGraph } from '../tree/snapshots';
import {
  carryCompletions,
  nextVersion,
} from '../assessment/assessment.service';
import {
  documentSchema,
  materialSchema,
  materialOf,
  newAssessment,
  sameQuiz,
  syllabusSchema,
  type Lesson,
  type CourseDocument,
  type Quiz,
} from './document';

type Tx = Prisma.TransactionClient;
type LiveNode = Node & { assessmentQuestions: AssessmentQuestion[] };

function stableKey(n: Node) {
  const material = materialSchema.safeParse(asMetadata(n.metadata).lesson);
  return material.success ? material.data.key : 'legacy.' + n.id;
}
function viewQuestion(q: AssessmentQuestion): Quiz {
  const choices = Array.isArray(q.options) ? q.options.map(String) : [];
  return {
    itemKey: q.itemKey,
    prompt: q.prompt,
    target: q.learningTarget ?? '',
    options: choices,
    correctOptionIndex: q.correctOptionIndex,
    difficulty: q.difficulty as Quiz['difficulty'],
    hint: q.hint ?? '',
    explanation: q.explanation ?? '',
    feedback: Array.isArray(q.choiceFeedback)
      ? q.choiceFeedback.map(String)
      : ['', '', '', ''],
    reviewed: true,
  };
}
export function guessWeek(subtitle: unknown) {
  const match =
    typeof subtitle === 'string'
      ? /^(?:Week\s+(\d{1,2})|第\s*(\d{1,2})\s*周)$/i.exec(subtitle.trim())
      : null;
  const num = Number(match?.[1] ?? match?.[2]);
  return num >= 1 && num <= 52 ? num : null;
}
function toLesson(n: LiveNode, requires: string[]): Lesson {
  const meta = asMetadata(n.metadata);
  const lesson = materialSchema.safeParse(meta.lesson);
  const questions = presentQuestions(
    n.assessmentQuestions.filter((q) => q.version === n.quizVersion),
    n.quizPresentation,
  ).map(viewQuestion);
  const key = stableKey(n);
  return {
    title: n.title,
    description: typeof meta.description === 'string' ? meta.description : '',
    locked: n.manualLocked,
    requires,
    questions,
    mastery: 'unset',
    ...(lesson.success
      ? lesson.data
      : {
          key,
          week: typeof meta.week === 'number' ? meta.week : null,
          minutes:
            typeof meta.estimatedMinutes === 'number'
              ? meta.estimatedMinutes
              : 0,
          objective: typeof meta.objective === 'string' ? meta.objective : '',
          input: '',
          example: '',
          output: '',
          task: '',
          checks: [],
          misconception: '',
          assets: [],
          rubric: [],
          type: questions.length ? 'quiz' : 'self',
        }),
  };
}

export async function readLive(
  tx: Tx,
  tree: Tree,
  mode: 'design' | 'status' = 'design',
) {
  const rows = await tx.node.findMany({
    where: { treeId: tree.id },
    include: {
      assessmentQuestions: {
        where: { status: 'approved' },
        orderBy: [{ createdAt: 'asc' }, { batchIndex: 'asc' }, { id: 'asc' }],
      },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  const edges = await tx.edge.findMany({
    where: { treeId: tree.id },
    orderBy: { sourceNodeId: 'asc' },
  });
  const keys = new Map(rows.map((r) => [r.id, stableKey(r)]));
  const parents = new Map<string, string[]>();
  for (const e of edges) {
    const prev = parents.get(e.targetNodeId) ?? [];
    prev.push(keys.get(e.sourceNodeId)!);
    parents.set(e.targetNodeId, prev);
  }
  const nodes = new Map<string, LiveNode>();
  const all = new Map<string, Lesson>();
  const lessons: Lesson[] = [];
  const inferred: { key: string; week: number }[] = [];
  const pending: string[] = [];
  for (const row of rows) {
    const item = toLesson(row, (parents.get(row.id) ?? []).sort());
    if (nodes.has(item.key))
      throw new ConflictException('Two lessons share a stable key.');
    nodes.set(item.key, row);
    all.set(item.key, item);
    if (!row.archivedAt) {
      lessons.push(item);
      if (row.pendingVersion != null) pending.push(item.key);
      const guess = guessWeek(asMetadata(row.metadata).subtitle);
      if (!item.week && guess && !asMetadata(row.metadata).lesson)
        inferred.push({ key: item.key, week: guess });
    }
  }
  const position = (l: Lesson) =>
    Number(
      asMetadata(nodes.get(l.key)!.metadata).lessonOrder ??
        Number.MAX_SAFE_INTEGER,
    );
  lessons.sort((a, b) => position(a) - position(b));
  const saved = syllabusSchema.safeParse(tree.syllabus);
  const input: CourseDocument = {
    syllabus: saved.success
      ? saved.data
      : {
          weeks: Math.max(
            4,
            ...lessons.map((l) => l.week ?? 0),
            ...inferred.map((i) => i.week),
          ),
          weeklyMinutes: 90,
          memo: '',
          requiredTopics: [],
        },
    lessons,
  };
  // Studio size limits must never truncate old questions or prevent reopening
  // a valid course in the classic workflow. Both routes still run inspect().
  const parsed = documentSchema.safeParse(input);
  if (
    !parsed.success &&
    !(
      mode === 'status' &&
      parsed.error.issues.every((i) => i.code === 'too_big')
    )
  ) {
    const path = parsed.error.issues[0]?.path.join('.');
    throw new BadRequestException(
      '旧课数据超出课程设计规格。请在官方树中核对课节、前置和题组。 · Check this course in the official tree. Design supports 150 lessons, 100 prerequisites and 40 questions per lesson. (' +
        path +
        ')',
    );
  }
  const document = parsed.success ? parsed.data : input;
  return { document, nodes, all, inferred, pending };
}
export type Live = Awaited<ReturnType<typeof readLive>>;

export function compare(doc: CourseDocument, live: Live) {
  const changes: { key: string; title: string; kinds: string[] }[] = [];
  const released = new Map(live.document.lessons.map((l, i) => [l.key, i]));
  const next = new Set(doc.lessons.map((l) => l.key));
  for (const [i, n] of doc.lessons.entries()) {
    const old = live.all.get(n.key),
      kinds: string[] = [];
    if (old?.project !== n.project)
      kinds.push(n.project ? 'projectOn' : 'projectOff');
    if (
      old &&
      (old.project || n.project) &&
      taskIdentity(old).taskKey !== taskIdentity(n).taskKey
    )
      kinds.push('projectChanged');
    if (!old) kinds.push('add');
    else {
      if (!released.has(n.key)) kinds.push('reactivate');
      if (old.week !== n.week || released.get(n.key) !== i) kinds.push('move');
      if (old.requires.join('|') !== [...n.requires].sort().join('|'))
        kinds.push('requires');
      if (!sameQuiz(old, n))
        kinds.push(newAssessment(old, n) ? 'quiz' : 'feedback');
      if (
        old.title !== n.title ||
        old.description !== n.description ||
        old.locked !== n.locked ||
        JSON.stringify({ ...materialOf(old), week: null, type: null }) !==
          JSON.stringify({ ...materialOf(n), week: null, type: null })
      )
        kinds.push('content');
    }
    if (kinds.length) changes.push({ key: n.key, title: n.title, kinds });
  }
  for (const l of live.document.lessons)
    if (!next.has(l.key))
      changes.push({ key: l.key, title: l.title, kinds: ['retire'] });
  if (JSON.stringify(doc.syllabus) !== JSON.stringify(live.document.syllabus))
    changes.push({ key: '', title: '', kinds: ['settings'] });
  return changes;
}

export async function release(
  tx: Tx,
  tree: Tree,
  courseId: string,
  author: string,
  doc: CourseDocument,
  live: Live,
) {
  const schedule = layoutDraft({
    durationWeeks: doc.syllabus.weeks,
    nodes: doc.lessons.map((l) => ({
      id: l.key,
      title: l.title,
      description: l.description,
    })),
    edges: doc.lessons.flatMap((n) =>
      n.requires.map((p) => ({ sourceId: p, targetId: n.key })),
    ),
  });
  if (live.document.lessons.length)
    await captureGraph(
      tx,
      tree.id,
      author,
      'before-design',
      tree.revision,
      true,
      tree.syllabus,
    );
  const positions = new Map(schedule.nodes.map((n) => [n.id, n.position]));
  const ids = new Map<string, string>();
  await tx.edge.deleteMany({ where: { treeId: tree.id } });
  const remaining = new Set(doc.lessons.map((l) => l.key));
  const retiring = live.document.lessons
    .filter((l) => !remaining.has(l.key))
    .map((l) => live.nodes.get(l.key)!.id);
  if (retiring.length)
    await tx.node.updateMany({
      where: { treeId: tree.id, id: { in: retiring } },
      data: { archivedAt: new Date() },
    });
  for (const [i, lesson] of doc.lessons.entries()) {
    const existing = live.nodes.get(lesson.key);
    const meta = asMetadata(existing?.metadata ?? null);
    const before = live.all.get(lesson.key);
    const changed = !before || newAssessment(before, lesson);
    const redisplay = !!before && !changed && !sameQuiz(before, lesson);
    const version = existing
      ? changed
        ? await nextVersion(tx, existing)
        : existing.quizVersion
      : 1;
    const data = {
      title: lesson.title,
      manualLocked: lesson.locked,
      quizVersion: version,
      ...(changed
        ? { quizPresentation: Prisma.DbNull }
        : redisplay
          ? { quizPresentation: presentationOf(lesson, version) }
          : {}),
      metadata: {
        ...meta,
        label: lesson.title,
        description: lesson.description,
        lessonOrder: i,
        lesson: materialOf(lesson),
        week: lesson.week,
        subtitle: lesson.week
          ? 'Week ' + lesson.week
          : meta.lesson
            ? ''
            : (meta.subtitle ?? ''),
        position: meta.position ?? positions.get(lesson.key)!,
      } as Prisma.InputJsonObject,
    };
    // Publishing an unrelated correction must not invalidate a student's
    // pending self-check on an unchanged lesson.
    const unchanged =
      existing &&
      !existing.archivedAt &&
      !changed &&
      !redisplay &&
      existing.title === data.title &&
      existing.manualLocked === data.manualLocked &&
      isDeepStrictEqual(meta, data.metadata);
    const node = unchanged
      ? existing
      : existing
        ? await tx.node.update({
            where: { id: existing.id },
            data: { ...data, editRevision: { increment: 1 }, archivedAt: null },
          })
        : await tx.node.create({ data: { ...data, treeId: tree.id } });
    ids.set(lesson.key, node.id);
    if (changed) {
      if (lesson.questions.length)
        await tx.assessmentQuestion.createMany({
          data: lesson.questions.map((q, batchIndex) => ({
            nodeId: node.id,
            itemKey: q.itemKey,
            version,
            batchIndex,
            createdBy: author,
            approvedBy: author,
            status: 'approved',
            generationMode: 'manual',
            prompt: q.prompt.trim(),
            learningTarget: q.target.trim() || null,
            options: q.options.map((o) => o.trim()),
            correctOptionIndex: q.correctOptionIndex,
            difficulty: q.difficulty,
            hint: q.hint || null,
            explanation: q.explanation || null,
            choiceFeedback: q.feedback,
          })),
        });
      if (existing && lesson.mastery === 'keep')
        await carryCompletions(tx, existing, version);
    }
  }
  if (schedule.edges.length)
    await tx.edge.createMany({
      data: schedule.edges.map((e) => ({
        treeId: tree.id,
        sourceNodeId: ids.get(e.sourceId)!,
        targetNodeId: ids.get(e.targetId)!,
      })),
    });
  await tx.tree.update({
    where: { id: tree.id },
    data: { isPublic: true, syllabus: doc.syllabus },
  });
  await tx.course.update({
    where: { id: courseId },
    data: { studio: true, status: 'published' },
  });
  const { revision } = await bumpGraph(tx, tree.id);
  const snapshot = await captureGraph(
    tx,
    tree.id,
    author,
    'Published · ' + new Date().toISOString().slice(0, 10),
    revision,
    false,
    doc.syllabus,
  );
  await tx.courseDesign.deleteMany({ where: { courseId } });
  return { snapshot, revision, courseId };
}
