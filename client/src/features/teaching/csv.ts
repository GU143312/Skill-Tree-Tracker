import type { Report } from './types';
import { accuracy, percent } from './types';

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
      v.lastAt ?? '',
    ]),
  ];
}
export function downloadGrades(report: Report, t: T, courseId: string) {
  const csv = csvText(gradeRows(report, t));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
  );
  link.download =
    [
      'grades',
      courseId,
      report.groupId ?? 'all',
      report.snapshotId ?? 'current',
    ].join('-') + '.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}
