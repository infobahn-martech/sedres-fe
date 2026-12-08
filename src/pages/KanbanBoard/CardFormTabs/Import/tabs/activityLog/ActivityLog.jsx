import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import {
  FiActivity,
  FiChevronLeft,
  FiChevronRight,
  FiEdit2,
  FiFlag,
  FiMessageSquare,
  FiPaperclip,
  FiPlus,
  FiRefreshCw,
  FiShuffle,
  FiTrash2,
  FiClock,
} from "react-icons/fi";
import "@/design/scss/activityLog.scss";
import activityLogService from "@/services/activityLogService";
import { notify } from "@/components/Toaster";

const PAGE_LIMIT = 20;

// Page numbers to show: first, last and the current ±1, with "…" for the gaps.
const getPageItems = (current, total) => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const items = [];
  sorted.forEach((page, i) => {
    if (i > 0 && page - sorted[i - 1] > 1) items.push(`gap-${page}`);
    items.push(page);
  });
  return items;
};

const getCardId = (card) => card?.id || card?.card_id || card?.call_id;

const AVATAR_COLORS = ["#00368C", "#0E7C7B", "#8552C6", "#C25E2E", "#2E7D32", "#B23B6B"];

const getAvatarColor = (name) => {
  const source = name || "?";
  let hash = 0;
  for (let i = 0; i < source.length; i += 1) {
    hash = source.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
};

const getInitials = (name) => {
  const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0].charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : "";
  return `${first}${last}`.toUpperCase();
};

// Backend sends "YYYY-MM-DD HH:mm:ss" — make it ISO-parsable.
const parseDate = (value) => {
  if (!value) return null;
  const date = new Date(String(value).replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? null : date;
};

// e.g. "08 Dec 2026"
const formatDate = (date) =>
  date ? date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";

const formatTime = (date) =>
  date ? date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false }) : "";

const formatFull = (date) =>
  date
    ? date.toLocaleString("en-GB", {
        month: "2-digit",
        day: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "";

const formatRelative = (date) => {
  if (!date) return "";
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return "";
};

const humanize = (value) =>
  String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

// Visual treatment per activity kind: icon, tone, type label and the event text.
const getActionMeta = (entry) => {
  const key = String(entry?.type || entry?.action || "").toLowerCase();
  if (key.includes("move")) return { Icon: FiShuffle, tone: "move", label: "Move", verb: "Moved this card" };
  if (key.includes("create") || key.includes("add"))
    return { Icon: FiPlus, tone: "create", label: "Create", verb: "Created this card" };
  if (key.includes("delete") || key.includes("remove"))
    return { Icon: FiTrash2, tone: "delete", label: "Delete", verb: "Removed an item" };
  if (key.includes("comment")) return { Icon: FiMessageSquare, tone: "info", label: "Comment", verb: "Commented" };
  if (key.includes("attach") || key.includes("upload") || key.includes("document"))
    return { Icon: FiPaperclip, tone: "info", label: "Attachment", verb: "Added an attachment" };
  if (key.includes("status") || key.includes("flag"))
    return { Icon: FiFlag, tone: "warn", label: "Status", verb: "Changed the status" };
  if (key.includes("update") || key.includes("edit"))
    return { Icon: FiEdit2, tone: "warn", label: "Update", verb: "Updated this card" };
  return { Icon: FiActivity, tone: "neutral", label: null, verb: null };
};

function ActivityLogSkeleton() {
  return (
    <div className="activity-log-skeleton" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="activity-log-skeleton-row">
          <span className="activity-log-skeleton-node" />
          <div className="activity-log-skeleton-card">
            <span className="activity-log-skeleton-line activity-log-skeleton-line--short" />
            <span className="activity-log-skeleton-line" />
          </div>
        </div>
      ))}
    </div>
  );
}

