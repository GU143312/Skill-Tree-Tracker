import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { QuestionInput } from './types';

function blank(): QuestionInput {
  return {
    prompt: '',
    options: ['', '', '', ''],
    correctOptionIndex: 0,
    difficulty: 'medium',
  };
}

export default function ManualEditor({
  save,
  busy,
  hasActive,
}: {
  save: (items: QuestionInput[], replace: boolean) => void;
  busy: boolean;
  hasActive: boolean;
}) {
  const t = useText();
  const [forms, setForms] = useState<QuestionInput[]>([blank()]);
  const [replace, setReplace] = useState(false);
  function patch(index: number, values: Partial<QuestionInput>) {
    setForms((current) =>
      current.map((q, i) => (i === index ? { ...q, ...values } : q)),
    );
  }
  return (
    <form
      className="stack st-manual"
      onSubmit={(e) => {
        e.preventDefault();
        save(forms, replace);
      }}
    >
      <h4>{t('手动出题', 'Write questions')}</h4>
      {hasActive && (
        <label className="check">
          <input
            type="checkbox"
            checked={replace}
            onChange={(e) => setReplace(e.target.checked)}
          />
          {t('用本批替换当前题组', 'Replace the current questions')}
        </label>
      )}
      {forms.map((form, i) => (
        <fieldset key={i} disabled={busy}>
          <legend>
            {t('第', 'Question ')} {i + 1} {t('题', '')}
          </legend>
          <label>
            {t('题干', 'Prompt')}
            <textarea
              required
              aria-label={t('手动题目题干', 'Manual prompt')}
              value={form.prompt}
              onChange={(e) => patch(i, { prompt: e.target.value })}
            />
          </label>
          {form.options.map((option, j) => (
            <label key={j} className="option-input">
              <input
                type="radio"
                name={'key-' + i}
                aria-label={t('正确答案 ', 'Correct answer ') + 'ABCD'[j]}
                checked={form.correctOptionIndex === j}
                onChange={() => patch(i, { correctOptionIndex: j })}
              />
              <input
                required
                aria-label={t('选项 ', 'Option ') + 'ABCD'[j]}
                placeholder={'ABCD'[j]}
                value={option}
                onChange={(e) =>
                  patch(i, {
                    options: form.options.map((s, k) =>
                      j === k ? e.target.value : s,
                    ),
                  })
                }
              />
            </label>
          ))}
          <p className="muted">
            {t('选中正确选项', 'Select the correct option')}
          </p>
          <select
            aria-label={t('难度', 'Difficulty')}
            value={form.difficulty}
            onChange={(e) =>
              patch(i, {
                difficulty: e.target.value as QuestionInput['difficulty'],
              })
            }
          >
            <option value="easy">{t('基础', 'Easy')}</option>
            <option value="medium">{t('中等', 'Medium')}</option>
            <option value="hard">{t('较难', 'Hard')}</option>
          </select>
          {forms.length > 1 && (
            <button
              type="button"
              onClick={() => setForms((list) => list.filter((_, k) => k !== i))}
            >
              {t('移除此题', 'Remove')}
            </button>
          )}
        </fieldset>
      ))}
      <div className="actions">
        <button
          type="button"
          disabled={busy || forms.length >= 40}
          onClick={() => setForms((list) => [...list, blank()])}
        >
          {t('再加一题', 'Add question')}
        </button>
        <button className="primary" disabled={busy}>
          {t('保存手动题目', 'Save questions')}
        </button>
      </div>
      <p className="muted">
        {t(
          '保存后立即发布，历史作答会保留。',
          'Saving publishes this batch. Previous attempts stay in history.',
        )}
      </p>
    </form>
  );
}
