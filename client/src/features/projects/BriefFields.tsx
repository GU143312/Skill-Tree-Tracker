import { money, totalCents } from './brief';
import type { Brief, T } from './types';
import './projects.css';

type Props = {
  t: T;
  value: Brief;
  onChange?: (b: Brief) => void;
  disabled?: boolean;
};
export default function BriefFields({
  t,
  value: b,
  onChange,
  disabled,
}: Props) {
  const patch = (next: Partial<Brief>) => onChange?.({ ...b, ...next });
  function field(
    key: 'basis' | 'explanation' | 'conclusion',
    title: string,
    placeholder: string,
  ) {
    return (
      <label>
        {title}
        <textarea
          rows={3}
          maxLength={1600}
          value={b[key]}
          placeholder={placeholder}
          onChange={(e) => patch({ [key]: e.target.value })}
        />
      </label>
    );
  }
  function edit(index: number, values: Partial<Brief['regions'][number]>) {
    patch({
      regions: b.regions.map((r, i) => (i === index ? { ...r, ...values } : r)),
    });
  }
  return (
    <fieldset className="stack brief-fields" disabled={disabled || !onChange}>
      {field(
        'basis',
        t('统计口径', 'Analysis scope'),
        t(
          '使用了哪些记录？如何去重？',
          'Which records did you include? How did you deduplicate?',
        ),
      )}
      <label>
        {t('有效行数', 'Valid rows')}
        <input
          inputMode="numeric"
          maxLength={10}
          value={b.validRows}
          onChange={(e) => patch({ validRows: e.target.value })}
        />
      </label>
      <fieldset className="brief-numbers stack compact">
        <legend>{t('地区合计（元）', 'Regional totals (CNY)')}</legend>
        {b.regions.map((item, i) => (
          <div className="brief-region" key={i}>
            <input
              aria-label={t('地区 ' + (i + 1), 'Region ' + (i + 1))}
              maxLength={50}
              value={item.name}
              onChange={(e) => edit(i, { name: e.target.value })}
            />
            <input
              aria-label={t('金额 ' + (i + 1), 'Amount ' + (i + 1))}
              placeholder="0.00"
              inputMode="decimal"
              maxLength={14}
              value={item.amount}
              onChange={(e) => edit(i, { amount: e.target.value })}
            />
            <button
              type="button"
              disabled={b.regions.length === 1}
              aria-label={t('移除地区 ', 'Remove region ') + (i + 1)}
              onClick={() =>
                patch({ regions: b.regions.filter((_, j) => j !== i) })
              }
            >
              ×
            </button>
          </div>
        ))}
        <div className="actions spread">
          <button
            type="button"
            disabled={b.regions.length >= 12}
            onClick={() =>
              patch({ regions: [...b.regions, { name: '', amount: '' }] })
            }
          >
            ＋ {t('添加地区', 'Add region')}
          </button>
          <strong className="brief-total" aria-live="polite">
            {t('合计', 'Total')} {money(totalCents(b))}
          </strong>
        </div>
      </fieldset>
      {field(
        'explanation',
        t('异常处理', 'Exception handling'),
        t(
          '说明空值、冲突或金额差异如何处理。',
          'Explain missing values, conflicts or differences.',
        ),
      )}
      {field(
        'conclusion',
        t('结论与局限', 'Conclusion and limits'),
        t(
          '写下一个有数据支持的结论及它的局限。',
          'Give one finding, supporting numbers and its limits.',
        ),
      )}
    </fieldset>
  );
}
