import { useText } from '../../lib/i18n';
import Icon from '../../components/Icon';

export function Search({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="search-field">
      <Icon name="search" size={17} />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function Pages({
  current,
  count,
  size,
  onChange,
}: {
  current: number;
  count: number;
  size: number;
  onChange: (page: number) => void;
}) {
  const t = useText();
  const total = Math.ceil(count / size);
  if (total < 2) return null;
  return (
    <div className="pages row">
      <button
        aria-label={t('上一页', 'Previous page')}
        disabled={current <= 0}
        onClick={() => onChange(current - 1)}
      >
        <Icon name="back" />
      </button>
      <span>
        {current + 1} / {total}
      </span>
      <button
        aria-label={t('下一页', 'Next page')}
        disabled={current + 1 >= total}
        onClick={() => onChange(current + 1)}
      >
        <Icon name="next" />
      </button>
    </div>
  );
}
export function Empty({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="empty-panel stack compact">
      <h3>{title}</h3>
      {description && <p className="muted">{description}</p>}
    </div>
  );
}
