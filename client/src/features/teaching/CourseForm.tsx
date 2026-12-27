import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { CourseSummary } from '../../types/app';

type Values = {
  title: string;
  description: string;
  audience: 'open' | 'enrolled';
};
type Props = {
  course?: CourseSummary;
  save: (data: Values) => void;
  busy: boolean;
  cancel?: () => void;
};
export default function CourseForm({ course, save, busy, cancel }: Props) {
  const t = useText();
  const [title, setTitle] = useState(course?.title ?? '');
  const [description, setDescription] = useState(course?.description ?? '');
  const [audience, setAudience] = useState<Values['audience']>(
    course?.audience ?? 'open',
  );
  return (
    <form
      className="stack course-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim() && !busy)
          save({
            title: title.trim(),
            description: description.trim(),
            audience,
          });
      }}
    >
      <label>
        {t('课程名称', 'Course name')}
        <input
          autoFocus={!course}
          required
          maxLength={160}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('例如，数据结构与算法', 'e.g. Data structures')}
        />
      </label>
      <label>
        {t('课程简介', 'Description')}
        <textarea
          rows={3}
          maxLength={4000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <label>
        {t('发布后可见范围', 'Who can access the published course')}
        <select
          value={audience}
          onChange={(e) => setAudience(e.target.value as Values['audience'])}
        >
          <option value="open">
            {t('所有已登录学生', 'All signed-in students')}
          </option>
          <option value="enrolled">
            {t('仅课程名单中的学生', 'Enrolled students only')}
          </option>
        </select>
      </label>
      <small>
        {course
          ? t(
              '调整可见范围不影响已保存的成绩。',
              'Changing access keeps the existing grade history.',
            )
          : t(
              '新课程首先保存为草稿。添加内容后再发布。',
              'New courses start as drafts. Publish after adding lessons.',
            )}
      </small>
      <div className="actions">
        <button disabled={busy || !title.trim()} className="primary">
          {course
            ? t('保存课程设置', 'Save settings')
            : t('创建并编辑', 'Create and edit')}
        </button>
        {cancel && (
          <button disabled={busy} type="button" onClick={cancel}>
            {t('取消', 'Cancel')}
          </button>
        )}
      </div>
    </form>
  );
}
