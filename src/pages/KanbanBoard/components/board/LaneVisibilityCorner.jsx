import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiChevronDown, FiEye, FiEyeOff, FiRotateCcw } from "react-icons/fi";
import "@/design/scss/pages/kanban-board/laneVisibilityCorner.scss";

const POPOVER_WIDTH = 240;
const VIEWPORT_MARGIN = 8;

/**
 * Matrix board corner cell (above the client column): visible client count and, while any client
 * row is hidden, a "N hidden" control listing those clients to restore one by one or all at once.
 * Presentation only — hidden rows keep their cards untouched.
 *
 * @param {{ visibleCount: number, totalCount: number, hiddenLanes: { id: string, title: string }[],
 *           onShowLane: (laneId: string) => void, onShowAll: () => void }} props
 */
export default function LaneVisibilityCorner({ visibleCount, totalCount, hiddenLanes, onShowLane, onShowAll }) {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const hiddenCount = hiddenLanes.length;

  /* Nothing left to restore (last one shown, or reset elsewhere): close the list. */
  useEffect(() => {
    if (hiddenCount === 0) setIsOpen(false);
  }, [hiddenCount]);

  useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const left = Math.min(
      Math.max(VIEWPORT_MARGIN, rect.left),
      window.innerWidth - POPOVER_WIDTH - VIEWPORT_MARGIN
    );
    setPosition({ top: rect.bottom + 6, left });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const close = () => setIsOpen(false);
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

  return (
    <div className={`lane-corner ${hiddenCount > 0 ? "lane-corner--has-hidden" : ""}`}>
      <div className="lane-corner__heading">
        <span className="lane-corner__title">Clients</span>
        <span
          className="lane-corner__count"
          title={hiddenCount > 0 ? `${visibleCount} of ${totalCount} clients visible` : `${totalCount} clients`}
        >
          {hiddenCount > 0 ? (
            <>
              <strong>{visibleCount}</strong>
              <span className="lane-corner__count-total">/{totalCount}</span>
            </>
          ) : (
            <strong>{totalCount}</strong>
          )}
        </span>
      </div>

      {hiddenCount > 0 && (
        /* Split control: open the hidden-client list | show everything. */
        <div className="lane-corner__split">
          <button
            ref={triggerRef}
            type="button"
            className={`lane-corner__hidden ${isOpen ? "lane-corner__hidden--open" : ""}`}
            onClick={() => setIsOpen((open) => !open)}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            title="Show hidden clients"
          >
            <FiEyeOff size={12} aria-hidden />
            <span className="lane-corner__hidden-text">{hiddenCount} hidden</span>
            <FiChevronDown size={12} className="lane-corner__hidden-caret" aria-hidden />
          </button>
          <button
            type="button"
            className="lane-corner__reset"
            onClick={onShowAll}
            aria-label="Show all clients"
            title="Show all clients"
          >
            <FiRotateCcw size={12} aria-hidden />
          </button>
        </div>
      )}

      {isOpen &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            className="lane-corner__popover"
            role="dialog"
            aria-label="Hidden clients"
            style={{ top: position.top, left: position.left, width: POPOVER_WIDTH }}
          >
            <div className="lane-corner__popover-header">
              <span>Hidden clients</span>
              <span className="lane-corner__popover-count">{hiddenCount}</span>
            </div>
            <div className="lane-corner__list">
              {hiddenLanes.map((lane) => (
                <div key={lane.id} className="lane-corner__item">
                  <span className="lane-corner__item-title" title={lane.title}>
                    {lane.title}
                  </span>
                  <button
                    type="button"
                    className="lane-corner__show"
                    onClick={() => onShowLane(lane.id)}
                    aria-label={`Show ${lane.title}`}
                    title={`Show ${lane.title}`}
                  >
                    <FiEye size={13} aria-hidden />
                    <span>Show</span>
                  </button>
                </div>
              ))}
            </div>
            <button type="button" className="lane-corner__show-all" onClick={onShowAll}>
              <FiRotateCcw size={12} aria-hidden />
              Show all clients
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
