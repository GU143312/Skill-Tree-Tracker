import { createContext, useContext, useEffect } from 'react';
import { useText } from '../../lib/i18n';

type Change =
  | 'lesson'
  | 'questions'
  | 'studyDraft'
  | 'project'
  | 'outline'
  | 'schedule'
  | 'settings'
  | 'design';
export type Changes = Set<Change>;
export const WorkspaceChanges = createContext<Changes | null>(null);

// A teacher can be editing lesson text and a quiz at the same time.
// Saving one form must not remove the other form's navigation warning.
export function useUnsaved(kind: Change, dirty: boolean) {
  const changes = useContext(WorkspaceChanges);
  useEffect(() => {
    if (!dirty) return;
    changes?.add(kind);
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => {
      changes?.delete(kind);
      window.removeEventListener('beforeunload', warn);
    };
  }, [changes, kind, dirty]);
}
export function useConfirmChanges() {
  const changes = useContext(WorkspaceChanges);
  const t = useText();
  return (kind?: Change) =>
    !(kind ? changes?.has(kind) : changes?.size) ||
    window.confirm(
      t('还有未保存的修改。要放弃这些修改吗？', 'Discard unsaved changes?'),
    );
}
