import QuestionFields from './QuestionFields';
import { useUnsaved } from '../graph/changes';
import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { QuestionInput } from './types';
import { duplicateChoices } from './validation';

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
  draft,
  cancel,
}: {
  draft?: QuestionInput;
  cancel?: () => void;
  save: (items: QuestionInput[], replace: boolean) => void;
  busy: boolean;
  hasActive: boolean;
}) {
  const t = useText();
  const [forms, setForms] = useState<QuestionInput[]>([draft ?? blank()]);
  useUnsaved(
    'questions',
    draft
      ? forms[0] !== draft
      : forms.some(
          (q) =>
            !!(q.prompt || q.options.some(Boolean) || q.hint || q.explanation),
        ),
  );
  const [replace, setReplace] = useState(false);
  const duplicates = forms.map((q) => duplicateChoices(q.options));
  const invalid = duplicates.some((indices) => indices.length > 0);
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
        if (!invalid) save(forms, replace);
      }}
    >
      <h4>
        {draft
          ? t('修改草稿', 'Revise draft')
          : t('手动出题', 'Write questions')}
      </h4>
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
          <QuestionFields
            form={form}
            i={i}
            change={(values) => patch(i, values)}
          />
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
      {draft ? (
        <div className="actions">
          <button
            className="primary"
            disabled={busy || invalid || forms[0] === draft}
          >
            {t('保存草稿修改', 'Save draft changes')}
          </button>
          <button type="button" disabled={busy} onClick={cancel}>
            {t('取消', 'Cancel')}
          </button>
        </div>
      ) : (
        <>
          <div className="actions">
            <button
              type="button"
              disabled={busy || forms.length >= 40}
              onClick={() => setForms((list) => [...list, blank()])}
            >
              {t('再加一题', 'Add question')}
            </button>
            <button className="primary" disabled={busy || invalid}>
              {t('保存手动题目', 'Save questions')}
            </button>
          </div>
          <p className="muted">
            {t(
              '保存后立即发布，历史作答会保留。',
              'Saving publishes this batch. Previous attempts stay in history.',
            )}
          </p>
        </>
      )}
    </form>
  );
}