// sampleEntries: static rows for read-only previews (e.g. the Custom Template
// builder) — with no card id nothing is fetched, so these stay as shown.
function ActivityLog({ card, sampleEntries }) {
  const cardId = getCardId(card);
  const [entries, setEntries] = useState(() => sampleEntries ?? []);
  const [pagination, setPagination] = useState(() =>
    sampleEntries ? { page: 1, total_pages: 1, total: sampleEntries.length } : null
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isPaging, setIsPaging] = useState(false);
  const [error, setError] = useState(null);

  const fetchPage = useCallback(
    async (page) => {
      const { data } = await activityLogService.getCardActivity(cardId, { page, limit: PAGE_LIMIT });
      return {
        rows: Array.isArray(data?.data) ? data.data : [],
        pagination: data?.pagination ?? null,
      };
    },
    [cardId]
  );

  const loadFirstPage = useCallback(async () => {
    if (!cardId) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await fetchPage(1);
      setEntries(result.rows);
      setPagination(result.pagination);
    } catch {
      setEntries([]);
      setPagination(null);
      setError("Couldn't load activity log.");
    } finally {
      setIsLoading(false);
    }
  }, [cardId, fetchPage]);

  useEffect(() => {
    loadFirstPage();
  }, [loadFirstPage]);

  const currentPage = Number(pagination?.page) || 1;
  const totalPages = Number(pagination?.total_pages) || 1;
  const totalRows = Number(pagination?.total) || entries.length;

  // Page buttons: replaces the rows with that page; on failure the current page stays.
  const goToPage = async (page) => {
    if (!cardId || isPaging || isLoading || page < 1 || page > totalPages || page === currentPage) return;
    setIsPaging(true);
    try {
      const result = await fetchPage(page);
      setEntries(result.rows);
      setPagination(result.pagination);
    } catch {
      notify("Couldn't load that page of activity.", "error");
    } finally {
      setIsPaging(false);
    }
  };

  const firstRow = entries.length ? (currentPage - 1) * PAGE_LIMIT + 1 : 0;
  const lastRow = entries.length ? firstRow + entries.length - 1 : 0;

  const renderMove = (details) => (
    <p className="activity-log-move-text">
      Card moved from <span className="activity-log-move-stage">{details.from_column || "—"}</span> to{" "}
      <span className="activity-log-move-stage">{details.to_column || "—"}</span>
    </p>
  );

  const renderRow = (entry, index) => {
    const userName = entry?.user_name || "System";
    const details = entry?.details || {};
    const notes = details.notes;
    const date = parseDate(entry?.created_date);
    const { Icon, tone, label, verb } = getActionMeta(entry);
    const isMove = tone === "move" && (details.from_column || details.to_column);
    const relative = formatRelative(date);
    // For moves the stage chips already say "from → to", so skip the duplicated sentence.
    const showDescription = entry?.description && !isMove;
    const hasDetails = isMove || showDescription || notes;

    return (
      <tr
        key={`${entry?.created_date ?? ""}-${entry?.action ?? ""}-${index}`}
        className={`activity-log-row activity-log-row--${tone}`}
      >
        <td className="activity-log-cell activity-log-cell--type" data-label="Type">
          <span className="activity-log-type">
            <Icon aria-hidden="true" />
            {label || humanize(entry?.type || entry?.action) || "Activity"}
          </span>
        </td>
        <td className="activity-log-cell activity-log-cell--author" data-label="Author">
          <span className="activity-log-author">
            <span
              className="activity-log-avatar"
              style={{ backgroundColor: getAvatarColor(userName) }}
              aria-hidden="true"
            >
              {getInitials(userName)}
            </span>
            <span className="activity-log-user" title={userName}>
              {userName}
            </span>
          </span>
        </td>
        <td className="activity-log-cell activity-log-cell--event" data-label="Event">
          <span className="activity-log-event">{verb || humanize(entry?.action) || "Made a change"}</span>
        </td>
        <td className="activity-log-cell activity-log-cell--details" data-label="Details">
          <div className="activity-log-details">
            {isMove && renderMove(details)}
            {showDescription && <p className="activity-log-description">{entry.description}</p>}
            {notes && <blockquote className="activity-log-notes">{notes}</blockquote>}
            {!hasDetails && <span className="activity-log-empty-cell">—</span>}
          </div>
        </td>
        <td className="activity-log-cell activity-log-cell--time" data-label="Date & Time">
          {date ? (
            <time className="activity-log-time" dateTime={date.toISOString()} title={formatFull(date)}>
              <FiClock aria-hidden="true" />
              {formatDate(date)}, {formatTime(date)}
              {relative && <span className="activity-log-time-rel">· {relative}</span>}
            </time>
          ) : (
            <span className="activity-log-empty-cell">—</span>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="cardform-body cardform-body--feed-tab">
      <div className="activity-log-tab">
        <div className="activity-log-panel">
          <div className="activity-log-header">
            <div className="activity-log-heading">
              <span className="activity-log-heading-icon" aria-hidden="true">
                <FiActivity />
              </span>
              <div>
                <div className="activity-log-title">
                  Activity Log
                  {pagination?.total != null && (
                    <span className="activity-log-count">{pagination.total}</span>
                  )}
                </div>
                <p className="activity-log-subtitle">Every change made to this card, newest first</p>
              </div>
            </div>
            <button
              type="button"
              className="activity-log-refresh"
              onClick={loadFirstPage}
              disabled={isLoading}
              title="Refresh"
              aria-label="Refresh activity log"
            >
              <FiRefreshCw className={isLoading ? "is-spinning" : ""} />
              <span>Refresh</span>
            </button>
          </div>

          <div className="activity-log-body">
            <div className="activity-log-inner">
              {isLoading && entries.length === 0 ? (
                <ActivityLogSkeleton />
              ) : error && entries.length === 0 ? (
                <div className="activity-log-empty activity-log-empty--error">
                  <span className="activity-log-empty-icon" aria-hidden="true">
                    <FiActivity />
                  </span>
                  <p className="activity-log-empty-title">{error}</p>
                  <button type="button" className="activity-log-more-btn" onClick={loadFirstPage}>
                    Try again
                  </button>
                </div>
              ) : entries.length === 0 ? (
                <div className="activity-log-empty">
                  <span className="activity-log-empty-icon" aria-hidden="true">
                    <FiActivity />
                  </span>
                  <p className="activity-log-empty-title">No activity yet</p>
                  <p className="activity-log-empty-text">
                    Moves, edits and other changes to this card will show up here.
                  </p>
                </div>
              ) : (
                <div
                  className={`activity-log-table-wrap${isPaging ? " is-paging" : ""}`}
                  aria-busy={isPaging || undefined}
                >
                  <table className="activity-log-table">
                    <colgroup>
                      <col className="activity-log-col--type" />
                      <col className="activity-log-col--author" />
                      <col className="activity-log-col--event" />
                      <col />
                      <col className="activity-log-col--time" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">Type</th>
                        <th scope="col">Author</th>
                        <th scope="col">Event</th>
                        <th scope="col">Details</th>
                        <th scope="col" className="activity-log-th--time">
                          Date &amp; Time
                        </th>
                      </tr>
                    </thead>
                    <tbody>{entries.map(renderRow)}</tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {entries.length > 0 && (
            <nav className="activity-log-pagination" aria-label="Activity log pages">
              <span className="activity-log-pagination-info">
                Showing {firstRow}–{lastRow} of {totalRows}
              </span>
              <div className="activity-log-pagination-actions">
                <button
                  type="button"
                  className="activity-log-page-btn activity-log-page-btn--icon"
                  onClick={() => goToPage(currentPage - 1)}
                  disabled={currentPage <= 1 || isPaging}
                  aria-label="Previous page"
                  title="Previous page"
                >
                  <FiChevronLeft />
                </button>
                {getPageItems(currentPage, totalPages).map((item) =>
                  typeof item === "number" ? (
                    <button
                      key={item}
                      type="button"
                      className={`activity-log-page-btn${item === currentPage ? " active" : ""}`}
                      onClick={() => goToPage(item)}
                      disabled={isPaging}
                      aria-current={item === currentPage ? "page" : undefined}
                    >
                      {item}
                    </button>
                  ) : (
                    <span key={item} className="activity-log-page-gap" aria-hidden="true">
                      …
                    </span>
                  )
                )}
                <button
                  type="button"
                  className="activity-log-page-btn activity-log-page-btn--icon"
                  onClick={() => goToPage(currentPage + 1)}
                  disabled={currentPage >= totalPages || isPaging}
                  aria-label="Next page"
                  title="Next page"
                >
                  <FiChevronRight />
                </button>
              </div>
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}

ActivityLog.propTypes = {
  card: PropTypes.object,
  sampleEntries: PropTypes.arrayOf(PropTypes.object),
};

export default ActivityLog;
