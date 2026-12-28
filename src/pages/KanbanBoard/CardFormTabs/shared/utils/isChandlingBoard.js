import useKanbanManagementReducer from "@/store/KanbanManagementReducer";

// Chandling is told apart by its workspace name.
export const isChandlingBoard = async (boardId) => {
  const store = useKanbanManagementReducer;
  if (!store.getState().workspaceBoardOptions.length) await store.getState().fetchWorkspaceBoardPickerOptions();
  const workspace = store.getState().workspaceBoardOptions.find((w) =>
    w.boards.some((b) => String(b.board_id) === String(boardId))
  );
  return /chandl/i.test(workspace?.workspace_name ?? "");
};
