import {useCallback, useEffect, useRef, useState} from "react";

export interface DraftEditor<T> {
  draft: T;
  dirty: boolean;
  setDraft: (next: T) => void;
  save: () => void;
  cancel: () => void;
}

export function useDraftEditor<T>(
  isEditing: boolean,
  initial: () => T,
  commit: (draft: T) => void,
  exitEdit: () => void
): DraftEditor<T> {
  const [draft, setDraftState] = useState<T>(initial);
  const [dirty, setDirty] = useState(false);
  const draftRef = useRef(draft);
  const dirtyRef = useRef(false);
  const cancelledRef = useRef(false);
  const wasEditingRef = useRef(isEditing);
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    const was = wasEditingRef.current;
    wasEditingRef.current = isEditing;
    if (isEditing && !was) {
      const seed = initialRef.current();
      draftRef.current = seed;
      dirtyRef.current = false;
      cancelledRef.current = false;
      setDraftState(seed);
      setDirty(false);
    }
    if (!isEditing && was) {
      if (!cancelledRef.current) commitRef.current(draftRef.current);
      cancelledRef.current = false;
      dirtyRef.current = false;
      setDirty(false);
    }
  }, [isEditing]);

  const setDraft = useCallback((next: T) => {
    draftRef.current = next;
    dirtyRef.current = true;
    setDraftState(next);
    setDirty(true);
  }, []);

  const save = useCallback(() => {
    cancelledRef.current = false;
    exitEdit();
  }, [exitEdit]);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    exitEdit();
  }, [exitEdit]);

  return {draft, dirty, setDraft, save, cancel};
}
