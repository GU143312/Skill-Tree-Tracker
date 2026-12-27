import { useUnsaved } from './changes';
import { useState } from 'react';
import type { Lesson } from '../../lib/treeApi';
import { useText } from '../../lib/i18n';

type Values = {
  title: string;
  metadata: { subtitle: string; description: string };
  manualLocked?: boolean;
  expectedEditRevision?: number;
};
type Props = {
  lesson?: Lesson;
  teacher: boolean;
  busy: boolean;
  save: (values: Values) => Promise<void>;
  remove?: () => void;
};

function initial(lesson: Props['lesson']) {
  return {
    title: lesson?.title ?? '',
    subtitle: lesson?.metadata.subtitle ?? '',
    description: lesson?.metadata.description ?? '',
    manualLocked: lesson?.manualLocked ?? false,
    revision: lesson?.editRevision,
  };
}

export default function LessonEditor({
  lesson,
  teacher,
  busy,
  save,
  remove,
}: Props) {
  const t = useText();
  const [draft, setDraft] = useState<ReturnType<typeof initial> | null>(null);
  const values = draft ?? initial(lesson);
  const original = initial(lesson);
  useUnsaved(
    'lesson',
    !!draft &&
      (values.title !== original.title ||
        values.subtitle !== original.subtitle ||
        values.description !== original.description ||
        values.manualLocked !== original.manualLocked),
  );
  const conflict = !!draft && lesson?.editRevision !== draft.revision;
  const patch = (change: Partial<typeof values>) =>
    setDraft({ ...values, ...change });
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (conflict || busy || !values.title.trim()) return;
        void save({
          title: values.title.trim(),
          metadata: {
            subtitle: values.subtitle.trim(),
            description: values.description.trim(),
          },
          ...(teacher ? { manualLocked: values.manualLocked } : {}),
          expectedEditRevision: values.revision,
        })
          .then(() => setDraft(null))
          .catch(() => {
            /* parent reports the error, retain draft */
          });
      }}
    >
      <fieldset disabled={busy} className="stack plain">
        <label>
          {t('节点标题', 'Title')}
          <input
            required
            maxLength={200}
            placeholder={t('请输入节点标题', 'Lesson title')}
            value={values.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        <label>
          {t('副标题', 'Subtitle')}
          <input
            maxLength={250}
            placeholder={t('请输入副标题', 'Optional subtitle')}
            value={values.subtitle}
            onChange={(e) => patch({ subtitle: e.target.value })}
          />
        </label>
        <label>
          {t('知识点说明', 'Lesson content')}
          <textarea
            maxLength={5000}
            rows={4}
            placeholder={t('请输入节点描述', 'Lesson description')}
            value={values.description}
            onChange={(e) => patch({ description: e.target.value })}
          />
        </label>
        {teacher && (
          <label className="check">
            <input
              type="checkbox"
              checked={values.manualLocked}
              onChange={(e) => patch({ manualLocked: e.target.checked })}
            />
            {t('暂停开放此节点', 'Pause this lesson')}
          </label>
        )}
        {conflict && (
          <div className="alert" role="alert">
            {t(
              '内容已被其他人修改。请先复制需要保留的文字，再载入新版本。',
              'Another editor changed the content. Copy text you want to keep before reloading.',
            )}{' '}
            <button type="button" onClick={() => setDraft(null)}>
              {t('载入新版本', 'Reload')}
            </button>
          </div>
        )}
        <div className="actions">
          <button
            className="primary"
            disabled={!values.title.trim() || conflict}
          >
            {lesson
              ? t('保存节点信息', 'Save changes')
              : t('创建节点', 'Create node')}
          </button>
          {remove && (
            <button type="button" className="danger" onClick={remove}>
              {t('删除节点', 'Remove node')}
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );
}
