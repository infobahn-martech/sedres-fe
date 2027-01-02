import { useEffect, useState, useMemo } from "react";
import { Draggable } from "@hello-pangea/dnd";
import { KANBAN_DND_DISABLED } from "@/shared/constants/kanbanConfig";
import PropTypes from "prop-types";
import useExportApprovalStatusStore from "@/store/exportApprovalStatusStore";
import useSignatureCheckStore from "@/store/signatureCheckStore";
import useDaReturnedStore from "@/store/daReturnedStore";
import useSccReviewStore from "@/store/sccReviewStore";
import useKanbanCardViewStore from "@/store/kanbanCardViewStore";
import "@/design/scss/pages/kanban-board/signatureCheck.scss";
import { Tooltip } from "react-tooltip";
import "@/design/css/components/CardItem.css";
import CardMoreMenu from "./CardMoreMenu";
import { CardStepTime } from "../../../delivery/DeliveryTimes";
// Company logos
import saudimarcapLogo from "@/assets/images/saudimarcap.png";
import saipemLogo from "@/assets/images/saipem.png";
import lamprellLogo from "@/assets/images/lamprell.png";
import gulfmarineLogo from "@/assets/images/gulfmarine.png";
import { useNavigate } from "react-router-dom";
import {
  FiFileText,
  FiDownload,
  FiLoader,
  FiTrendingUp,
  FiCopy,
  FiCheck,
  FiChevronRight,
  FiChevronDown,
  FiClock,
  FiCalendar,
  FiGitCommit,
  FiExternalLink,
  FiAlertTriangle,
  FiRefreshCw,
  FiArrowRight,
  FiTag,
} from "react-icons/fi";
import { TbArrowsLeftRight } from "react-icons/tb";
import { resolveIconComponentStrict } from "@/structure/SideNav/components/DynamicIcon";
import {
  hasText,
  isValidProgress,
  isValidImage,
  getApiCardDisplayTitle,
  getApiCardTaskName,
  getUsernameInitial,
  getMinimalCardTooltip,
  MINIMAL_CARD_TOOLTIP_ID,
} from "@/pages/KanbanBoard/utils/cardDisplayHelpers";
import { downloadRemoteFile } from "@/shared/utils/utils";
import { ROLES } from "@/shared/constants/roles";
import {
  isApprovalReceivedColumnTitle,
  isApprovalRequestedColumnTitle,
  isLamprellUaePoReceivedColumn,
  isLamprellAlgihazPoReceivedColumn,
  isLamprellAlgihazArInvoiceIssuedColumn,
  isLntApprovalRequestedCell,
  isLntSailedCell,
  isSubseaSwimlane,
  isSubseaWorkflow,
  isUploadedToPortalColumnTitle,
  isLntReadyToSubmit,
  isBgpReadyToSubmit,
  isRejectedByDaColumnTitle,
} from "../../../../utils/columnTitles";
import useCardsWithSendableSo from "../../../../hooks/useCardsWithSendableSo";
import useCardModalStore from "@/store/cardModalStore";

const SRT_RECEIVED_COLUMN_PATTERN = /^srt rec(?:ie|ei)ved$/i;

/* SNAMPROGETTI is the name the SAIPEM workflow is being renamed from. */
const SAIPEM_WORKFLOW_PATTERN = /saipem|snamprogetti/i;

/** Top-left badge: dynamic Fi/Lu icon from API `cardTypeIcon` (e.g. LuRocket). */
function ApiCardTypeIcon({ card, inline = false }) {
  const IconComponent = resolveIconComponentStrict(card.cardTypeIcon);

  if (!IconComponent) return null;

  return (
    <div
      className={`card-type-icon-badge ${inline ? "card-type-icon-badge--inline" : ""}`}
      title={card.cardTypeName}
      style={{
        backgroundColor: card.cardTypeColor || "#2563eb",
      }}
    >
      <IconComponent size={12} />
    </div>
  );
}

ApiCardTypeIcon.propTypes = {
  card: PropTypes.shape({
    cardTypeIcon: PropTypes.string,
    cardTypeColor: PropTypes.string,
    cardTypeName: PropTypes.string,
  }).isRequired,
  inline: PropTypes.bool,
};

/** Badge overlapping the user-avatar's corner: dynamic Fi/Lu icon from API `blockerIcon`. */
function ApiCardBlockerBadge({ card }) {
  const IconComponent = resolveIconComponentStrict(card.blockerIcon);

  if (!IconComponent) return null;

  return (
    <span
      className="card-api-blocker-badge"
      title={card.blockerName}
      style={{
        backgroundColor: card.blockerColor || "#dc3545",
      }}
      aria-hidden
    >
      <IconComponent size={10} color="#fff" />
    </span>
  );
}

ApiCardBlockerBadge.propTypes = {
  card: PropTypes.shape({
    blockerIcon: PropTypes.string,
    blockerColor: PropTypes.string,
    blockerName: PropTypes.string,
  }).isRequired,
};

/** Centered row below the entity logo: dynamic Fi/Lu icon from API `stickerIcon`. */
function ApiCardStickerBadge({ card, inline = false }) {
  const IconComponent = resolveIconComponentStrict(card.stickerIcon);

  if (!IconComponent) return null;

  const badge = (
    <span
      className="card-api-sticker-badge"
      style={{ backgroundColor: card.stickerColor || "#2563eb" }}
      title={card.stickerName}
      aria-hidden
    >
      <IconComponent size={14} color="#fff" />
    </span>
  );

  return inline ? badge : <div className="card-api-sticker-row">{badge}</div>;
}

ApiCardStickerBadge.propTypes = {
  card: PropTypes.shape({
    stickerIcon: PropTypes.string,
    stickerColor: PropTypes.string,
    stickerName: PropTypes.string,
  }).isRequired,
  inline: PropTypes.bool,
};

/** API `tag_name` with a price-tag icon in `tag_color`; near-white colours keep the text colour so the icon stays visible. */
function ApiCardTag({ card }) {
  if (!hasText(card.tag_name)) return null;

  const color = card.tag_color_code;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(String(color).slice(i, i + 2), 16));
  const isUsable = /^#[0-9a-f]{6}$/i.test(color) && r * 299 + g * 587 + b * 114 < 230000;

  return (
    <span className="card-api-tag" title={card.tag_name}>
      <FiTag size={12} color={isUsable ? color : "currentColor"} aria-hidden />
      <span className="card-api-tag-text">{card.tag_name}</span>
    </span>
  );
}

ApiCardTag.propTypes = {
  card: PropTypes.shape({
    tag_name: PropTypes.string,
    tag_color_code: PropTypes.string,
  }).isRequired,
};

/** Single service-count badge: icon + count. Hidden when count is 0/empty. */
function ApiCardCountBadge({ IconComp, count, label }) {
  const value = Number(count);
  if (!Number.isFinite(value) || value <= 0) return null;
  return (
    <span className="card-api-count-badge card-api-count-badge--service" title={label} aria-label={`${label}: ${value}`}>
      <span className="card-api-count-badge-icon" aria-hidden>
        <IconComp size={12} color="currentColor" />
      </span>
      <span className="card-api-count-badge-value">{value}</span>
    </span>
  );
}

ApiCardCountBadge.propTypes = {
  IconComp: PropTypes.elementType.isRequired,
  count: PropTypes.number,
  label: PropTypes.string.isRequired,
};

/** Row of API service-count icons (transport/hotel/medical/material/waste) shown on full API cards.
 *  Transport Coordinator workflow only cares about transport + linked calls — the other service
 *  counts (hotel/medical/material/waste) belong to other workflows and are hidden here. */
function ApiCardCountIconsRow({ card, cardsById, setSelectedCard, transportOnly = false }) {
  const hasLink = card.hasLinkedCall && Array.isArray(card.linkedCardIds) && card.linkedCardIds.length > 0;
  const hasAny = transportOnly
    ? Number(card.transportCount) > 0 || hasLink
    : Number(card.transportCount) > 0 ||
      Number(card.hotelCount) > 0 ||
      Number(card.medicalCount) > 0 ||
      Number(card.materialManagementCount) > 0 ||
      Number(card.wasteDisposalCount) > 0 ||
      hasLink;
  if (!hasAny) return null;

  const services = [
    { IconComp: CarIcon, count: card.transportCount, label: "Transport" },
    ...(transportOnly
      ? []
      : [
          { IconComp: HotelIcon, count: card.hotelCount, label: "Hotel" },
          { IconComp: MedicalIcon, count: card.medicalCount, label: "Medical" },
          { IconComp: MaterialManagementIcon, count: card.materialManagementCount, label: "Material Management" },
          { IconComp: WasteDisposalIcon, count: card.wasteDisposalCount, label: "Waste Disposal" },
        ]),
  ].filter((s) => Number(s.count) > 0);

  return (
    <div className="card-api-count-icons-row">
      {services.length > 0 && (
        <div className="card-api-service-strip">
          {services.map((s) => (
            <ApiCardCountBadge key={s.label} IconComp={s.IconComp} count={Number(s.count)} label={s.label} />
          ))}
        </div>
      )}
      <ApiCardLinkBadge card={card} cardsById={cardsById} setSelectedCard={setSelectedCard} />
      <ApiCardSubtaskBadge card={card} />
    </div>
  );
}

