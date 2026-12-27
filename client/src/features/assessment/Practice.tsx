import { useEffect, useRef, useState } from 'react';
import { failure, type Http } from '../../lib/http';
import { useText } from '../../lib/i18n';
import type { Answer, Question } from './types';
type Props = { http: Http; path: string; items: Question[]; initial?: string };
export default function Practice({ http, path, items, initial }: Props) {
  const t = useText();
  const [open, setOpen] = useState(!!initial);
  const [id, setId] = useState(initial);
  const [index, setIndex] = useState<number>();
  const [result, setResult] = useState<Answer>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const q = items.find((q) => q.id === id) ?? items[0];
  useEffect(() => {
    if (open) panel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);
  if (!q) return null;
  async function answer() {
    if (index === undefined || busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await http<Answer>(path + '/practice', 'POST', {
        questionId: q.id,
        selectedOptionIndex: index,
      });
      setResult(response);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div ref={panel} className="stack compact">
      <button aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open
          ? t('收起练习', 'Close practice')
          : t('再练一次（不计分）', 'Practise again (ungraded)')}
      </button>
      {open && (
        <>
          <small>
            {t(
              '自由练习，不影响正式成绩。',
              'Practice does not affect grades.',
            )}
          </small>
          {items.length > 1 && (
            <select
              disabled={busy}
              value={q.id}
              aria-label={t('练习题目', 'Practice question')}
              onChange={(e) => {
                setId(e.target.value);
                setIndex(undefined);
                setResult(undefined);
                setError('');
              }}
            >
              {items.map((row, i) => (
                <option key={row.id} value={row.id}>
                  {i + 1}. {row.prompt}
                </option>
              ))}
            </select>
          )}
          <b>{q.prompt}</b>
          {q.options.map((option, i) => (
            <label
              className={'choice' + (index === i ? ' selected' : '')}
              key={i}
            >
              <input
                type="radio"
                name="practice"
                disabled={busy}
                checked={index === i}
                onChange={() => {
                  setIndex(i);
                  setResult(undefined);
                }}
              />
              <span style={{ whiteSpace: 'pre-wrap' }}>{option}</span>
            </label>
          ))}
          <button
            className="primary"
            disabled={index === undefined || busy}
            onClick={() => void answer()}
          >
            {t('检查练习答案', 'Check practice answer')}
          </button>
          {error && (
            <div className="alert" role="alert">
              {error}
            </div>
          )}
          {result && (
            <p className={result.isCorrect ? 'ok' : 'warning'} role="status">
              {result.isCorrect
                ? t('练习正确。', 'Correct. ') + (result.explanation ?? '')
                : t('再试一次。', 'Try again. ') + (result.hint ?? '')}
            </p>
          )}
        </>
      )}
    </div>
  );
}
