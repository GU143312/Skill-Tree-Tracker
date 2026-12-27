import { useText } from '../../lib/i18n';
import Icon from '../../components/Icon';
import type { Summary } from './types';
import BranchArt from '../dashboard/BranchArt';

type Props = {
  summary: Summary;
  onResume: () => void;
  pending: number;
  onReview: () => void;
};
export default function StudyBanner({
  summary: s,
  onResume,
  pending,
  onReview,
}: Props) {
  const t = useText();
  if (!s.next) return null;
  return (
    <section className="study-banner">
      <div className="stack">
        <div className="eyebrow">
          {s.lastAt
            ? t('继续学习', 'Continue learning')
            : t('推荐起点', 'Start here')}{' '}
          / {s.title}
        </div>
        <h2>{s.next.title}</h2>
        <p>
          {s.completed} / {s.total} {t('个知识点已掌握', 'lessons mastered')} ·{' '}
          {s.ready} {t('个节点可学', 'available')}
        </p>
        <div className="actions">
          <button onClick={onResume}>
            {s.lastAt
              ? t('继续学习', 'Continue')
              : t('开始学习', 'Start learning')}
            <Icon name="next" />
          </button>
          {pending > 0 && (
            <button className="review-now" onClick={onReview}>
              {t('本课待重练', 'Retry in this course')} · {pending}
            </button>
          )}
        </div>
      </div>
      <BranchArt />
    </section>
  );
}
