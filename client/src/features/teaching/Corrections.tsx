import { useState } from 'react';
import { useText } from '../../lib/i18n';
import { percent, type QuestionRow, type Report } from './types';

type List = 'all' | 'corrected' | 'awaiting';
export default function Corrections({
  question: q,
  report,
}: {
  question: QuestionRow;
  report: Report;
}) {
  const t = useText();
  const [mode, setMode] = useState<List>('awaiting');
  const corrected = new Set(q.correctedIds),
    awaiting = new Set(q.awaitingIds);
  const groups = new Map(report.groups.map((g) => [g.id, g.name]));
  const shown = report.students.filter(
    (p) =>
      (mode !== 'corrected' && awaiting.has(p.id)) ||
      (mode !== 'awaiting' && corrected.has(p.id)),
  );
  const counts = [
    ['all', t('首次答错', 'First misses'), q.incorrect],
    ['corrected', t('已订正', 'Corrected'), corrected.size],
    ['awaiting', t('仍待订正', 'Awaiting correction'), awaiting.size],
  ] as const;
  return (
    <section
      className="correction-block stack compact"
      aria-label={t('正式订正', 'Graded corrections')}
    >
      <div className="actions spread">
        <h4>
          {t('订正进度', 'Corrections')} ·{' '}
          {percent(corrected.size, q.incorrect)}
        </h4>
        <small>
          {t('评分版本', 'Quiz edition')} v{q.version}
        </small>
      </div>
      <div className="correction-track" aria-hidden="true">
        <span style={{ flex: corrected.size }} />
        <span style={{ flex: awaiting.size }} />
      </div>
      <div className="correction-stats">
        {counts.map(([id, label, n]) => (
          <button
            key={id}
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
          >
            <strong>{n}</strong>
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="correction-list" aria-live="polite" tabIndex={0}>
        {shown.length ? (
          <ul>
            {shown.map((p) => (
              <li key={p.id}>
                <span>
                  <b>{p.displayName}</b> ·{' '}
                  {groups.get(p.groupId ?? '') ?? t('未分班', 'Ungrouped')}{' '}
                  <small>{p.code}</small>
                </span>
                <span>
                  {corrected.has(p.id)
                    ? t('已订正', 'Corrected')
                    : t('仍待订正', 'Awaiting correction')}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <small>
            {t('此分组暂无学生。', 'No learners in this category.')}
          </small>
        )}
      </div>
      <small>
        {t(
          '以首次答错的人数为分母，只计算本评分版后来正式答对的学生。继承掌握和自由练习不计入，修改讲解不会重算，也无法单独解释成绩变化。',
          'Of learners who first missed this item, only later graded passes in this quiz edition count. Practice and carried mastery are excluded. Editing feedback does not reset results or establish cause.',
        )}
      </small>
    </section>
  );
}
