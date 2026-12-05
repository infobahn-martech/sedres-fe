import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiEye, FiEyeOff, FiSearch } from "react-icons/fi";
import { useHiddenLaneIds } from "@/store/kanbanLaneVisibilityStore";
import "@/design/scss/pages/kanban-board/laneVisibilityMenu.scss";

const POPOVER_WIDTH = 260;
const VIEWPORT_MARGIN = 8;

/**
 * "Manage Clients" control for a matrix workflow header: hide / unhide client (swimlane) rows.
 * Presentation only — rows are hidden on this user's board, cards are never touched.
 * Clicks don't bubble (the header toggles its accordion), including from the portalled popover.
 */
export default function LaneVisibilityMenu({ boardId, workflow }) {
  const { hiddenLaneIds, setHiddenLaneIds } = useHiddenLaneIds(boardId, workflow.id);
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [position, setPosition] = useState(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const selectAllRef = useRef(null);

  const lanes = useMemo(
    () =>
      (workflow.swimlaneOrder ?? [])
        .map((laneId) => workflow.swimlanes?.[laneId])
        .filter(Boolean)
        .map((lane) => ({ id: String(lane.id), title: lane.title })),
    [workflow.swimlaneOrder, workflow.swimlanes]
  );

  /* Stored ids of lanes that no longer exist are ignored. */
  const hiddenSet = useMemo(() => {
    const laneIds = new Set(lanes.map((lane) => lane.id));
    return new Set(hiddenLaneIds.filter((id) => laneIds.has(id)));
  }, [hiddenLaneIds, lanes]);
  const hiddenCount = hiddenSet.size;
  const allVisible = hiddenCount === 0;

  const filteredLanes = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? lanes.filter((lane) => lane.title.toLowerCase().includes(query)) : lanes;
  }, [lanes, search]);

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = hiddenCount > 0 && hiddenCount < lanes.length;
    }
  }, [hiddenCount, lanes.length, isOpen]);

  const close = () => {
    setIsOpen(false);
    setSearch("");
  };

  useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const left = Math.min(
      Math.max(VIEWPORT_MARGIN, rect.right - POPOVER_WIDTH),
      window.innerWidth - POPOVER_WIDTH - VIEWPORT_MARGIN
    );
    setPosition({ top: rect.bottom + 6, left });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const isInside = (target) =>
      popoverRef.current?.contains(target) || triggerRef.current?.contains(target);
    const onPointerDown = (event) => {
      if (!isInside(event.target)) close();
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") close();
    };
    const onScroll = (event) => {
      if (!popoverRef.current?.contains(event.target)) close();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [isOpen]);

  /* Hidden ids are kept in the board's lane order. */
  const applyHidden = (nextHiddenSet) =>
    setHiddenLaneIds(lanes.filter((lane) => nextHiddenSet.has(lane.id)).map((lane) => lane.id));

  const toggleLane = (laneId) => {
    const next = new Set(hiddenSet);
    if (next.has(laneId)) next.delete(laneId);
    else next.add(laneId);
    applyHidden(next);
  };

  const toggleAll = () => applyHidden(allVisible ? new Set(lanes.map((lane) => lane.id)) : new Set());

  const label = hiddenCount > 0 ? `Manage clients (${hiddenCount} hidden)` : "Manage clients";

  return (
    <div className="lane-visibility" onClick={(event) => event.stopPropagation()}>
      <button
        ref={triggerRef}
        type="button"
        className={`lane-visibility__trigger ${hiddenCount > 0 ? "lane-visibility__trigger--active" : ""}`}
        onClick={() => (isOpen ? close() : setIsOpen(true))}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={label}
        title={label}
      >
        {hiddenCount > 0 ? <FiEyeOff size={15} aria-hidden /> : <FiEye size={15} aria-hidden />}
        {hiddenCount > 0 && <span className="lane-visibility__badge">{hiddenCount}</span>}
      </button>

      {isOpen &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            className="lane-visibility__popover"
            role="dialog"
            aria-label="Manage clients"
            style={{ top: position.top, left: position.left, width: POPOVER_WIDTH }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="lane-visibility__header">
              <span className="lane-visibility__title">Manage Clients</span>
              <span className="lane-visibility__hidden-count">{hiddenCount} hidden</span>
            </div>

            <label className="lane-visibility__search">
              <FiSearch size={13} aria-hidden />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search clients"
                aria-label="Search clients"
                autoFocus
              />
            </label>

            <label className="lane-visibility__option lane-visibility__option--all" title="Show or hide every client">
              <input ref={selectAllRef} type="checkbox" checked={allVisible} onChange={toggleAll} />
              <span>Show All Clients</span>
            </label>

            <div className="lane-visibility__list">
              {filteredLanes.length === 0 ? (
                <div className="lane-visibility__empty">No clients found</div>
              ) : (
                filteredLanes.map((lane) => {
                  const isVisible = !hiddenSet.has(lane.id);
                  return (
                    <label
                      key={lane.id}
                      className="lane-visibility__option"
                      title={isVisible ? `Hide ${lane.title}` : `Show ${lane.title}`}
                    >
                      <input type="checkbox" checked={isVisible} onChange={() => toggleLane(lane.id)} />
                      <span className="lane-visibility__option-text">{lane.title}</span>
                    </label>
                  );
                })
              )}
            </div>

            <div className="lane-visibility__footer">
              <button
                type="button"
                className="lane-visibility__reset"
                onClick={() => setHiddenLaneIds([])}
                disabled={hiddenCount === 0}
                title="Show every client again"
              >
                Reset Visibility
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
