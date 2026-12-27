import { useState } from 'react';
import { useI18n } from '../../lib/i18n';
import PreviewBrief from '../projects/PreviewBrief';
import LessonMaterial from '../learning/LessonMaterial';
import { duplicateChoices } from '../assessment/validation';
import type { CourseDocument, Quiz, Unit } from './types';

function PreviewQuestion({
  question: q,
  i,
  mistake,
  t,
}: {
  question: Quiz;
  i: number;
  mistake: boolean;
  t: (zh: string, en: string) => string;
}) {
  const [choice, choose] = useState<number | undefined>(
    mistake ? (q.correctOptionIndex + 1) % 4 : undefined,
  );
  const [result, answer] = useState<boolean | undefined>(
    mistake ? false : undefined,
  );
  const valid =
    q.correctOptionIndex >= 0 &&
    q.options.every((o) => o.trim()) &&
    !duplicateChoices(q.options).length;
  return (
    <fieldset className="question stack compact">
      <legend>
        {i + 1}. {q.prompt || t('题干尚未填写', 'Missing prompt')}
      </legend>
      {q.target && (
        <small>
          {t('考查目标', 'Learning target')} · {q.target}
        </small>
      )}
      {q.options.map((option, j) => (
        <label key={j} className="row">
          <input
            type="radio"
            name={'trial-' + i}
            checked={choice === j}
            onChange={() => {
              choose(j);
              answer(undefined);
            }}
          />
          <span style={{ whiteSpace: 'pre-wrap' }}>
            {'ABCD'[j]} · {option || '—'}
          </span>
        </label>
      ))}
      <button
        className="primary"
        disabled={choice === undefined || !valid}
        onClick={() => answer(choice === q.correctOptionIndex)}
      >
        {t('模拟作答', 'Try answer')}
      </button>
      {!valid && (
        <small>
          {t('请先补全题目。', 'Complete this question in the editor.')}
        </small>
      )}
      {result === true && (
        <div role="status" className="ok">
          <b>{t('正确', 'Correct')}</b> · {q.explanation}
          {q.feedback.map(
            (v, j) =>
              v && (
                <p key={j}>
                  {'ABCD'[j]} · {v}
                </p>
              ),
          )}
        </div>
      )}
      {result === false && (
        <div role="status" className="warning">
          {t('再试一次', 'Try again')} ·{' '}
          {q.hint || t('暂无提示', 'No hint yet')}
        </div>
      )}
    </fieldset>
  );
}

// Deliberately no HTTP client, course identifiers, visits or grade callbacks.
export default function Preview({
  doc,
  unit: u,
  close,
}: {
  doc: CourseDocument;
  unit: Unit;
  close: () => void;
}) {
  const { language } = useI18n();
  const [en, english] = useState(language === 'en' || language === 'ja');
  const t = (zh: string, enText: string) => (en ? enText : zh);
  const [mode, setMode] = useState<'zero' | 'ready' | 'wrong'>('zero');
  const [mobile, phone] = useState(false);
  const [passed, check] = useState<string[]>([]);
  const missing = u.requires.filter(
    (k) => mode === 'zero' || (mode === 'ready' && !passed.includes(k)),
  );
  const locked = u.locked || missing.length > 0;
  return (
    <section className="trial stack">
      <div className="panel stack compact">
        <div className="actions spread">
          <h2>{t('学生预览', 'Student preview')}</h2>
          <button onClick={close}>{t('退出预览', 'Exit preview')}</button>
        </div>
        <small>
          {t(
            '模拟状态只在当前页面生效。预览不会产生访问、作答、掌握记录或名单。',
            'This simulation creates no visits, attempts, completions or enrolments. The material stays in its original language.',
          )}
        </small>
        <div className="actions">
          <button
            aria-pressed={mode === 'zero'}
            onClick={() => setMode('zero')}
          >
            {t('零进度', 'New learner')}
          </button>
          <button
            aria-pressed={mode === 'ready'}
            onClick={() => {
              check(u.requires);
              setMode('ready');
            }}
          >
            {t('已学完前置', 'Prerequisites met')}
          </button>
          <button
            aria-pressed={mode === 'wrong'}
            disabled={!u.questions.length || u.locked}
            onClick={() => setMode('wrong')}
          >
            {t('模拟一次错误', 'Simulate a mistake')}
          </button>
          <button aria-pressed={mobile} onClick={() => phone(!mobile)}>
            {t('手机宽度', 'Phone width')}
          </button>
          <button onClick={() => english(!en)}>
            {en ? '中文界面' : 'English UI'}
          </button>
        </div>
        {mode === 'ready' && !!u.requires.length && (
          <div className="actions">
            {u.requires.map((k) => (
              <label key={k} className="row">
                <input
                  type="checkbox"
                  checked={passed.includes(k)}
                  onChange={(e) =>
                    check(
                      e.target.checked
                        ? [...passed, k]
                        : passed.filter((v) => v !== k),
                    )
                  }
                />
                {doc.lessons.find((l) => l.key === k)?.title ?? k}
              </label>
            ))}
          </div>
        )}
      </div>
      <div
        className={'trial-sheet panel stack' + (mobile ? ' phone' : '')}
        key={mode}
        lang={en ? 'en' : 'zh-CN'}
      >
        <div className="actions spread">
          <h2>{u.title || t('未命名课节', 'Untitled lesson')}</h2>
          <span className="badge">
            {locked ? t('已锁定', 'Locked') : t('可学习', 'Available')}
          </span>
        </div>
        <p>{u.description}</p>
        {locked && (
          <div className="warning">
            {u.locked
              ? t('教师已暂停本节。', 'Paused by instructor.')
              : t('还需完成', 'Complete first') +
                ' · ' +
                missing
                  .map((k) => doc.lessons.find((l) => l.key === k)?.title ?? k)
                  .join(' / ')}
          </div>
        )}
        <LessonMaterial material={u} translate={t} />
        {u.project && <PreviewBrief key={u.key} t={t} />}
        {!locked &&
          u.questions.map((q, i) => (
            <PreviewQuestion
              key={i}
              question={q}
              i={i}
              mistake={i === 0 && mode === 'wrong'}
              t={t}
            />
          ))}
        {!locked && u.type === 'self' && (
          <small>
            {t(
              '自主完成 · 预览不写入进度',
              'Self-study · preview does not record progress',
            )}
          </small>
        )}
      </div>
    </section>
  );
}
