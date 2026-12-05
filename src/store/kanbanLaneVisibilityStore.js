import { useCallback, useMemo } from 'react';
import { create } from 'zustand';
import useAuthReducer from './AuthReducer';
import { getItem, setItem, removeItem } from '../shared/helpers/localStorage';

/**
 * Presentation-only preference: which client (swimlane) rows are hidden on the matrix board.
 * There is no backend board-preference API, so it lives in localStorage, scoped to the current
 * user, board and workflow. Hiding a row never touches its cards.
 */

const EMPTY_IDS = [];

const storageKey = (userId, boardId, workflowId) =>
  `sedres:kanban:hiddenLanes:${userId ?? 'anon'}:${boardId ?? 'default'}:${workflowId}`;

const readStored = (key) => {
  try {
    const parsed = JSON.parse(getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : EMPTY_IDS;
  } catch {
    return EMPTY_IDS;
  }
};

const useKanbanLaneVisibilityStore = create((set) => ({
  /** { [storageKey]: laneId[] } — only keys changed in this session; the rest are read from storage. */
  hiddenByKey: {},

  setHidden: (key, laneIds) => {
    set((state) => ({ hiddenByKey: { ...state.hiddenByKey, [key]: laneIds } }));
    try {
      if (laneIds.length) setItem(key, JSON.stringify(laneIds));
      else removeItem(key);
    } catch {
      /* storage unavailable (private mode / quota) — keep the in-memory value */
    }
  },
}));

/**
 * Hidden lane ids of one workflow, shared by the Manage Clients menu and the board.
 * @returns {{ hiddenLaneIds: string[], setHiddenLaneIds: (ids: string[]) => void }}
 */
export function useHiddenLaneIds(boardId, workflowId) {
  const userId = useAuthReducer((state) => state.authData?.userid) ?? getItem('userid');
  const key = storageKey(userId, boardId, workflowId);
  const sessionValue = useKanbanLaneVisibilityStore((state) => state.hiddenByKey[key]);
  const storedValue = useMemo(() => readStored(key), [key]);
  const setHidden = useKanbanLaneVisibilityStore((state) => state.setHidden);

  const setHiddenLaneIds = useCallback((ids) => setHidden(key, ids.map(String)), [key, setHidden]);

  return { hiddenLaneIds: sessionValue ?? storedValue, setHiddenLaneIds };
}

export default useKanbanLaneVisibilityStore;
