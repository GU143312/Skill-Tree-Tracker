import { useText } from '../../lib/i18n';
import type { QuestionInput } from './types';
import { duplicateChoices } from './validation';

type Props = {
  form: QuestionInput;
  i: number;
  change: (values: Partial<QuestionInput>) => void;
  feedback?: string[];
  explain?: (feedback: string[]) => void;
};
export default function QuestionFields({
  form,
  i,
  change,
  feedback,
  explain,
}: Props) {
  const t = useText(),
    duplicates = duplicateChoices(form.options);
  return (
    <>
      {' '}
      <label>
        {t('题干', 'Prompt')}
        <textarea
          required
          maxLength={5000}
          aria-label={t('手动题目题干', 'Manual prompt')}
          value={form.prompt}
          onChange={(e) => change({ prompt: e.target.value })}
        />
      </label>
      {form.options.map((option, j) => (
        <div key={j} className="choice-fields">
          <div className="option-input">
            <input
              type="radio"
              name={'key-' + i}
              aria-label={t('正确答案 ', 'Correct answer ') + 'ABCD'[j]}
              checked={form.correctOptionIndex === j}
              onChange={() => change({ correctOptionIndex: j })}
            />
            <input
              required
              aria-label={t('选项 ', 'Option ') + 'ABCD'[j]}
              maxLength={3000}
              aria-invalid={duplicates.includes(j)}
              placeholder={'ABCD'[j]}
              value={option}
              onChange={(e) =>
                change({
                  options: form.options.map((s, k) =>
                    j === k ? e.target.value : s,
                  ),
                })
              }
            />
          </div>
          {feedback && explain && (
            <label>
              <small>
                {'ABCD'[j]} · {t('选项反馈', 'Choice feedback')}
              </small>
              <input
                aria-label={t('选项反馈 ', 'Feedback ') + 'ABCD'[j]}
                maxLength={1000}
                value={feedback[j]}
                onChange={(e) =>
                  explain(
                    feedback.map((v, k) => (j === k ? e.target.value : v)),
                  )
                }
              />
            </label>
          )}
        </div>
      ))}
      {duplicates.length > 0 && (
        <small role="alert" className="warning">
          {t('重复选项', 'Duplicate choices')} ·{' '}
          {duplicates.map((j) => 'ABCD'[j]).join(', ')}
        </small>
      )}
      <p className="muted">{t('选中正确选项', 'Select the correct option')}</p>
      <select
        aria-label={t('难度', 'Difficulty')}
        value={form.difficulty}
        onChange={(e) =>
          change({
            difficulty: e.target.value as QuestionInput['difficulty'],
          })
        }
      >
        <option value="easy">{t('基础', 'Easy')}</option>
        <option value="medium">{t('中等', 'Medium')}</option>
        <option value="hard">{t('较难', 'Hard')}</option>
      </select>
      <label>
        {t('答错提示（选填）', 'Hint after a mistake (optional)')}
        <input
          maxLength={1000}
          value={form.hint ?? ''}
          onChange={(e) => change({ hint: e.target.value })}
        />
      </label>
      <label>
        {t('答对解析（选填）', 'Explanation after passing (optional)')}
        <textarea
          maxLength={3000}
          value={form.explanation ?? ''}
          onChange={(e) => change({ explanation: e.target.value })}
        />
      </label>
    </>
  );
}
