import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useText } from '../../lib/i18n';
import { useUnsaved } from '../graph/changes';
import './projects.css';

export default function ProjectDialog({
  title,
  dirty,
  busy,
  close,
  children,
  view,
}: {
  title: string;
  dirty: boolean;
  busy: boolean;
  close: () => void;
  children: ReactNode;
  view: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const t = useText(),
    id = useId();
  useUnsaved('project', dirty || busy);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    const el = body.current!;
    el.scrollTop = 0;
    el.focus({ preventScroll: true });
  }, [view]);
  function leave() {
    if (
      !busy &&
      (!dirty ||
        window.confirm(
          t('放弃这次尚未保存的输入？', 'Discard these unsaved changes?'),
        ))
    )
      close();
  }
  return (
    <dialog
      className="project-dialog"
      ref={dialog}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        leave();
      }}
    >
      <header className="actions spread">
        <h2 id={id}>{title}</h2>
        <button disabled={busy} onClick={leave}>
          {t('关闭', 'Close')}
        </button>
      </header>
      <div tabIndex={-1} ref={body} className="project-body" aria-busy={busy}>
        <div className="stack">{children}</div>
      </div>
    </dialog>
  );
}
