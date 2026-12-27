import type { Report, Person } from './types';
import { percent } from './types';
import { cells } from './matrixCells';

type T = (zh: string, en: string) => string;
type Cell = string | number;
function escape(value: Cell) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
function table(id: string, title: string, head: string[], rows: Cell[][]) {
  return `<section id="${id}"><h2>${escape(title)}</h2><div class="scroll" tabindex="0"><table>
  <thead><tr>${head.map((h) => `<th scope="col">${escape(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((r) => `<tr>${r.map((v, i) => (i ? `<td>${escape(v)}</td>` : `<th scope="row">${escape(v)}</th>`)).join('')}</tr>`).join('')}</tbody></table></div></section>`;
}

// An explicit, static projection of the displayed scope. Never serialize the
// response object: it also contains enrollment emails and unfiltered classes.
export function archiveHtml(r: Report, t: T) {
  const groupTitle = t('班级', 'Class');
  const aliases = new Map(r.students.map((s) => [s.id, s.code]));
  const labels = new Map(r.groups.map((g) => [g.id, g.name]));
  const lessons = new Map(r.nodes.map((l) => [l.id, l]));
  const classes = cells(r, t);
  const selected = r.groupId
    ? (labels.get(r.groupId) ?? t('未分班', 'Ungrouped'))
    : t('全部班级', 'All classes');
  const edition =
    r.versions.find((v) => v.id === r.snapshotId)?.name ??
    r.standalone?.find((v) => v.id === r.snapshotId)?.title ??
    r.snapshotId ??
    t('当前版本', 'Current edition');
  const taken =
    t('报告生成时间', 'Generated') + ' · ' + r.generatedAt + ' · ' + r.timeZone;
  const scope = [
    selected,
    edition,
    r.snapshotId,
    r.courseRevision == null ? '' : 'r' + r.courseRevision,
    !r.week
      ? t('全部周次', 'All weeks')
      : r.week === 'unscheduled'
        ? t('未排周', 'Unscheduled')
        : t('第 ' + r.week + ' 周', 'Week ' + r.week),
  ]
    .filter(Boolean)
    .join(' · ');
  const total = (
    people: Person[],
    key: 'attempts' | 'firstCorrect' | 'firstTotal',
  ) => people.reduce((sum, p) => sum + p[key], 0);
  const codes = (ids: string[]) =>
    ids
      .map((id) => aliases.get(id))
      .filter(Boolean)
      .sort()
      .join(' · ') || '—';
  const head = t('结课留档', 'Course report');
  const s = r.summary;
  const overall = [
    [t('学生', 'Learners'), s.learners],
    [t('已完成', 'Completed'), s.completed],
    [t('正式作答', 'Graded attempts'), s.attempts],
    [t('首答正确', 'First correct'), s.firstCorrect + ' / ' + s.firstTotal],
    [t('待重练', 'Unresolved'), s.unresolved],
  ] as const;
  const detail = [
    table(
      'groups',
      t('分班统计', 'Class totals'),
      [
        groupTitle,
        t('人数', 'Learners'),
        t('正式作答', 'Attempts'),
        t('首答正确', 'Correct first tries'),
        t('首答总数', 'First tries'),
      ],
      classes.map(({ group }) => {
        const people = r.students.filter(
          (p) => (p.groupId ?? 'ungrouped') === group.id,
        );
        return [
          group.name,
          people.length,
          total(people, 'attempts'),
          total(people, 'firstCorrect'),
          total(people, 'firstTotal'),
        ];
      }),
    ),
    table(
      'cohort',
      t('名单与成绩', 'Roster and results'),
      [
        t('课程内学生代号', 'Learner code'),
        groupTitle,
        t('在册', 'Enrolled'),
        t('掌握课节', 'Mastery'),
        t('继承', 'Carried'),
        t('正式作答', 'Attempts'),
        t('首答正确', 'First correct'),
        t('待重练', 'Unresolved'),
      ],
      r.students.map((p) => [
        p.code,
        labels.get(p.groupId ?? '') ?? t('未分班', 'Ungrouped'),
        p.enrolled ? t('是', 'Yes') : t('否', 'No'),
        p.completedIds.length + ' / ' + s.lessonCount,
        p.carriedIds.length,
        p.attempts,
        p.firstCorrect + ' / ' + p.firstTotal,
        p.unresolvedIds.length,
      ]),
    ),
    table(
      'lessons',
      t('按课节与班级', 'Lessons by class'),
      [
        groupTitle,
        t('课节', 'Lesson'),
        t('课节标识', 'Lesson key'),
        t('题组', 'Quiz'),
        t('已掌握', 'Mastered'),
        t('分母', 'Denominator'),
        t('尝试中', 'In progress'),
        t('继承', 'Carried'),
      ],
      classes.flatMap((c) =>
        c.items.map((i) => [
          c.group.name,
          i.unit.title,
          i.unit.key,
          i.unit.quizVersion,
          i.done.length,
          i.total,
          i.tried.length,
          i.carried.length,
        ]),
      ),
    ),
    table(
      'questions',
      t('首答与正式订正', 'First tries and corrections'),
      [
        t('题干', 'Prompt'),
        t('课节标识', 'Lesson key'),
        t('题目标识', 'Question key'),
        t('题组', 'Quiz'),
        t('首答', 'First tries'),
        'A / B / C / D',
        t('首次答错', 'First misses'),
        t('已订正', 'Corrected'),
        t('仍待订正', 'Awaiting'),
        t('订正率', 'Rate'),
        t('已订正代号', 'Corrected codes'),
        t('待订正代号', 'Awaiting codes'),
      ],
      r.questions.map((q) => [
        q.prompt,
        lessons.get(q.nodeId)?.key ?? '',
        q.itemKey,
        q.version,
        q.firstTotal,
        q.firstChoices.join(' / '),
        q.incorrect,
        q.correctedIds.length,
        q.awaitingIds.length,
        percent(q.correctedIds.length, q.incorrect),
        codes(q.correctedIds),
        codes(q.awaitingIds),
      ]),
    ),
  ];
  return `<!doctype html><html lang="${t('zh-CN', 'en')}"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(r.courseTitle)} · ${head}</title>
    <style>
    body{max-width:78rem;margin:2rem auto;padding:0 4vw;font:15px/1.6 system-ui,sans-serif;color:#203834;background:#fff;overflow-wrap:anywhere}
    header{border-top:5px solid #1e6959}h1{line-height:1.2;margin:12px 0}h2{font-size:1.15rem;margin:2rem 0 .5rem}
    small{color:#495e54}dl{display:flex;flex-wrap:wrap;gap:16px;padding:1rem;background:#eef6ee;border-radius:12px}
    dl div{min-width:95px;flex:1}dd{font-size:1.35rem;font-weight:700;margin:0}
    .scroll{overflow:auto}table{width:100%;border-collapse:collapse;font-size:.9rem}td,th{text-align:left;min-width:5ch;vertical-align:top;padding:.55rem;border-bottom:1px solid #cad8cd}
    th{background:#f4f7f3}th[scope=row]{min-width:12ch}#questions td{min-width:8ch}#questions th:first-child{min-width:20ch}
    tr{break-inside:avoid}@media print{@page{size:landscape}body{margin:0;padding:0}.scroll{overflow:visible}table{font-size:8pt}td,th{padding:.25rem}h2{break-after:avoid}}
    </style></head><body><header><p>Skill Tree Tracker · ${head}</p><h1>${escape(r.courseTitle)}</h1>
    <p>${escape(scope)}</p><small>${escape(taken)}</small></header>
    <dl>${overall.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <p>${t('按报告生成时的当前名单与筛选范围定稿。调班或新增作答不会改写此文件。未分班可含曾参与的非在册学生。', 'Frozen with the roster and filters at report time. Later transfers or attempts do not update this file. Ungrouped may include former learners.')}</p>
    <small>${t('同一评分版只统计正式首答和后续答对。继承掌握与自由练习不算订正。请妥善保管成绩和代号。', 'Only graded first tries and later passes in the same quiz edition count. Practice and carried mastery are excluded from corrections. Keep results and codes private.')}</small>
    ${detail.join('')}</body></html>`;
}
export function downloadArchive(report: Report, t: T, courseId: string) {
  const file = new Blob([archiveHtml(report, t)], {
    type: 'text/html;charset=utf-8',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download =
    'course-report-' +
    courseId.replace(/[^a-zA-Z0-9_-]/g, '_') +
    '-' +
    report.generatedAt.replace(/[:.]/g, '-') +
    '.html';
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
