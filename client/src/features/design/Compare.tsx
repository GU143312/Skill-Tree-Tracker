import { useText } from '../../lib/i18n';
import { differences } from './plan';
import type { CourseDocument } from './types';
const names: Record<string, string> = {
  weeks: '总周数',
  weeklyMinutes: '每周预算',
  requiredTopics: '必讲主题',
  memo: '教师备忘',
  lesson: '课节',
  order: '顺序',
  title: '标题',
  description: '简介',
  week: '教学周',
  minutes: '分钟',
  locked: '暂停',
  requires: '先修',
  mastery: '掌握策略',
  type: '类型',
  objective: '目标',
  task: '任务',
  project: '作品提交',
  input: '示例输入',
  example: '示例',
  output: '输出',
  misconception: '常见误区',
  checks: '检查点',
  assets: '素材',
  rubric: '量表',
  prompt: '题干',
  difficulty: '难度',
  hint: '提示',
  explanation: '解析',
  options: '选项',
  feedback: '选项反馈',
  correctOptionIndex: '正确选项',
  target: '考查目标',
  reviewed: '已审核',
};
export default function Compare({
  base,
  local,
  from,
  to,
}: {
  base: CourseDocument;
  local: CourseDocument;
  from: string;
  to: string;
}) {
  const t = useText();
  const changes = differences(base, local);
  function display(field: string, v: string) {
    if (field === 'project')
      return v === 'sales-brief'
        ? t('开启简报提交', 'Brief submissions enabled')
        : t('关闭', 'Paused');
    if (field === 'correctOptionIndex') return 'ABCD'[Number(v)] ?? '—';
    if (
      (field === 'locked' || field === 'reviewed') &&
      (v === 'true' || v === 'false')
    )
      return v === 'true' ? t('是', 'Yes') : t('否', 'No');
    if (field === 'requires')
      return v
        .split(' / ')
        .map(
          (key) =>
            [...local.lessons, ...base.lessons].find((l) => l.key === key)
              ?.title ?? key,
        )
        .join(' / ');
    return v;
  }
  return (
    <section className="stack compact change-list">
      {!changes.length ? (
        <p>{t('内容相同', 'No content changes')}</p>
      ) : (
        <>
          <b>
            {t('字段差异', 'Field differences')} · {changes.length}
          </b>
          {changes.map(({ label, field, old, next }, i) => (
            <div key={i} className="field-diff">
              <h4>
                {label || t('课程', 'Course')} ·{' '}
                {t(names[field] ?? field, field.replace(/([A-Z])/g, ' $1'))}
              </h4>
              <p>
                <small>{from}</small>
                {display(field, old)}
              </p>
              <p>
                <small>{to}</small>
                {display(field, next)}
              </p>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
