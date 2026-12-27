import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { CourseSummary } from '../../types/app';

import {
  saveDraft,
  readDraft,
  type Details as Values,
  type CourseDraft,
} from './courseDraft';
import { useUnsaved } from '../graph/changes';
type Props = {
  course?: CourseSummary;
  save: (data: Values) => void;
  busy: boolean;
  cancel?: () => void;
};
export default function CourseForm({ course, save, busy, cancel }: Props) {
  const t = useText();
  const original: CourseDraft = {
    title: course?.title ?? '',
    description: course?.description ?? '',
    audience: course?.audience ?? 'open',
    timeZone: course?.timeZone ?? 'Asia/Shanghai',
    base: course?.updatedAt,
  };
  const [values, setValues] = useState<CourseDraft>(() => ({
    ...original,
    ...(course && readDraft(course)),
  }));
  const [stored, setStored] = useState(true);
  const { title, description, audience, timeZone } = values;
  const dirty =
    title !== original.title ||
    description !== original.description ||
    audience !== original.audience ||
    timeZone !== original.timeZone;
  const conflict = dirty && values.base !== original.base;
  useUnsaved('settings', dirty && !stored);
  function change(patch: Partial<CourseDraft>) {
    const next = { ...values, ...patch };
    const clean =
      next.title === original.title &&
      next.description === original.description &&
      next.audience === original.audience &&
      next.timeZone === original.timeZone;
    setValues(clean ? original : next);
    if (course) setStored(saveDraft(course, clean ? undefined : next));
  }
  return (
    <form
      className="stack course-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim() && !busy && !conflict)
          save({
            title: title.trim(),
            description: description.trim(),
            audience,
            timeZone,
          });
      }}
    >
      {course && dirty && (
        <div className="stack compact">
          <small role="status">
            {stored
              ? t(
                  '未发布的设置已暂存在本标签页。',
                  'Unsaved settings kept in this tab.',
                )
              : t(
                  '浏览器存储不可用，请在刷新前保存。',
                  'Storage unavailable. Save before reloading.',
                )}
          </small>
          {conflict && (
            <div className="warning stack compact" role="alert">
              <strong>
                {t(
                  '另一窗口已更新课程，请对照后选择。',
                  'This course changed elsewhere. Compare the latest version.',
                )}
              </strong>
              <p>
                {original.title} ·{' '}
                {original.audience === 'enrolled'
                  ? t('仅名单', 'Enrolled only')
                  : t('开放', 'Open')}
              </p>
              <p>{original.description || t('简介为空', 'No description')}</p>
              <p>{original.timeZone}</p>
              <button
                type="button"
                onClick={() => change({ base: course.updatedAt })}
              >
                {t('保留我的草稿并重新核对', 'Keep my draft for review')}
              </button>
            </div>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => change(original)}
          >
            {t('放弃设置草稿', 'Discard settings draft')}
          </button>
        </div>
      )}
      <label>
        {t('课程名称', 'Course name')}
        <input
          autoFocus={!course}
          required
          maxLength={160}
          value={title}
          disabled={busy}
          onChange={(e) => change({ title: e.target.value })}
          placeholder={t('例如，数据结构与算法', 'e.g. Data structures')}
        />
      </label>
      <label>
        {t('课程简介', 'Description')}
        <textarea
          rows={3}
          maxLength={4000}
          value={description}
          disabled={busy}
          onChange={(e) => change({ description: e.target.value })}
        />
      </label>
      <label>
        {t('课程时区', 'Course time zone')}
        <input
          list="course-zones"
          required
          disabled={busy}
          value={timeZone ?? ''}
          maxLength={80}
          onChange={(e) => change({ timeZone: e.target.value })}
        />
        <datalist id="course-zones">
          {[
            'Asia/Shanghai',
            'Asia/Hong_Kong',
            'Asia/Tokyo',
            'Europe/London',
            'America/New_York',
            'America/Los_Angeles',
            'Australia/Sydney',
            'UTC',
          ].map((zone) => (
            <option key={zone} value={zone} />
          ))}
        </datalist>
        <small>
          {t(
            '按课程所在地划分学习日。可选列表中的时区或输入 IANA 名称。',
            'The course time zone defines the learning day. Choose a suggestion or enter an IANA name.',
          )}
        </small>
      </label>
      <label>
        {t('发布后可见范围', 'Who can access the published course')}
        <select
          value={audience}
          disabled={busy}
          onChange={(e) =>
            change({ audience: e.target.value as Values['audience'] })
          }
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
        <button
          disabled={busy || !title.trim() || conflict}
          className="primary"
        >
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