ApiCardCountIconsRow.propTypes = {
  card: PropTypes.shape({
    creditLimit: PropTypes.number,
    transportCount: PropTypes.number,
    hotelCount: PropTypes.number,
    medicalCount: PropTypes.number,
    materialManagementCount: PropTypes.number,
    wasteDisposalCount: PropTypes.number,
    hasLinkedCall: PropTypes.bool,
    linkedCardIds: PropTypes.arrayOf(PropTypes.string),
  }).isRequired,
  cardsById: PropTypes.object,
  setSelectedCard: PropTypes.func.isRequired,
  transportOnly: PropTypes.bool,
};

/**
 * Clickable "Linked call" badge: navigates straight to the other card when there's exactly one,
 * otherwise opens a small picker listing every linked card by title (resolved via `cardsById`).
 */
function ApiCardLinkBadge({ card, cardsById, setSelectedCard }) {
  const [showPicker, setShowPicker] = useState(false);
  const linkedIds = Array.isArray(card.linkedCardIds) ? card.linkedCardIds : [];
  if (!card.hasLinkedCall || linkedIds.length === 0) return null;

  const openCard = (id) => {
    const target = cardsById?.[id];
    if (target) setSelectedCard(target);
  };

  const handleClick = (e) => {
    e.stopPropagation();
    if (linkedIds.length === 1) {
      openCard(linkedIds[0]);
      return;
    }
    setShowPicker((prev) => !prev);
  };

  const linkLabel =
    linkedIds.length === 1
      ? getApiCardDisplayTitle(cardsById?.[linkedIds[0]]) || `Card #${linkedIds[0]}`
      : `${linkedIds.length} linked cards`;

  return (
    <span className="card-api-link-badge-wrap">
      <span
        className="card-api-count-badge card-api-link-badge"
        data-tooltip-id={`link-badge-${card.id}`}
        data-tooltip-content={linkLabel}
        onClick={handleClick}
      >
        <ArrowRightIcon size={13} color="#666" />
        <span className="card-api-link-badge-label">{linkLabel}</span>
      </span>
      <Tooltip id={`link-badge-${card.id}`} place="top" className="card-name-tooltip" />
      {showPicker && (
        <>
          <div className="card-api-link-picker-overlay" onClick={(e) => { e.stopPropagation(); setShowPicker(false); }} />
          <div className="card-api-link-picker" onClick={(e) => e.stopPropagation()}>
            {linkedIds.map((id) => {
              const target = cardsById?.[id];
              const linked = [...(card.childCards ?? []), ...(card.relativeCards ?? [])].find((link) => link.id === id);
              const label = linked?.label ?? (target ? getApiCardDisplayTitle(target) : `Card #${id}`);
              const subtaskTotal = Number(target?.subtaskTotal);
              const hasSubtasks = Number.isFinite(subtaskTotal) && subtaskTotal > 0;
              return (
                <div
                  key={id}
                  className="card-api-link-picker-item"
                  onClick={() => {
                    setShowPicker(false);
                    openCard(id);
                  }}
                >
                  <div className="card-api-link-picker-item-title">{label || `Card #${id}`}</div>
                  {hasSubtasks && (
                    <div className="card-api-link-picker-item-subtask">
                      <SubtasksIcon size={11} color="#666" />
                      <span>
                        {target.subtaskCompleted ?? 0}/{subtaskTotal} Subtasks
                        {target.subtaskStatus ? ` · ${target.subtaskStatus}` : ""}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </span>
  );
}

ApiCardLinkBadge.propTypes = {
  card: PropTypes.shape({
    hasLinkedCall: PropTypes.bool,
    linkedCardIds: PropTypes.arrayOf(PropTypes.string),
    childCards: PropTypes.arrayOf(PropTypes.object),
    relativeCards: PropTypes.arrayOf(PropTypes.object),
  }).isRequired,
  cardsById: PropTypes.object,
  setSelectedCard: PropTypes.func.isRequired,
};

/** Row under the linked-card badge showing subtask completion (e.g. "1/2 Subtasks"). */
function ApiCardSubtaskBadge({ card }) {
  const total = Number(card.subtaskTotal);
  if (!Number.isFinite(total) || total <= 0) return null;
  const completed = Number(card.subtaskCompleted) || 0;

  return (
    <span
      className="card-api-link-badge-wrap card-api-subtask-badge-wrap"
      data-tooltip-id={`subtask-badge-${card.id}`}
      data-tooltip-content={card.subtaskStatus || "Subtasks"}
    >
      <span className="card-api-count-badge card-api-subtask-badge">
        <SubtasksIcon size={13} color="#666" />
        <span>
          {completed}/{total} Subtask{total === 1 ? "" : "s"}
        </span>
      </span>
      <Tooltip id={`subtask-badge-${card.id}`} place="top" className="card-name-tooltip" />
    </span>
  );
}

ApiCardSubtaskBadge.propTypes = {
  card: PropTypes.shape({
    id: PropTypes.string,
    subtaskTotal: PropTypes.number,
    subtaskCompleted: PropTypes.number,
    subtaskStatus: PropTypes.string,
  }).isRequired,
};

/** Linked cards from get_full_board `child_cards` and `relative_cards`, one clickable row each. */
function ApiCardChildLinks({ card, cardsById, setSelectedCard }) {
  const links = [
    ...(card.childCards ?? []).map((link) => ({ link, Arrow: FiArrowRight, kind: "child" })),
    ...(card.relativeCards ?? []).map((link) => ({ link, Arrow: TbArrowsLeftRight, kind: "relative" })),
  ];
  if (links.length === 0) return null;

  const openLink = (link) => {
    if (cardsById?.[link.id]) return setSelectedCard(cardsById[link.id]);
    // window.open bypasses the router, so the app's base path has to be added here.
    if (link.boardId) window.open(`${import.meta.env.BASE_URL}kanban-board/${link.boardId}?card=${link.id}`, "_blank", "noopener");
  };

  return (
    <div className="card-api-child-links" onClick={(e) => e.stopPropagation()}>
      {links.map(({ link, Arrow, kind }) => {
        const tooltip = [link.title, link.columnName].filter(Boolean).join(" · ");
        return (
          <button
            key={`${kind}-${link.id}`}
            type="button"
            className="card-api-child-link"
            title={tooltip}
            onClick={() => openLink(link)}
          >
            <Arrow size={12} color={link.stageColor || link.typeColor || "currentColor"} aria-hidden />
            <span className="card-api-child-link-title">{link.label}</span>
          </button>
        );
      })}
    </div>
  );
}

ApiCardChildLinks.propTypes = {
  card: PropTypes.shape({
    childCards: PropTypes.arrayOf(PropTypes.object),
    relativeCards: PropTypes.arrayOf(PropTypes.object),
  }).isRequired,
  cardsById: PropTypes.object,
  setSelectedCard: PropTypes.func.isRequired,
};

/** Child task card status, derived from its column (get_full_board task_cards carry no status key). */
function getTaskCardStatus(task) {
  const col = String(task?.columnName || "").toLowerCase();
  if (hasText(task?.completedDate) || /complet|done|closed|finish|approved/.test(col)) return "done";
  if (/reject|cancel|fail|block/.test(col)) return "rejected";
  if (/progress|review|processing|ongoing|started/.test(col)) return "active";
  return "pending";
}

const TASK_STATUS_META = {
  done: { label: "Completed" },
  active: { label: "In progress" },
  rejected: { label: "Rejected" },
  pending: { label: "Pending" },
};

/**
 * Task flow for a parent card's `taskCards`: a done/total header that expands a named list.
 * Opens in place when the task card is on this board; otherwise deep-links to its board.
 */
function ApiCardTaskFlow({ card, cardsById, setSelectedCard }) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  const tasks = Array.isArray(card.taskCards) ? card.taskCards : [];
  if (tasks.length === 0) return null;

  const doneCount = tasks.filter((t) => getTaskCardStatus(t) === "done").length;

  const openTask = (e, task) => {
    e.stopPropagation();
    const target = cardsById?.[task.id];
    if (target) {
      setSelectedCard(target);
      return;
    }
    if (hasText(task.boardId)) navigate(`/kanban-board/${task.boardId}?card=${task.id}`);
  };

  return (
    <div className="card-api-task-flow" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="card-api-task-flow-header"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <FiGitCommit size={12} aria-hidden />
        <span className="card-api-task-flow-label">Tasks</span>
        <span className="card-api-task-flow-count">
          {doneCount}/{tasks.length}
        </span>
        {expanded ? (
          <FiChevronDown size={12} className="card-api-task-flow-toggle" aria-hidden />
        ) : (
          <FiChevronRight size={12} className="card-api-task-flow-toggle" aria-hidden />
        )}
      </button>

      {expanded && (
        <ol className="card-api-task-flow-list">
          {tasks.map((task) => {
            const status = getTaskCardStatus(task);
            const { label } = TASK_STATUS_META[status];
            return (
              <li
                key={task.id}
                className={`card-api-task-flow-item card-api-task-flow-item--${status}`}
                onClick={(e) => openTask(e, task)}
                title={`Open ${task.title} · ${task.columnName || label}`}
              >
                <span className={`card-api-task-flow-step card-api-task-flow-step--${status}`} aria-hidden />
                <span className="card-api-task-flow-item-title">{task.title}</span>
                <FiExternalLink size={11} className="card-api-task-flow-open" aria-hidden />
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

ApiCardTaskFlow.propTypes = {
  card: PropTypes.shape({
    id: PropTypes.string,
    taskCards: PropTypes.arrayOf(PropTypes.object),
  }).isRequired,
  cardsById: PropTypes.object,
  setSelectedCard: PropTypes.func.isRequired,
};

/** Cards with rejected checklist documents: true when the API sent checklist_doc 1 with a non-empty rejected list. */
function hasRejectedChecklistDocs(card) {
  return Array.isArray(card?.checklistDocRejected) && card.checklistDocRejected.length > 0;
}

/** Tooltip text: one line per rejected document, with the reviewer's remarks. */
function getRejectedChecklistTooltip(card) {
  return card.checklistDocRejected
    .map((doc) => {
      const name = doc.documentName || doc.fileName || "Document";
      const task = doc.taskName ? ` (${doc.taskName})` : "";
      const remarks = doc.remarks ? `\nRemarks: ${doc.remarks}` : "";
      return `${name}${task}${remarks}`;
    })
    .join("\n\n");
}

/** Warning strip: rejected checklist documents need to be re-uploaded. Clicking it opens the card. */
function ApiCardChecklistRejectedBadge({ card, setSelectedCard }) {
  if (!hasRejectedChecklistDocs(card)) return null;
  const count = card.checklistDocRejected.length;
  const tooltipId = `checklist-rejected-${card.id}`;

  return (
    <>
      <button
        type="button"
        className="card-api-checklist-rejected"
        data-tooltip-id={tooltipId}
        data-tooltip-content={getRejectedChecklistTooltip(card)}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedCard(card);
        }}
        aria-label={`${count} rejected checklist document${count === 1 ? "" : "s"}: re-upload required`}
      >
        <FiAlertTriangle size={12} aria-hidden />
        <span className="card-api-checklist-rejected-text">
          {count === 1 ? "Document rejected" : `${count} documents rejected`} · Re-upload
        </span>
      </button>
      <Tooltip id={tooltipId} place="top" className="card-name-tooltip card-checklist-rejected-tooltip" />
    </>
  );
}

ApiCardChecklistRejectedBadge.propTypes = {
  card: PropTypes.shape({
    id: PropTypes.string,
    checklistDocRejected: PropTypes.arrayOf(PropTypes.object),
  }).isRequired,
  setSelectedCard: PropTypes.func.isRequired,
};

/** Warning strip on a card rejected by the DA or by the client. Clicking it opens the card. */
function ApiCardDaRejectedBadge({ card, setSelectedCard }) {
  const daReason = useDaReturnedStore((state) => state.reasonByCardId[String(card.id)]);
  const isClientRejected = card.da_return?.state === "client_rejected";
  const reason = isClientRejected ? card.da_return.reason : card.isRejectedByDa && daReason;
  if (!reason) return null;
  const label = isClientRejected ? "Rejected by client" : `Rejected · ${reason}`;

  return (
    <button
      type="button"
      className="card-api-checklist-rejected card-api-checklist-rejected--da"
      onClick={(e) => {
        e.stopPropagation();
        setSelectedCard(card);
      }}
      aria-label={isClientRejected ? reason : `Rejected by DA: ${reason}`}
      title={reason}
    >
      <FiAlertTriangle size={12} aria-hidden />
      <span className="card-api-checklist-rejected-text">{label}</span>
    </button>
  );
}

ApiCardDaRejectedBadge.propTypes = {
  card: PropTypes.shape({
    callId: PropTypes.string,
    isRejectedByDa: PropTypes.bool,
    da_return: PropTypes.shape({ state: PropTypes.string, reason: PropTypes.string }),
  }).isRequired,
  setSelectedCard: PropTypes.func.isRequired,
};

/** Task documents re-uploaded (get_full_board task_details.documents_reuploaded) and waiting to be reviewed again. */
const hasReuploadedTaskDocs = (card) => (card?.taskDocs?.reuploaded ?? 0) > 0;

/** Warning strip (same look as the rejected-checklist strip): re-uploaded documents need review. Clicking it opens the card. */
function ApiCardDocsReuploadedBadge({ card, setSelectedCard }) {
  if (hasRejectedChecklistDocs(card) || !hasReuploadedTaskDocs(card)) return null;
  const count = card.taskDocs.reuploaded;

  return (
    <button
      type="button"
      className="card-api-checklist-rejected"
      onClick={(e) => {
        e.stopPropagation();
        setSelectedCard(card);
      }}
      aria-label={`${count} re-uploaded document${count === 1 ? "" : "s"}: review required`}
      title={`${count === 1 ? "A document was" : `${count} documents were`} re-uploaded and must be reviewed again.`}
    >
      <FiAlertTriangle size={12} aria-hidden />
      <span className="card-api-checklist-rejected-text">
        {count === 1 ? "Document re-uploaded" : `${count} documents re-uploaded`} · Review
      </span>
    </button>
  );
}

ApiCardDocsReuploadedBadge.propTypes = {
  card: PropTypes.shape({
    id: PropTypes.string,
    checklistDocRejected: PropTypes.arrayOf(PropTypes.object),
    taskDocs: PropTypes.shape({ reuploaded: PropTypes.number }),
  }).isRequired,
  setSelectedCard: PropTypes.func.isRequired,
};

/**
 * Rejected documents not yet re-uploaded. A rejected document that was re-uploaded is still counted in
 * documents_rejected until it is reviewed again, so it is shown as re-uploaded instead.
 */
const getOpenRejectedCount = (docs) => Math.max(0, docs.rejected - (docs.reuploaded ?? 0));

/** One-line status for the document line, most urgent first; re-uploaded wins over rejected. */
function getTaskDocsStatus(docs) {
  if (docs.reuploaded > 0) return { tone: "reuploaded", text: `${docs.reuploaded} re-uploaded` };
  if (docs.rejected > 0) return { tone: "rejected", text: `${docs.rejected} rejected` };
  if (docs.pending > 0) return { tone: "pending", text: `${docs.pending} to upload` };
  if (docs.awaiting > 0) return { tone: "awaiting", text: `${docs.awaiting} awaiting review` };
  return { tone: "verified", text: "All verified" };
}

const TASK_DOC_STATUS_ICON = {
  verified: FiCheck,
  awaiting: FiClock,
  rejected: FiAlertTriangle,
  reuploaded: FiRefreshCw,
  pending: FiFileText,
};

const pluralDocs = (n) => `${n} document${n === 1 ? "" : "s"}`;

/** Plain-language "what happens next" sentence for the tooltip, most urgent state first. */
function getTaskDocsNextStep(docs) {
  const { total, awaiting, rejected, pending, reuploaded = 0 } = docs;
  if (reuploaded > 0) {
    return `${pluralDocs(reuploaded)} re-uploaded after rejection — review ${reuploaded === 1 ? "it" : "them"} again.`;
  }
  if (rejected > 0) return `${pluralDocs(rejected)} rejected — re-upload required.`;
  if (pending > 0) {
    return pending === total
      ? `No documents uploaded yet — ${pluralDocs(total)} required.`
      : `${pending} of ${pluralDocs(total)} still to be uploaded.`;
  }
  if (awaiting > 0) {
    return awaiting === total
      ? `All ${pluralDocs(total)} uploaded — waiting for verification.`
      : `${awaiting} of ${pluralDocs(total)} waiting for verification.`;
  }
  return `All ${pluralDocs(total)} uploaded and verified.`;
}

/** Breakdown rows (only states with a count), each count belonging to exactly one state. */
function getTaskDocsBreakdown(docs) {
  return [
    { key: "reuploaded", Icon: FiRefreshCw, label: "Re-uploaded, needs review", count: docs.reuploaded ?? 0 },
    { key: "rejected", Icon: FiAlertTriangle, label: "Rejected, needs re-upload", count: getOpenRejectedCount(docs) },
    { key: "pending", Icon: FiFileText, label: "Not uploaded yet", count: docs.pending },
    { key: "awaiting", Icon: FiClock, label: "Awaiting verification", count: docs.awaiting },
    { key: "verified", Icon: FiCheck, label: "Verified", count: docs.verified },
  ].filter((row) => row.count > 0);
}

/** Tooltip body: title with the count label, next-step sentence, then a per-state breakdown. */
function TaskDocsTooltipContent({ docs }) {
  const rows = getTaskDocsBreakdown(docs);
  return (
    <div className="task-docs-tooltip">
      <div className="task-docs-tooltip-title">Documents · {docs.label}</div>
      <div className="task-docs-tooltip-next">{getTaskDocsNextStep(docs)}</div>
      {rows.length > 1 ? (
        <ul className="task-docs-tooltip-list">
          {rows.map((row) => {
            const RowIcon = row.Icon;
            return (
              <li key={row.key} className={`task-docs-tooltip-row task-docs-tooltip-row--${row.key}`}>
                <RowIcon size={11} strokeWidth={2.5} aria-hidden />
                <span className="task-docs-tooltip-row-label">{row.label}</span>
                <span className="task-docs-tooltip-row-count">{row.count}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

TaskDocsTooltipContent.propTypes = {
  docs: PropTypes.shape({
    label: PropTypes.string,
    total: PropTypes.number,
    verified: PropTypes.number,
    awaiting: PropTypes.number,
    rejected: PropTypes.number,
    pending: PropTypes.number,
    reuploaded: PropTypes.number,
  }).isRequired,
};

/** Short status for the card line ("Verified" reads better than "All verified" next to "7/7 docs"). */
const getTaskDocsLineText = (status) => (status.tone === "verified" ? "Verified" : status.text);

/**
 * Document checklist status line (get_full_board `task_details`), set like the billing-entity line
 * above it: status icon + "x/y docs · <status>", coloured by the most urgent state. Hover gives the breakdown.
 */
function ApiCardTaskDocs({ card }) {
  const docs = card.taskDocs;
  if (!docs) return null;
  const status = getTaskDocsStatus(docs);
  const tooltipId = `task-docs-${card.id}`;
  const StatusIcon = TASK_DOC_STATUS_ICON[status.tone];
  const lineText = getTaskDocsLineText(status);

  return (
    <div
      className={`card-api-docs-line card-api-docs-line--${status.tone}`}
      data-tooltip-id={tooltipId}
      aria-label={`Documents ${docs.label}, ${lineText}. ${getTaskDocsNextStep(docs)}`}
    >
      <StatusIcon size={11} strokeWidth={2.5} className="card-api-docs-line-icon" aria-hidden />
      <span className="card-api-docs-line-text">
        <span className="card-api-docs-line-count">{docs.label} docs</span>
        <span className="card-api-docs-line-sep" aria-hidden> · </span>
        <span className="card-api-docs-line-status">{lineText}</span>
      </span>
      <Tooltip id={tooltipId} place="top" className="task-docs-tooltip-wrap">
        <TaskDocsTooltipContent docs={docs} />
      </Tooltip>
    </div>
  );
}

ApiCardTaskDocs.propTypes = {
  card: PropTypes.shape({
    id: PropTypes.string,
    taskDocs: PropTypes.shape({
      total: PropTypes.number,
      verified: PropTypes.number,
      awaiting: PropTypes.number,
      rejected: PropTypes.number,
      pending: PropTypes.number,
      reuploaded: PropTypes.number,
      label: PropTypes.string,
    }),
  }).isRequired,
};

/** Reference number row (invoice no → PO no → sales order no) shown above the KPI summary row, with a click-to-copy icon
    and, on DA board cards whose final invoice is ready, a download icon. */
function ApiCardSalesOrderRow({ card, showInvoiceDownload = false }) {
  const [copiedNo, setCopiedNo] = useState("");
  const referenceNo = hasText(card.referenceNo) ? card.referenceNo : card.salesOrderNo;
  if (!hasText(referenceNo)) return null;
  const invoiceUrl = showInvoiceDownload ? card.fullInvoice?.url : "";
  // Invoice/PO numbers take priority; only list every sales order when the reference is a sales order itself.
  const salesOrderNos = card.salesOrderNos || [];
  const showSoList = salesOrderNos.some((so) => so.no === referenceNo);

  const handleInvoiceDownload = (e) => {
    e.stopPropagation();
    downloadRemoteFile({ url: invoiceUrl, name: card.fullInvoice?.name });
  };

  const handleCopy = (e, text) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text).then(() => {
      setCopiedNo(text);
      setTimeout(() => setCopiedNo(""), 1500);
    });
  };

  const renderCopy = (text) => (
    <span
      className="card-api-sales-order-copy"
      data-tooltip-id={`sales-order-copy-${card.id}`}
      data-tooltip-content={copiedNo === text ? "Copied!" : "Copy"}
      onClick={(e) => handleCopy(e, text)}
      role="button"
      aria-label="Copy reference number"
    >
      {copiedNo === text ? <FiCheck size={12} /> : <FiCopy size={12} />}
    </span>
  );

  return (
    <div className="card-api-sales-order-row">
      {showSoList ? (
        <span className="card-api-sales-order-list">
          {salesOrderNos.map((so) => (
            <span key={so.no} className="card-api-sales-order-item">
              <span
                className="card-api-sales-order-label card-api-sales-order-chip"
                title={so.no}
                {...(so.color && { style: { "--so-color": so.color } })}
              >
                {so.no}
              </span>
              {renderCopy(so.no)}
            </span>
          ))}
        </span>
      ) : (
        <>
          <span className="card-api-sales-order-label" title={referenceNo}>
            {referenceNo}
          </span>
          {renderCopy(referenceNo)}
        </>
      )}
      <Tooltip id={`sales-order-copy-${card.id}`} place="top" className="card-name-tooltip" />
      {hasText(invoiceUrl) && (
        <>
          <button
            type="button"
            className="card-api-invoice-download"
            data-tooltip-id={`invoice-download-${card.id}`}
            data-tooltip-content="Download Invoice"
            onClick={handleInvoiceDownload}
            aria-label="Download invoice"
          >
            <FiDownload size={11} aria-hidden />
          </button>
          <Tooltip id={`invoice-download-${card.id}`} place="top" className="card-name-tooltip" />
        </>
      )}
    </div>
  );
}

ApiCardSalesOrderRow.propTypes = {
  card: PropTypes.shape({
    id: PropTypes.string,
    salesOrderNo: PropTypes.string,
    referenceNo: PropTypes.string,
    salesOrderNos: PropTypes.arrayOf(PropTypes.shape({ no: PropTypes.string, color: PropTypes.string })),
    fullInvoice: PropTypes.shape({ url: PropTypes.string, name: PropTypes.string }),
  }).isRequired,
  showInvoiceDownload: PropTypes.bool,
};

/** Circular KPI used in API card summary row (classic + compact). */
function ApiCardCircularKpi({ progress }) {
  const pct = Math.min(100, Math.max(0, Number(progress)));
  return (
    <div className="card-api-kpi">
      <div className="circular-progress">
        <svg className="progress-svg" viewBox="0 0 26 26" aria-hidden>
          <circle className="bg" cx="13" cy="13" r="11.5" />
          <circle
            className="progress"
            cx="13"
            cy="13"
            r="11.5"
            style={{
              stroke: "#0d9488",
              strokeDashoffset: `calc(72 - (72 * ${pct}) / 100)`,
            }}
          />
        </svg>
        <div className="progress-text">{Math.round(pct)}%</div>
      </div>
    </div>
  );
}

// Status colors
const STATUS_COLORS = {
  done: "#28a745", // Green - Completed
  inProgress: "#ffc107", // Yellow - In Progress
  rejected: "#dc3545", // Red - Pending/Rejected
  pending: "#6c757d" // Gray (default)
};

// Icon components
const CarIcon = ({ size = 20, color = "#666" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color }}>
    <path d="M5 17H4C3.46957 17 2.96086 16.7893 2.58579 16.4142C2.21071 16.0391 2 15.5304 2 15V11C2 10.4696 2.21071 9.96086 2.58579 9.58579C2.96086 9.21071 3.46957 9 4 9H5M5 17H19M5 17V19C5 19.5304 4.78929 20.0391 4.41421 20.4142C4.03914 20.7893 3.53043 21 3 21C2.46957 21 1.96086 20.7893 1.58579 20.4142C1.21071 20.0391 1 19.5304 1 19V17M19 17H20C20.5304 17 21.0391 16.7893 21.4142 16.4142C21.7893 16.0391 22 15.5304 22 15V11C22 10.4696 21.7893 9.96086 21.4142 9.58579C21.0391 9.21071 20.5304 9 20 9H19M19 17V19C19 19.5304 19.2107 20.0391 19.5858 20.4142C19.9609 20.7893 20.4696 21 21 21C21.5304 21 22.0391 20.7893 22.4142 20.4142C22.7893 20.0391 23 19.5304 23 19V17M5 9L7 5H17L19 9M5 9H19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

const HotelIcon = ({ size = 20, color = "#666" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color }}>
    <path d="M3 21H21M5 21V7L12 3L19 7V21M5 21H9M19 21H15M9 21V13H15V21M9 21H15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

const MedicalIcon = ({ size = 20, color = "#666" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color }}>
    <path d="M12 8V16M8 12H16M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);


const MaterialManagementIcon = ({ size = 20, color = "#666" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color }}>
    <path d="M20 7H4C2.89543 7 2 7.89543 2 9V19C2 20.1046 2.89543 21 4 21H20C21.1046 21 22 20.1046 22 19V9C22 7.89543 21.1046 7 20 7Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M16 21V5C16 4.46957 15.7893 3.96086 15.4142 3.58579C15.0391 3.21071 14.5304 3 14 3H10C9.46957 3 8.96086 3.21071 8.58579 3.58579C8.21071 3.96086 8 4.46957 8 5V21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

const WasteDisposalIcon = ({ size = 20, color = "#666" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color }}>
    <path d="M3 6H5H21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 6V4C8 3.46957 8.21071 2.96086 8.58579 2.58579C8.96086 2.21071 9.46957 2 10 2H14C14.5304 2 15.0391 2.21071 15.4142 2.58579C15.7893 2.96086 16 3.46957 16 4V6M19 6V20C19 20.5304 18.7893 21.0391 18.4142 21.4142C18.0391 21.7893 17.5304 22 17 22H7C6.46957 22 5.96086 21.7893 5.58579 21.4142C5.21071 21.0391 5 20.5304 5 20V6H19Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M10 11V17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M14 11V17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const LaunchHireIcon = ({ size = 20, color = "#666" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color }}>
    <path d="M3 18H21L20 14H4L3 18ZM3 18L2 19H22L21 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M6 14L7 8H17L18 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M12 8V3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M12 3L14 5H10L12 3Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

const SubtasksIcon = ({ size = 16, color = "#666" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color }}>
    <rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" strokeWidth="2" fill="none" />
  </svg>
);

const ClockIcon = ({ size = 16, color = "#666" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color }}>
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" fill="none" />
    <path d="M12 7V12L15 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const LinkCardIcon = ({ size = 16, color = "#666" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color }}>
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

const ArrowRightIcon = ({ size = 16, color = "#666" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color }}>
    <path d="M5 12H19M19 12L13 6M19 12L13 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

const EtaIcon = ({ size = 16, color = "#666" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color }}>
    <rect x="3" y="4" width="18" height="18" rx="2" stroke="currentColor" strokeWidth="2" fill="none" />
    <path d="M16 2V6M8 2V6M3 10H21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
  </svg>
);

// Company logo mapping by name (case-insensitive)
const companyLogoMap = {
  "gulf marine": gulfmarineLogo,
  "gulfmarine": gulfmarineLogo,
  "saudi marcap": saudimarcapLogo,
  "saudimarcap": saudimarcapLogo,
  "snamprogetti": saipemLogo, // Using Saipem logo as Snamprogetti is a subsidiary of Saipem
  "saipem": saipemLogo,
  "lamprell": lamprellLogo,
};

const getRandomEta = (cardId) => {
  if (!cardId) return "2025-11-24 16:48";

  let h = 0;
  for (let i = 0; i < cardId.length; i++) {
    h = (h << 5) - h + cardId.charCodeAt(i);
    h |= 0;
  }

  const daysToAdd = Math.abs(h % 30) + 1;      // 1–30 days
  const hoursToAdd = Math.abs((h >> 8) % 24);  // 0–23 hours
  const minutesToAdd = Math.abs((h >> 16) % 60); // 0–59 minutes

  const date = new Date();
  date.setDate(date.getDate() + daysToAdd);
  date.setHours(date.getHours() + hoursToAdd);
  date.setMinutes(date.getMinutes() + minutesToAdd);

  const pad = (n) => n.toString().padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

// Function to get company icon based on card name
const getCompanyIcon = (cardId, cardName, entityLogo) => {
  if (entityLogo) {
    return { type: "image", src: entityLogo };
  }

  // Match by company name
  if (cardName) {
    const normalizedName = cardName.toLowerCase().trim();
    const logo = companyLogoMap[normalizedName];
    if (logo) {
      return { type: "image", src: logo };
    }
  }

  // Default fallback - return null or a placeholder if no match
  return null;
};

// Taxi Boat Captain (21) / Taxi Boat Operator (20): show card_name here instead of task_name.
const TAXI_BOAT_ROLE_IDS = new Set([ROLES.TAXI_BOAT_OPERATOR, ROLES.TAXI_BOAT_CAPTAIN]);

function ApiCardTaskLine({ card }) {
  const roleId = card.workflow_role_id != null ? String(card.workflow_role_id) : "";
  const taskName =
    TAXI_BOAT_ROLE_IDS.has(roleId) && hasText(card.cardName)
      ? String(card.cardName).trim()
      : getApiCardTaskName(card);
  if (!hasText(taskName)) return null;
  return (
    <p className="card-api-task-name" title={taskName}>
      {taskName}
    </p>
  );
}

const MAX_VISIBLE_CARD_AVATARS = 3;

/** Card assignees, de-duplicated by name (card username is not shown). */
function getCardAssigneeNames(card) {
  const seen = new Set();
  const assignees = [];
  (Array.isArray(card.assignees) ? card.assignees : []).forEach((a) => {
    if (!hasText(a?.name)) return;
    const name = String(a.name).trim();
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    assignees.push(name);
  });
  return assignees;
}

/** Overlapping avatar stack of card assignees with the blocker badge on the wrap. */
function ApiCardUserAvatars({ card }) {
  const assignees = getCardAssigneeNames(card);
  if (assignees.length === 0) {
    // Keep the blocker badge visible even when the card has no assignees.
    return resolveIconComponentStrict(card.blockerIcon) ? (
      <span className="card-api-avatar-wrap">
        <ApiCardBlockerBadge card={card} />
      </span>
    ) : null;
  }
  const visible = assignees.slice(0, MAX_VISIBLE_CARD_AVATARS);
  const hidden = assignees.slice(MAX_VISIBLE_CARD_AVATARS);

  const renderAvatar = (name) => (
    <span key={name} className="card-api-user-avatar" title={name} aria-hidden>
      {getUsernameInitial(name)}
    </span>
  );

  return (
    <span className="card-api-avatar-wrap" title={assignees.join(", ")}>
      <span className="card-api-avatar-stack">
        {visible.map(renderAvatar)}
        {hidden.length > 0 ? (
          <span
            className="card-api-user-avatar card-api-user-avatar--more"
            title={hidden.join(", ")}
            aria-hidden
          >
            +{hidden.length}
          </span>
        ) : null}
      </span>
      <ApiCardBlockerBadge card={card} />
    </span>
  );
}

/** API-driven board cards: only fields from backend, no mock footer / extra icon rows. */
function ApiKanbanCardShrunk({ card, setSelectedCard }) {
  const displayTitle = getApiCardDisplayTitle(card);
  const hasTimeline = hasText(card.timeLeft);
  const hasProgress = isValidProgress(card.progress);
  const showSummaryRow = hasTimeline || hasProgress;

  return (
    <div className="card-content-compact card-content-compact--api">
      {card.cardTypeIcon && <ApiCardTypeIcon card={card} />}
      <ApiCardStickerBadge card={card} />
      <div className="card-api-title-row card-api-title-row--compact">
        <div
          className="card-title-compact card-title-compact--api card-api-title-text"
          onClick={() => setSelectedCard(card)}
          title={displayTitle || undefined}
        >
          {displayTitle}
        </div>
        <ApiCardUserAvatars card={card} />
      </div>
      <ApiCardTaskLine card={card} />
      {showSummaryRow ? (
        <div className="card-api-summary-row card-api-summary-row--compact">
          <div className="card-api-summary-left">
            {hasTimeline ? <span className="card-api-timeline">{card.timeLeft}</span> : null}
          </div>
          <div className="card-api-summary-right">
            {hasProgress ? <ApiCardCircularKpi progress={card.progress} /> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ApiKanbanCardFull({
  card,
  setSelectedCard,
  cardsById,
  transportOnlyIcons = false,
  showInvoiceDownload = false,
  columnTitle = "",
}) {
  // Full card: card name is the primary title (vessel name moves to the top row).
  const displayTitle = hasText(card.title)
    ? String(card.title).trim()
    : hasText(card.cardName)
      ? String(card.cardName).trim()
      : getApiCardDisplayTitle(card);
  const secondary = hasText(card.billingEntity)
    ? card.billingEntity
    : hasText(card.name)
      ? card.name
      : "";
  const showLogo = isValidImage(card.entityLogo);
  const hasTimeline = hasText(card.timeLeft);
  const hasProgress = isValidProgress(card.progress);
  const showSummaryRow = hasTimeline || hasProgress;
  // Empty or "0000-00-00" parses as invalid, which hides the line.
  const delivery = new Date(`${card.deliveryDate}T00:00`);
  const deliveryText = Number.isNaN(delivery.getTime())
    ? ""
    : [
        delivery.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
        card.deliveryTime?.slice(0, 5),
      ].filter(Boolean).join(", ");

  return (
    <>
      <ApiCardStickerBadge card={card} />

      <div className="card-title-row card-title-row--api">
        <div className="card-api-title-row">
          <h3
            className="card-title card-title--api card-api-title-text"
            onClick={() => setSelectedCard(card)}
            title={displayTitle || undefined}
          >
            {displayTitle}
          </h3>
          {showLogo && (
            <img
              src={card.entityLogo}
              alt=""
              className="card-api-logo"
              loading="lazy"
            />
          )}
        </div>
        <ApiCardTaskLine card={card} />
        {hasText(secondary) ? (
          <p className="card-api-secondary" title={secondary}>
            <span className="card-api-secondary-text">{secondary}</span>
          </p>
        ) : null}
        {hasText(card.vesselName) ? (
          <p className="card-api-secondary" title={card.vesselName}>
            <span className="card-api-secondary-text">{card.vesselName}</span>
          </p>
        ) : null}
        {deliveryText ? (
          <p className="card-api-secondary" title="Delivery date">
            <span className="card-api-secondary-text d-flex align-items-center gap-1">
              <FiCalendar className="flex-shrink-0" aria-label="Delivery date" />
              {deliveryText}
            </span>
          </p>
        ) : null}
        <CardStepTime cardId={card.id} columnTitle={columnTitle} />
        <ApiCardTaskDocs card={card} />
      </div>

      <ApiCardChecklistRejectedBadge card={card} setSelectedCard={setSelectedCard} />
      <ApiCardDocsReuploadedBadge card={card} setSelectedCard={setSelectedCard} />
      <ApiCardDaRejectedBadge card={card} setSelectedCard={setSelectedCard} />

      <ApiCardCountIconsRow card={card} cardsById={cardsById} setSelectedCard={setSelectedCard} transportOnly={transportOnlyIcons} />

      <ApiCardChildLinks card={card} cardsById={cardsById} setSelectedCard={setSelectedCard} />


      <ApiCardTaskFlow card={card} cardsById={cardsById} setSelectedCard={setSelectedCard} />

      <ApiCardTag card={card} />

      <ApiCardSalesOrderRow card={card} showInvoiceDownload={showInvoiceDownload} />

      {showSummaryRow ? (
        <div className="card-api-summary-row">
          <div className="card-api-summary-left">
            {hasTimeline ? <span className="card-api-timeline">{card.timeLeft}</span> : null}
          </div>
          <div className="card-api-summary-right">
            {hasProgress ? <ApiCardCircularKpi progress={card.progress} /> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Level 3 (Compact) card body: title + avatar (with blocker badge) + optional select toggle on one row. */
function CardCompactRow({ card, setSelectedCard, selectToggle = null }) {
  const displayTitle = getApiCardDisplayTitle(card);

  return (
    <div className="card-compact-row">
      <span
        className="card-compact-row-title"
        onClick={() => setSelectedCard(card)}
        title={displayTitle || undefined}
      >
        {displayTitle}
      </span>
      <ApiCardStickerBadge card={card} inline />
      <ApiCardUserAvatars card={card} />
      {selectToggle}
    </div>
  );
}

CardCompactRow.propTypes = {
  card: PropTypes.object.isRequired,
  setSelectedCard: PropTypes.func.isRequired,
  selectToggle: PropTypes.node,
};

function CardItem({
  card,
  index,
  setSelectedCard,
  cardsById,
  isShrunk = false,
  hideExtraDetails = false,
  isDarkMode = false,
  columnTitle = "",
  workflowTitle = "",
  laneTitle = "",
  fixedDimensions = null,
  isSelectedForAction = false,
  onToggleSelectForAction,
  onSelectDragStart,
  onSelectDragEnter,
  isDragDisabled = false,
}) {
  const isApiCard = card.cardSource === "api";
  /* Board card density (sidebar 1/2/3/4). Levels 1 and 2 render the same full card — Level 2 is
     only denser/narrower (CSS + board widths). Shrunk columns keep their own layout for levels 1–3. */
  const viewLevel = useKanbanCardViewStore((state) => state.level);
  const isMinimalView = viewLevel === 4;
  const isCompactView = viewLevel === 3 && !isShrunk;
  const showFullDetails = viewLevel <= 2 || isShrunk;
  const isDaBoardCard = String(card?.da_board ?? card?.raw?.da_board ?? "").trim() === "1";
  /* SAIPEM Backlog cards whose export approval is still pending (or being read) carry no checkbox,
     so they can't be added to a batch. */
  const exportApprovalStatus = useExportApprovalStatusStore((state) => state.statusByCallId[card?.callId]);
  const isSaipemBacklogCard =
    SAIPEM_WORKFLOW_PATTERN.test(workflowTitle ?? "") && String(columnTitle ?? "").trim().toLowerCase() === "backlog";
  const isExportApprovalHeld =
    isSaipemBacklogCard && (exportApprovalStatus === "pending" || exportApprovalStatus === "loading");
  /* get_full_board's per-card signature_status "missing" turns the card red; no key keeps the common colour. */
  const loadSrtUploadState = useSignatureCheckStore((state) => state.loadSrtUploadState);
  const srtCallId = card?.callId ?? card?.call_id;
  const isSubseaSrtReceivedCard =
    isSubseaWorkflow({ title: workflowTitle }) && SRT_RECEIVED_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());
  useEffect(() => {
    if (isSubseaSrtReceivedCard && srtCallId) loadSrtUploadState(srtCallId);
  }, [isSubseaSrtReceivedCard, srtCallId, loadSrtUploadState]);
  const isSrtRejectedForSignature = useSignatureCheckStore(
    (state) => state.unsignedSrtCallIds[String(card?.callId ?? card?.call_id)] === true
  );
  const isSccLeftUnsigned = useSccReviewStore((state) => state.unsignedSccCardIds[String(card?.id)] === true);
  const isSignatureMissing =
    card?.signature_status === "missing" ||
    (isSrtRejectedForSignature && isSubseaSrtReceivedCard) ||
    isSccLeftUnsigned;
  /* The tooltip names the document the column takes: the dispatch proof, the SRT, or (L&T) the SCC. */
  const signatureDocumentName = isUploadedToPortalColumnTitle(columnTitle) || isLntReadyToSubmit(workflowTitle, columnTitle) || isBgpReadyToSubmit(workflowTitle, columnTitle)
    ? "dispatch proof"
    : SRT_RECEIVED_COLUMN_PATTERN.test(String(columnTitle ?? "").trim()) ||
        (isSubseaSwimlane({ title: laneTitle }) &&
          (isApprovalReceivedColumnTitle(columnTitle) || isApprovalRequestedColumnTitle(columnTitle)))
      ? "SRT"
      : "SCC";
  const signatureTooltip = isSignatureMissing
    ? `This ${signatureDocumentName} does not have a signature`
    : undefined;
  /* Rejected checklist documents: the card pulses until they are re-uploaded. */
  const hasChecklistRejected = isApiCard && hasRejectedChecklistDocs(card);
  /* Re-uploaded task documents pulse the same way (operator-board style) until reviewed. */
  const hasDocsReuploaded = isApiCard && hasReuploadedTaskDocs(card);
  /* "Rejected by DA" cards show the reason and pulse too. */
  const isRejectedByDa = isApiCard && isRejectedByDaColumnTitle(columnTitle);
  const loadDaReturnedReason = useDaReturnedStore((state) => state.loadDaReturnedReason);
  useEffect(() => {
    if (isRejectedByDa && card.callId) loadDaReturnedReason(card.callId, card.id);
  }, [isRejectedByDa, card.callId, card.id, loadDaReturnedReason]);
  /* A card the client rejected blinks red the same way. */
  const isRedRejected = isRejectedByDa || (isApiCard && card.da_return?.state === "client_rejected");
  const checklistRejectedClass =
    hasChecklistRejected || hasDocsReuploaded || isRedRejected
      ? `kanban-card--checklist-rejected ${isRedRejected ? "kanban-card--da-rejected" : ""}`
      : "";
  const canSelectForAction =
    (isDaBoardCard ||
      isLamprellUaePoReceivedColumn(workflowTitle, columnTitle) ||
      isLamprellAlgihazPoReceivedColumn(workflowTitle, columnTitle) ||
      isLamprellAlgihazArInvoiceIssuedColumn(workflowTitle, columnTitle) ||
      isLntSailedCell(laneTitle, columnTitle) ||
      isLntApprovalRequestedCell(laneTitle, columnTitle)) &&
    typeof onToggleSelectForAction === "function" &&
    !isExportApprovalHeld;
  /* L&T "Sailed": the checkbox shows once at least one sales order has all its lines verified. Re-read when the card modal closes,
     which is where items get verified. */
  const needsVerifiedItems = canSelectForAction && isLntSailedCell(laneTitle, columnTitle);
  const isCardModalOpen = useCardModalStore((state) => state.isCardModalOpen);
  const verifyCards = useMemo(() => (srtCallId ? [{ callId: srtCallId, cardId: card.id }] : []), [srtCallId, card.id]);
  const readyByCardId = useCardsWithSendableSo(verifyCards, needsVerifiedItems && !isCardModalOpen);
  const isSelectBlocked =
    needsVerifiedItems && !isSelectedForAction && readyByCardId[String(card.id)] !== true;
  const selectLabel = isSelectedForAction ? "Deselect card" : "Select card";
  const isTransportCoordinatorWorkflow = String(workflowTitle || "").trim().toLowerCase().includes("transport coordinator");
  const cardColor = card.color || "#2A00FF";
  const invoiceAmount = card.invoiceAmount != null ? Number(card.invoiceAmount) : null;
  const highlightInvoice = !!card.highlightInvoice; // 1st card (DA board): show invoice trend icon, no border pulse
  const formatInvoiceAmount = (val) =>
    new Intl.NumberFormat("en-SA", { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(val) + " SAR";

  const fixedBoardSizeStyle =
    fixedDimensions != null && !isMinimalView
      ? (() => {
        const w = fixedDimensions.width;
        const base = {
          width: w,
          minWidth: w,
          maxWidth: w,
          boxSizing: "border-box",
        };
        if (fixedDimensions.height != null) {
          return {
            ...base,
            height: fixedDimensions.height,
            minHeight: fixedDimensions.height,
            maxHeight: fixedDimensions.height,
            overflow: "hidden",
          };
        }
        return base;
      })()
      : null;

  /** Matches icon blocks below — hide separator + row when nothing would render after KPI/footer. */
  const ed = card.extraDetailsShowIcons;
  const hasExtraDetailsIcons =
    (card.transport != null && card.transport !== "") ||
    (Array.isArray(ed) && ed.includes("hotel")) ||
    (Array.isArray(ed) && ed.includes("medical")) ||
    (Array.isArray(ed) && ed.includes("material")) ||
    (Array.isArray(ed) && ed.includes("waste")) ||
    (Array.isArray(ed) && ed.includes("launch"));

  const selectToggle = canSelectForAction && !isSelectBlocked ? (
    <button
      type="button"
      className={`kanban-card-select-toggle ${isSelectedForAction ? "is-selected" : ""}`}
      onMouseDown={(e) => {
        // Stops the card's own drag-handle from starting a reorder-drag, then
        // starts a select-drag instead (see onMouseEnter on the card root above,
        // which "paints" every card the pointer passes over next).
        e.stopPropagation();
        e.preventDefault();
        if (typeof onSelectDragStart === "function") {
          onSelectDragStart(card);
        } else {
          onToggleSelectForAction(card);
        }
      }}
      onClick={(e) => e.stopPropagation()}
      aria-pressed={isSelectedForAction}
      aria-label={selectLabel}
      title={selectLabel}
    >
      <span className="kanban-card-select-toggle-box" aria-hidden="true" />
    </button>
  ) : null;

  const selectDragEnterHandler =
    canSelectForAction && !isSelectBlocked && typeof onSelectDragEnter === "function"
      ? () => onSelectDragEnter(card)
      : undefined;

  return (
    <Draggable draggableId={card.id} index={index} isDragDisabled={KANBAN_DND_DISABLED || isDragDisabled}>
      {(provided, snapshot) => isMinimalView ? (
        /* Level 4 (Minimal): colour tile only. Same Draggable/id as every other level, so DnD is
           unchanged; click / Enter opens the same card form. Hover text comes from the board-level
           shared tooltip (MINIMAL_CARD_TOOLTIP_ID) instead of one Tooltip per card. */
        <div
          className={`kanban-card kanban-card--minimal ${snapshot.isDragging ? "dragging" : ""} ${card.priority ? "priority-blink" : ""} ${isSelectedForAction ? "kanban-card--selected-for-action" : ""} ${isSignatureMissing ? "kanban-card--signature-missing" : ""} ${checklistRejectedClass} ${card.blinkColor ? "kanban-card--rule-blink" : ""}`}
          ref={provided.innerRef}
          {...(KANBAN_DND_DISABLED ? {} : provided.draggableProps)}
          {...(KANBAN_DND_DISABLED ? {} : provided.dragHandleProps)}
          role="button"
          tabIndex={0}
          aria-label={getMinimalCardTooltip(card).replace(/\n/g, ", ")}
          data-tooltip-id={MINIMAL_CARD_TOOLTIP_ID}
          data-tooltip-content={getMinimalCardTooltip(card)}
          onClick={() => setSelectedCard(card)}
          onKeyDown={(e) => {
            if (e.key === "Enter") setSelectedCard(card);
          }}
          onMouseEnter={selectDragEnterHandler}
          data-select-card-id={canSelectForAction ? card.id : undefined}
          data-select-scope={
            canSelectForAction && typeof onSelectDragEnter !== "function" ? "local" : undefined
          }
          style={{
            ...(KANBAN_DND_DISABLED ? {} : provided.draggableProps.style),
            "--card-color": cardColor,
            "--rule-blink-color": card.blinkColor ?? undefined,
          }}
        >
          {hasText(card.blockerIcon) ? (
            <span
              className="kanban-card-minimal-blocker"
              style={{ backgroundColor: card.blockerColor || "#dc3545" }}
              title={card.blockerName}
              aria-hidden
            />
          ) : null}
        </div>
      ) : (
        <div
          className={`kanban-card kanban-card--level-${viewLevel} ${isApiCard ? "kanban-card--api" : ""} ${snapshot.isDragging ? "dragging" : ""} ${card.priority ? "priority-blink" : ""} ${isShrunk ? "card-shrunk" : ""} ${isDarkMode ? "kanban-card-dark" : ""} ${fixedBoardSizeStyle ? "kanban-card--fixed-board" : ""} ${isSelectedForAction ? "kanban-card--selected-for-action" : ""} ${isSignatureMissing ? "kanban-card--signature-missing" : ""} ${checklistRejectedClass} ${card.blinkColor ? "kanban-card--rule-blink" : ""}`}
          title={signatureTooltip}
          ref={provided.innerRef}
          {...(KANBAN_DND_DISABLED ? {} : provided.draggableProps)}
          {...(KANBAN_DND_DISABLED ? {} : provided.dragHandleProps)}
          onMouseEnter={selectDragEnterHandler}
          data-select-card-id={canSelectForAction ? card.id : undefined}
          data-select-scope={
            canSelectForAction && typeof onSelectDragEnter !== "function" ? "local" : undefined
          }
          style={{
            ...fixedBoardSizeStyle,
            ...(KANBAN_DND_DISABLED ? {} : provided.draggableProps.style),
            "--card-color": cardColor,
            "--rule-blink-color": card.blinkColor ?? undefined,
          }}
        >
          {!isCompactView && (canSelectForAction ||
            (isApiCard && !isShrunk)) && (
            <div className="kanban-card-top-row">
              <div className="kanban-card-top-row-left">
                {isApiCard && !isShrunk && card.cardTypeIcon ? (
                  <ApiCardTypeIcon card={card} inline />
                ) : null}
              </div>
              {isApiCard && !isShrunk ? (
                <div className="kanban-card-top-row-title" title={`ID : ${card.id}`}>
                  <span className="kanban-card-top-row-id">ID : {card.id}</span>
                </div>
              ) : null}
              <div className="kanban-card-top-row-right">
                {isApiCard && !isShrunk ? <ApiCardUserAvatars card={card} /> : null}
                {isApiCard && !isShrunk ? <CardMoreMenu card={card} /> : null}
                {selectToggle}
              </div>
            </div>
          )}
          {isCompactView ? (
            <CardCompactRow card={card} setSelectedCard={setSelectedCard} selectToggle={selectToggle} />
          ) : isApiCard ? (
            isShrunk ? (
              <ApiKanbanCardShrunk card={card} setSelectedCard={setSelectedCard} />
            ) : (
              <ApiKanbanCardFull
                card={{ ...card, isRejectedByDa }}
                setSelectedCard={setSelectedCard}
                cardsById={cardsById}
                transportOnlyIcons={isTransportCoordinatorWorkflow}
                showInvoiceDownload={isDaBoardCard}
                columnTitle={columnTitle}
              />
            )
          ) : isShrunk ? (
            // Compact view for shrunk columns - Enhanced UI
            <>
              {/* Compact Content Container */}
              <div className="card-content-compact">
                {/* Icon with colored accent */}
                <div className="card-icon-wrapper-compact">
                  <div
                    className="card-header-icon-compact"
                    style={{ backgroundColor: cardColor }}
                  >
                    {card.iconType === "inprogress" && <FiLoader size={14} color="white" />}
                    {card.iconType === "download" && <FiDownload size={14} color="white" />}
                    {card.iconType === "document" && <FiFileText size={14} color="white" />}
                  </div>
                  {/* Colored accent line */}
                  <div
                    className="card-accent-line-compact"
                    style={{ backgroundColor: cardColor }}
                  />
                </div>

                {/* Title with better styling */}
                <div
                  className="card-title-compact"
                  onClick={() => setSelectedCard(card)}
                >
                  {(card.vesselName || card.cardName || card.title) && ((card.vesselName || card.cardName || card.title).length > 12 ? (card.vesselName || card.cardName || card.title).substring(0, 12) + "..." : (card.vesselName || card.cardName || card.title))}
                </div>
              </div>
            </>
          ) : (
            // Full view for normal/expanded columns (legacy / static mock cards)
            <>
              {/* Header */}
              <div className="card-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                <div
                  className="card-header-icon"
                  style={{ backgroundColor: cardColor }}
                >
                  {card.iconType === "inprogress" && <FiLoader size={14} color="white" />}
                  {card.iconType === "download" && <FiDownload size={14} color="white" />}
                  {card.iconType === "document" && <FiFileText size={14} color="white" />}
                </div>
                {card.name && (() => {
                  const tooltipId = `card-name-${card.id}`;
                  const companyIcon = getCompanyIcon(card.id, card.name, card.entityLogo);

                  if (!companyIcon) return null;

                  return (
                    <>
                      <div
                        data-tooltip-id={tooltipId}
                        data-tooltip-content={card.name}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                          marginLeft: "auto",
                        }}
                      >
                        {companyIcon.type === "image" && (
                          <img
                            src={companyIcon.src}
                            alt={card.name}
                            style={{
                              width: "26px",
                              height: "26px",
                              padding: "4px",
                              objectFit: "contain",
                            }}
                          />
                        )}
                      </div>
                      <Tooltip id={tooltipId} place="top" className="card-name-tooltip" offset={5} />
                    </>
                  );
                })()}
              </div>

              {/* Title */}
              <div className="card-title-row" style={{ position: "relative" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3
                    className="card-title"
                    style={{ cursor: "pointer" }}
                    onClick={() => setSelectedCard(card)}
                  >
                    {card.vesselName || card.cardName || card.title}
                  </h3>
                </div>
                {card.user && (
                  <div
                    className="card-avatar"
                    data-initial={card.user[0]?.toUpperCase() || ""}
                    style={{ "--card-color": cardColor }}
                  />
                )}
              </div>

              {/* Footer-1: deadline, link; ETA only in Enroute column – hidden when hideExtraDetails (e.g. GRO); at least one icon always shown */}
              {showFullDetails && !hideExtraDetails && (() => {
                const hasDeadline = card.footerShowIcons?.includes("deadline");
                const hasLink = card.footerShowIcons?.includes("link");
                const isEnroute = (columnTitle || "").toLowerCase() === "enroute";
                const hasAny = hasDeadline || hasLink || isEnroute;
                if (!hasAny) return null;
                return (
                  <div className="card-footer footer-1" style={{ display: "flex", gap: "10px", alignItems: "center", justifyContent: "flex-start", flexWrap: "wrap" }}>
                    {hasDeadline && (
                      <span className="footer-1-item" title="Deadline" style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                        <ClockIcon size={16} color="#666" />
                        <span>{card.footerDeadline ?? "21d"}</span>
                      </span>
                    )}
                    {hasLink && (
                      <span className="footer-1-item" title="Link card" style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                        <LinkCardIcon size={16} color="#666" />
                        <span>{card.footerLinkCount ?? 0}</span>
                      </span>
                    )}
                    {isEnroute && (
                      <span className="footer-1-item" title="ETA" style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                        <EtaIcon size={16} color="#666" />
                        <span>{card.footerEta ?? getRandomEta(card.id)}</span>
                      </span>
                    )}
                  </div>
                );
              })()}

              {/* Invoice Amount */}
              {showFullDetails && invoiceAmount != null && !isShrunk && (
                <div className="card-invoice-amount">
                  <span className="card-invoice-label">Invoice Amount</span>{" "}
                  <span className="card-invoice-amount-value">
                    {formatInvoiceAmount(invoiceAmount)}
                    {highlightInvoice && (
                      <span
                        className="card-invoice-trend"
                        title="Notable invoice amount"
                        role="img"
                        aria-label="Notable invoice amount"
                      >
                        <FiTrendingUp size={14} strokeWidth={2.5} aria-hidden />
                      </span>
                    )}
                  </span>
                </div>
              )}

              {/* Footer: time left + progress */}
              {showFullDetails && (
              <div className="card-footer">
                <span className="card-time-left">{card?.timeLeft}</span>
                <div className="footer-progress">
                  <div className="circular-progress">
                    <svg className="progress-svg">
                      <circle className="bg" cx="13" cy="13" r="11.5" />
                      <circle
                        className="progress"
                        cx="13"
                        cy="13"
                        r="11.5"
                        style={{
                          stroke: "#0d9488",
                          strokeDashoffset: `calc(72 - (72 * ${card.progress || 0}) / 100)`,
                        }}
                      />
                    </svg>
                    <div className="progress-text">{card.progress || 0}%</div>
                  </div>
                </div>
              </div>
              )}

              {/* Separator only when extra-details row has content (avoids orphan line + empty padding). */}
              {showFullDetails && !hideExtraDetails && hasExtraDetailsIcons && (
                <div className="card-eta-footer-separator" aria-hidden="true" />
              )}

              {/* Extra Details Section — same visibility as separator */}
              {showFullDetails && !hideExtraDetails && hasExtraDetailsIcons && (
                <div className="card-extra-details" style={{ display: "flex", gap: "12px", alignItems: "center", justifyContent: "flex-start", padding: "8px 0" }}>
                  {/* Render transport only when BE/card payload provides it; otherwise hide */}
                  {card.transport != null && card.transport !== "" && (
                    <>
                      <div
                        data-tooltip-id={`transport-${card.id}`}
                        data-tooltip-content="Transport"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                        }}
                      >
                        <CarIcon
                          size={18}
                          color={card.transport === "done" ? STATUS_COLORS.done : STATUS_COLORS.rejected}
                        />
                      </div>
                      <Tooltip id={`transport-${card.id}`} place="top" />
                    </>
                  )}

                  {card.extraDetailsShowIcons?.includes("hotel") && (
                    <>
                      <div
                        data-tooltip-id={`hotel-${card.id}`}
                        data-tooltip-content="Hotel"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                        }}
                      >
                        <HotelIcon
                          size={18}
                          color={card.hotel === "done" ? STATUS_COLORS.done : STATUS_COLORS.rejected}
                        />
                      </div>
                      <Tooltip id={`hotel-${card.id}`} place="top" />
                    </>
                  )}

                  {Array.isArray(card.extraDetailsShowIcons) && card.extraDetailsShowIcons.includes("medical") && (
                    <>
                      <div
                        data-tooltip-id={`medical-${card.id}`}
                        data-tooltip-content="Medical"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                        }}
                      >
                        <MedicalIcon
                          size={18}
                          color={card.medicalService === "done" ? STATUS_COLORS.done : STATUS_COLORS.rejected}
                        />
                      </div>
                      <Tooltip id={`medical-${card.id}`} place="top" />
                    </>
                  )}

                  {Array.isArray(card.extraDetailsShowIcons) && card.extraDetailsShowIcons.includes("material") && (
                    <>
                      <div
                        data-tooltip-id={`material-${card.id}`}
                        data-tooltip-content="Material Management"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                        }}
                      >
                        <MaterialManagementIcon
                          size={18}
                          color={card.materialManagement === "done" ? STATUS_COLORS.done : STATUS_COLORS.rejected}
                        />
                      </div>
                      <Tooltip id={`material-${card.id}`} place="top" />
                    </>
                  )}

                  {Array.isArray(card.extraDetailsShowIcons) && card.extraDetailsShowIcons.includes("waste") && (
                    <>
                      <div
                        data-tooltip-id={`waste-${card.id}`}
                        data-tooltip-content="Waste Disposal"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                        }}
                      >
                        <WasteDisposalIcon
                          size={18}
                          color={card.wasteDisposal === "done" ? STATUS_COLORS.done : STATUS_COLORS.rejected}
                        />
                      </div>
                      <Tooltip id={`waste-${card.id}`} place="top" />
                    </>
                  )}

                  {Array.isArray(card.extraDetailsShowIcons) && card.extraDetailsShowIcons.includes("launch") && (
                    <>
                      <div
                        data-tooltip-id={`launch-${card.id}`}
                        data-tooltip-content="Launch Hire"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                        }}
                      >
                        <LaunchHireIcon
                          size={18}
                          color={card.launchHire === "done" ? STATUS_COLORS.done : STATUS_COLORS.rejected}
                        />
                      </div>
                      <Tooltip id={`launch-${card.id}`} place="top" />
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Draggable>
  );
}

CardItem.propTypes = {
  card: PropTypes.shape({
    id: PropTypes.string.isRequired,
    cardSource: PropTypes.oneOf(["api", "static"]),
    cardTypeIcon: PropTypes.string,
    cardTypeColor: PropTypes.string,
    cardTypeName: PropTypes.string,
    title: PropTypes.string,
    cardName: PropTypes.string,
    name: PropTypes.string,
    user: PropTypes.string,
    entityLogo: PropTypes.string,
    color: PropTypes.string,
    iconType: PropTypes.string,
    timeLeft: PropTypes.string,
    progress: PropTypes.number,
    priority: PropTypes.bool,
    vesselName: PropTypes.string,
    taskName: PropTypes.string,
    taskId: PropTypes.string,
    workflow_role_id: PropTypes.string,
    creditLimit: PropTypes.number, // API cards (DA role 22): see ApiCardCountIconsRow
    transport: PropTypes.string,
    transportCount: PropTypes.number, // API cards: see ApiCardCountIconsRow
    hotel: PropTypes.string,
    hotelCount: PropTypes.number,
    medicalService: PropTypes.string,
    medicalServiceCount: PropTypes.number,
    medicalCount: PropTypes.number, // API cards: medical_count
    onStation: PropTypes.string,
    onStationCount: PropTypes.number,
    materialManagement: PropTypes.string,
    materialManagementCount: PropTypes.number,
    wasteDisposal: PropTypes.string,
    wasteDisposalCount: PropTypes.number,
    launchHire: PropTypes.string,
    launchHireCount: PropTypes.number,
    blockerIcon: PropTypes.string,
    blockerColor: PropTypes.string,
    blockerName: PropTypes.string,
    stickerIcon: PropTypes.string,
    stickerColor: PropTypes.string,
    stickerName: PropTypes.string,
    footerShowIcons: PropTypes.arrayOf(PropTypes.string),
    footerSubtasks: PropTypes.number,
    footerDeadline: PropTypes.string,
    footerWatchers: PropTypes.number,
    footerLinkCount: PropTypes.number,
    footerEta: PropTypes.string,
    extraDetailsShowIcons: PropTypes.arrayOf(PropTypes.string),
    hasLinkedCall: PropTypes.bool,
    linkedCardIds: PropTypes.arrayOf(PropTypes.string),
    subtaskTotal: PropTypes.number,
    subtaskCompleted: PropTypes.number,
    subtaskStatus: PropTypes.string,
    salesOrderNo: PropTypes.string,
    referenceNo: PropTypes.string,
  }).isRequired,
  index: PropTypes.number.isRequired,
  setSelectedCard: PropTypes.func.isRequired,
  cardsById: PropTypes.object,
  isShrunk: PropTypes.bool,
  hideExtraDetails: PropTypes.bool,
  isDarkMode: PropTypes.bool,
  columnTitle: PropTypes.string,
  workflowTitle: PropTypes.string,
  laneTitle: PropTypes.string,
  fixedDimensions: PropTypes.shape({
    width: PropTypes.number.isRequired,
    height: PropTypes.number,
  }),
  isSelectedForAction: PropTypes.bool,
  onToggleSelectForAction: PropTypes.func,
  onSelectDragStart: PropTypes.func,
  onSelectDragEnter: PropTypes.func,
  isDragDisabled: PropTypes.bool,
};

export default CardItem;
