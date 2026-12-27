import type { Report } from './types';
import { accuracy, percent } from './types';
import { cells } from './matrixCells';

type Cell = string | number;
export function csvText(rows: Cell[][]) {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((cell) => {
            let raw = String(cell);
            // Excel can evaluate a quoted cell as a formula. Neutralize data fields,
            // including whitespace and control-character prefixes, before quoting.
            if (
              typeof cell === 'string' &&
              (raw.charCodeAt(0) < 32 || /^[=+@-]/.test(raw.trimStart()))
            )
              raw = "'" + raw;
            return '"' + raw.replaceAll('"', '""') + '"';
          })
          .join(','),
      )
      .join('\r\n') +
    '\r\n'
  );
}
type T = (zh: string, en: string) => string;
export function gradeRows(report: Report, t: T): Cell[][] {
  const names = new Map(report.groups.map((g) => [g.id, g.name]));
  const { summary: s } = report;
  return [
    [
      t('学生', 'Student'),
      t('班级', 'Class'),
      t('已掌握', 'Mastered'),
      t('节点总计', 'Lessons'),
      t('完成率', 'Completion'),
      t('答对题数', 'Questions passed'),
      t('题目总计', 'Questions'),
      t('首次答对', 'Correct first tries'),
      t('首次作答', 'First tries'),
      t('首次答对率', 'First-try accuracy'),
      t('作答次数', 'Attempts'),
      t('待重练', 'Unresolved'),
      t('最近作答或完成（UTC）', 'Last activity (UTC)'),
      t('继承掌握', 'Carried'),
      t('自主完成', 'Self-study'),
      t('课程内学生代号', 'Learner code'),
      ...scopeHead(t),
    ],
    ...report.students.map((v) => [
      v.displayName,
      names.get(v.groupId ?? '') ?? t('未分班', 'Ungrouped'),
      v.completedIds.length,
      s.lessonCount,
      percent(v.completedIds.length, s.lessonCount),
      v.passed,
      s.questionCount,
      v.firstCorrect,
      v.firstTotal,
      accuracy(v),
      v.attempts,
      v.unresolvedIds.length,
      v.lastAt ?? (v.completedIds.length ? t('时间未知', 'Time unknown') : ''),
      v.carriedIds?.length ?? 0,
      v.selfIds?.length ?? 0,
      v.code,
      ...scope(report),
    ]),
  ];
}
function scopeHead(t: T) {
  return [
    t('名单口径（当前名单）', 'Roster basis (current roster)'),
    t('筛选班级', 'Class filter'),
    t('课程修订', 'Course revision'),
    t('课程版本', 'Version'),
    t('周次筛选', 'Week filter'),
    t('时区', 'Time zone'),
    t('数据时间（UTC）', 'Generated (UTC)'),
  ];
}
function scope(r: Report) {
  return [
    r.rosterBasis,
    r.groupId ?? 'all',
    r.courseRevision ?? '',
    r.snapshotId ?? 'current',
    r.week || 'all',
    r.timeZone ?? '',
    r.generatedAt ?? '',
  ];
}
export function matrixRows(report: Report, t: T): Cell[][] {
  return [
    [
      t('班级', 'Class'),
      t('课节', 'Lesson'),
      t('题组版本', 'Quiz version'),
      t('教学周', 'Week'),
      t('已掌握', 'Mastered'),
      t('全班人数', 'Denominator'),
      t('尝试中', 'In progress'),
      t('未尝试', 'Unattempted'),
      t('继承', 'Carried'),
      t('自学', 'Self-study'),
      t('掌握率', 'Rate'),
      t('课节标识', 'Lesson key'),
      ...scopeHead(t),
    ],
    ...cells(report, t).flatMap((r) =>
      r.items.map((c) => [
        r.group.name,
        c.unit.title,
        c.unit.quizVersion,
        c.unit.week ?? '',
        c.done.length,
        c.total,
        c.tried.length,
        c.idle.length,
        c.carried.length,
        c.self.length,
        c.rate == null ? '—' : percent(c.done.length, c.total),
        c.unit.key,
        ...scope(report),
      ]),
    ),
  ];
}
export function choiceRows(report: Report, t: T): Cell[][] {
  const names = new Map(report.nodes.map((n) => [n.id, n.title]));
  const group = report.groupId
    ? (report.groups.find((g) => g.id === report.groupId)?.name ??
      t('未分班', 'Ungrouped'))
    : t('全部班级', 'All classes');
  return [
    [
      t('班级', 'Class'),
      t('课节', 'Lesson'),
      t('题组版本', 'Quiz version'),
      t('题干', 'Prompt'),
      t('首答人数', 'First tries'),
      t('首次答错', 'First incorrect'),
      t('待订正', 'Unresolved'),
      'A',
      'B',
      'C',
      'D',
      t('正确选项', 'Correct'),
      t('并列高频错项', 'Top distractors'),
      t('课节标识', 'Lesson key'),
      t('题目标识', 'Question key'),
      t('已订正人数', 'Corrected'),
      t('仍待订正人数', 'Awaiting correction'),
      t('订正率', 'Correction rate'),
      ...scopeHead(t),
    ],
    ...report.questions.map((q) => [
      group,
      names.get(q.nodeId) ?? '',
      q.version,
      q.prompt,
      q.firstTotal,
      q.incorrect,
      q.unresolved,
      ...q.firstChoices,
      'ABCD'[q.correctOptionIndex] ?? '',
      q.commonMistakes.map((m) => 'ABCD'[m.index]).join(' / '),
      report.nodes.find((n) => n.id === q.nodeId)?.key ?? '',
      q.itemKey,
      q.correctedIds.length,
      q.awaitingIds.length,
      percent(q.correctedIds.length, q.incorrect),
      ...scope(report),
    ]),
  ];
}
export function downloadGrades(report: Report, t: T, courseId: string) {
  downloadTable(gradeRows(report, t), report, courseId, 'grades');
}
export function downloadTable(
  rows: Cell[][],
  report: Report,
  courseId: string,
  name: string,
) {
  const csv = csvText(rows);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
  );
  link.download =
    [
      name,
      courseId,
      report.groupId ?? 'all',
      report.snapshotId ?? 'current',
      report.week || 'all-weeks',
    ]
      .join('-')
      .replace(/[^a-zA-Z0-9_-]/g, '_') + '.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}
