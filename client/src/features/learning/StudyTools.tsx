import { useEffect, useState } from 'react';
import { failure, type Http } from '../../lib/http';
import { useText } from '../../lib/i18n';
import Icon from '../../components/Icon';
import { usePrivateDrafts } from './draftContext';
import type { Note } from './types';

type Props = {
  title: string;
  http: Http;
  nodeId: string;
  treeId: string;
  isGoal: boolean;
  onChange: () => Promise<void>;
};

export default function StudyTools({
  title,
  http,
  nodeId,
  treeId,
  isGoal,
  onChange,
}: Props) {
  const t = useText();
  const path = '/learning/nodes/' + nodeId;
  const [saved, setSaved] = useState<Note>();
  const drafts = usePrivateDrafts();
  const entry = drafts?.items.find(
    (d) => d.nodeId === nodeId && d.kind === 'note',
  );
  const local = entry?.kind === 'note' ? entry : undefined;
  const draft = local?.value ?? null;
  function setDraft(value: string | null) {
    if (value === null || value === saved?.note) {
      if (local) drafts?.drop(local);
      return;
    }
    if (saved)
      drafts?.put({
        kind: 'note',
        title,
        nodeId,
        value,
        revision: local?.revision ?? saved.revision,
      });
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const dirty = draft !== null && draft !== saved?.note;
  useEffect(() => {
    const controller = new AbortController();
    http<Note>(path + '/visit', 'POST', {}, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setSaved(result);
          setError('');
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(failure(e));
      });
    return () => controller.abort();
  }, [http, path, reload]);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  function save(bookmarked: boolean) {
    if (!saved) return;
    void run(async () => {
      const note = await http<Note>(path, 'PATCH', {
        note: draft ?? saved.note,
        bookmarked,
        revision: local?.revision ?? saved.revision,
      });
      setSaved(note);
      setDraft(null);
      setMessage(t('个人记录已保存。', 'Personal changes saved.'));
    });
  }
  return (
    <div className="study-tools stack compact">
      <div className="actions">
        <button
          disabled={busy}
          aria-pressed={isGoal}
          onClick={() =>
            void run(async () => {
              await http('/learning/trees/' + treeId + '/goal', 'PATCH', {
                nodeId: isGoal ? null : nodeId,
              });
              await onChange();
            })
          }
        >
          <Icon name="goal" size={15} />
          {isGoal ? t('取消目标', 'Clear goal') : t('设为目标', 'Set goal')}
        </button>
        <button
          disabled={!saved || busy}
          aria-pressed={!!saved?.bookmarked}
          onClick={() => save(!saved?.bookmarked)}
        >
          <Icon name="note" size={15} />
          {saved?.bookmarked ? t('已收藏', 'Saved') : t('收藏', 'Save')}
        </button>
        <button
          disabled={!saved}
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded
            ? t('收起笔记', 'Hide note')
            : dirty
              ? t('继续笔记', 'Resume note')
              : saved?.note
                ? t('查看笔记', 'View note')
                : t('写笔记', 'Add note')}
          {dirty ? ' *' : ''}
        </button>
      </div>
      {expanded && saved && (
        <form
          className="stack compact"
          onSubmit={(e) => {
            e.preventDefault();
            save(saved.bookmarked);
          }}
        >
          <label>
            {t('私人笔记', 'Private note')}
            <textarea
              rows={4}
              maxLength={8000}
              disabled={busy}
              value={draft ?? saved.note}
              onChange={(e) => {
                setDraft(e.target.value);
                setMessage('');
              }}
            />
          </label>
          <button disabled={!dirty || busy} className="primary">
            {t('保存笔记', 'Save note')}
          </button>
        </form>
      )}
      {message && <small role="status">{message}</small>}
      {error && (
        <div className="alert" role="alert">
          {error}{' '}
          <button
            onClick={() => {
              if (
                dirty &&
                !window.confirm(
                  t(
                    '重新载入会放弃未保存的修改。继续吗？',
                    'Discard the unsaved note and reload?',
                  ),
                )
              )
                return;
              setDraft(null);
              setReload((v) => v + 1);
            }}
          >
            {t('重新载入', 'Reload')}
          </button>
        </div>
      )}
    </div>
  );
}
