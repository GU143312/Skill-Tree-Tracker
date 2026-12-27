import { useState, type ReactNode } from 'react';
import {
  Context,
  usePrivateDrafts,
  taskIdentity,
  matches,
  type StudyBuffer,
  type Entry,
} from './draftContext';
import { useText } from '../../lib/i18n';
import { useUnsaved } from '../graph/changes';
import type { Lesson } from '../../lib/treeApi';

export function PrivateDrafts({ children }: { children: ReactNode }) {
  const [items, set] = useState<Entry[]>([]);
  useUnsaved('studyDraft', items.length > 0);
  const buffer: StudyBuffer = {
    items,
    put: (entry) =>
      set((prev) => [...prev.filter((other) => !matches(other, entry)), entry]),
    // A delayed save must not clear a newer local edit.
    drop: (entry) => set((prev) => prev.filter((other) => other !== entry)),
    clear: () => set([]),
  };
  return <Context.Provider value={buffer}>{children}</Context.Provider>;
}

export function DraftRecovery({ lesson }: { lesson?: Lesson }) {
  const t = useText();
  const drafts = usePrivateDrafts();
  const [copied, setCopied] = useState<Entry>();
  const [failed, setFailed] = useState(false);
  const m = lesson?.metadata.lesson;
  const previous = drafts?.items.filter(
    (d) =>
      d.nodeId !== lesson?.id ||
      (d.kind === 'check' &&
        (!m || d.taskKey !== taskIdentity(m) || lesson.status === 'locked')),
  );
  if (!previous?.length) return null;
  return (
    <section
      className="stack compact draft-recovery"
      aria-label={t('未保存的内容', 'Unsaved work')}
    >
      <strong>
        {t(
          '课节已变化，原稿还在本页',
          'The lesson changed. Your draft is still here.',
        )}
      </strong>
      <small>
        {t(
          '仅本次打开期间保留。可复制原稿，或在恢复原任务后继续。',
          'Kept in this workspace only. Copy your draft or resume when the original task returns.',
        )}
      </small>
      {previous.map((entry, i) => {
        const text =
          entry.kind === 'note'
            ? entry.value
            : [
                entry.task,
                ...entry.checks.map(
                  (line, n) => (entry.checked[n] ? '☑ ' : '☐ ') + line,
                ),
                ...entry.rubric.map(
                  (row, n) =>
                    row.label + ' · ' + entry.scores[n] + ' / ' + row.points,
                ),
              ].join('\n');
        return (
          <details key={i} open>
            <summary>
              {entry.title} ·{' '}
              {entry.kind === 'note'
                ? t('私人笔记', 'Private note')
                : t('作品自检', 'Self-check')}
            </summary>
            <textarea
              readOnly
              value={text}
              rows={4}
              aria-label={t('原稿', 'Original draft')}
              onFocus={(e) => e.target.select()}
            />
            {m &&
              entry.kind === 'check' &&
              entry.nodeId === lesson?.id &&
              entry.taskKey !== taskIdentity(m) && (
                <details>
                  <summary>
                    {t('对照新任务与检查项', 'Compare with the new task')}
                  </summary>
                  <p>{m.task}</p>
                  <ul>
                    {m.checks.map((c, n) => (
                      <li key={n}>{c}</li>
                    ))}
                    {m.rubric.map((c, n) => (
                      <li key={n}>
                        {c.label} · {c.points}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            <div className="actions">
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(text);
                    setCopied(entry);
                    setFailed(false);
                  } catch {
                    setFailed(true);
                  }
                }}
              >
                {copied === entry
                  ? t('已复制', 'Copied')
                  : t('复制原稿', 'Copy draft')}
              </button>
              <button
                className="danger"
                onClick={() => {
                  if (
                    window.confirm(
                      t(
                        '永久放弃这份未保存的原稿？',
                        'Discard this unsaved draft?',
                      ),
                    )
                  )
                    drafts?.drop(entry);
                }}
              >
                {t('放弃原稿', 'Discard draft')}
              </button>
            </div>
            {failed && (
              <small role="status">
                {t(
                  '请在上方文本框中手动复制。',
                  'Select and copy the text above.',
                )}
              </small>
            )}
          </details>
        );
      })}
    </section>
  );
}
