import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { FiChevronDown, FiFilter, FiUsers } from 'react-icons/fi';

// Anchored, workspace-grouped board picker used everywhere a "board is ..." filter
// appears (custom field board filter, "Board is" rule condition, ...) — matches the
// Board Minimap picker's design instead of a plain <select>, which doesn't scale once
// a workspace has more than a handful of boards.
function BoardFilterPicker({ workspaces, value, onChange, wrapClassName, triggerClassName, triggerIconSize, panelClassName, placeholder, ruleBoardIds }) {
  const [isOpen, setIsOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const triggerRef = useRef(null);
  const panelRef = useRef(null);

  const boards = workspaces.flatMap((w) => w.boards ?? []);
  const selectedBoard = boards.find((b) => String(b.board_id) === String(value));

  // Passing ruleBoardIds (even '') turns on the field-filter mode: '' = the rule's boards, 'all' = every board.
  const isFieldFilter = ruleBoardIds !== undefined;
  const isAll = isFieldFilter && (value === 'all' || (!value && !ruleBoardIds));
  const ruleIds = [...new Set(String(ruleBoardIds || '').split(',').filter(Boolean))];
  const ruleNames = ruleIds
    .map((id) => boards.find((b) => String(b.board_id) === id)?.board_name)
    .filter(Boolean);
  let emptyLabel = placeholder || 'All Boards';
  if (isAll) emptyLabel = 'All boards';
  else if (ruleBoardIds) {
    const names = ruleNames.join(', ');
    if (ruleIds.length > 1) emptyLabel = names ? `Rule boards (${names})` : 'Rule boards';
    else emptyLabel = names || 'Rule board';
  }

  const filterQuery = filterText.trim().toLowerCase();
  const filteredGroups = workspaces
    .map((w) => {
      const wsMatch = w.workspace_name.toLowerCase().includes(filterQuery);
      const groupBoards = wsMatch
        ? (w.boards ?? [])
        : (w.boards ?? []).filter((b) => b.board_name.toLowerCase().includes(filterQuery));
      return { workspace_id: w.workspace_id, workspace_name: w.workspace_name, boards: groupBoards };
    })
    .filter((g) => g.boards.length > 0);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onDocMouseDown = (event) => {
      const t = event.target;
      if (panelRef.current?.contains(t)) return;
      if (triggerRef.current?.contains(t)) return;
      setIsOpen(false);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [isOpen]);

  const handlePick = (boardId) => {
    onChange(boardId);
    setIsOpen(false);
    setFilterText('');
  };

  return (
    <div className={`board-minimap-picker-wrap ${wrapClassName || 'br-property-board-picker-wrap'}`}>
      <button
        type="button"
        ref={triggerRef}
        className={triggerClassName || 'board-minimap-board-trigger br-property-board-trigger'}
        onClick={() => setIsOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <span>{selectedBoard ? selectedBoard.board_name : emptyLabel}</span>
        <FiChevronDown size={triggerIconSize} aria-hidden />
      </button>

      {isOpen && (
        <div className={`board-minimap-picker-panel ${panelClassName || 'br-property-board-picker-panel'}`} ref={panelRef}>
          <div className="board-minimap-picker-search">
            <FiFilter size={20} className="board-minimap-picker-search-icon" aria-hidden />
            <input
              type="text"
              placeholder="Filter"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              autoFocus
            />
          </div>

          <div className="board-minimap-picker-scroll">
            {isFieldFilter && (
              <div className="board-minimap-picker-grid">
                <button
                  type="button"
                  className={`board-minimap-picker-tile${isAll ? ' board-minimap-picker-tile--selected' : ''}`}
                  onClick={() => handlePick('all')}
                >
                  All boards
                </button>
              </div>
            )}
            {filteredGroups.length === 0 ? (
              <div className="br-property-picker-empty">No matches</div>
            ) : (
              filteredGroups.map((ws) => (
                <div key={ws.workspace_id} className="board-minimap-picker-group">
                  <div className="board-minimap-picker-group-head">
                    <FiUsers size={20} aria-hidden />
                    <span>{ws.workspace_name}</span>
                  </div>
                  <div className="board-minimap-picker-grid">
                    {ws.boards.map((board) => (
                      <button
                        type="button"
                        key={`${ws.workspace_id}-${board.board_id}`}
                        className={`board-minimap-picker-tile${String(board.board_id) === String(value) ? ' board-minimap-picker-tile--selected' : ''}`}
                        onClick={() => handlePick(board.board_id)}
                      >
                        {board.board_name}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

BoardFilterPicker.propTypes = {
  workspaces: PropTypes.array.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onChange: PropTypes.func.isRequired,
  wrapClassName: PropTypes.string,
  triggerClassName: PropTypes.string,
  triggerIconSize: PropTypes.number,
  panelClassName: PropTypes.string,
  placeholder: PropTypes.string,
  ruleBoardIds: PropTypes.string,
};

export default BoardFilterPicker;
