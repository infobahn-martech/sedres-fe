import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DragDropContext } from "@hello-pangea/dnd";
import { Tooltip } from "react-tooltip";
import "react-tooltip/dist/react-tooltip.css";
import { FiArrowRight, FiChevronDown, FiEyeOff, FiDownload, FiEdit3, FiFileText, FiMail, FiSend, FiUpload, FiUploadCloud } from "react-icons/fi";
import { MdCallMerge } from "react-icons/md";
import { KANBAN_DND_DISABLED, DA_DESK_BOARD_ID } from "@/shared/constants/kanbanConfig";
import ColumnHeader from "./ColumnHeader";
import SwimlaneColumnCell from "./SwimlaneColumnCell";
import LaneVisibilityCorner from "./LaneVisibilityCorner";
import {
  countCardsInColumn,
  getSwimlaneColumnCards,
  getColumnHeaderGroups,
} from "../../utils/columnHelpers";
import {
  BOARD_COLUMN_GAP_PX,
  WORKFLOW_ROW_MIN_HEIGHT,
  SWIMLANE_LABEL_COLUMN_WIDTH,
  MATRIX_ROW_MIN_HEIGHT,
  MATRIX_COLLAPSED_ROW_HEIGHT,
  getBoardGridTemplateColumns,
  getColumnTrack,
} from "../../utils/boardGridHelpers";
import useBatchMoveStore from "@/store/batchMoveStore";
import useKanbanCardViewStore from "@/store/kanbanCardViewStore";
import useExportApprovalStatusStore from "@/store/exportApprovalStatusStore";
import useSignatureCheckStore from "@/store/signatureCheckStore";
import useServiceSheetStore from "@/store/serviceSheetStore";
import useFinalInvoiceStore from "@/store/finalInvoiceStore";
import useZamilMarinePoRequestStore from "@/store/zamilMarinePoRequestStore";
import useZamilMarinePoUploadStore from "@/store/zamilMarinePoUploadStore";
import usePoshSaudiPoRequestStore from "@/store/poshSaudiPoRequestStore";
import useLamprellUaePoApprovalStore from "@/store/lamprellUaePoApprovalStore";
import useAlertReducer from "@/store/AlertReducer";
import { useHiddenLaneIds } from "@/store/kanbanLaneVisibilityStore";
import usePermissions from "@/shared/hooks/usePermissions";
import { PERMISSION_MODULES } from "@/shared/constants/permissions";
import { isApprovalRequestedColumnTitle, isSailedColumnTitle, isLntSwimlane, isSubseaSwimlane, isBgpSwimlane, isLamprellSaudiSwimlane, isPoshSaudiSwimlane, isPoPendingColumnTitle, isBgpReadyToSubmit, isAwaitingProofCard, isMcDermottWorkflow, isZamilWorkflow, isSubseaWorkflow, isColumnBeforeArchive, isLamprellUaePoReceivedColumn, isLntWorkflow, isLntReceivedFromOps, isLntSubmittedToDa, isLntInvoiceIssued, isLntReadyToSubmit, isDaSupervisorWorkflow, isMultiCardDispatchProofColumn, isUploadedToPortalColumnTitle, isDaDefaultWorkflow, isLamprellAlgihazWorkflowTitle, isDaLaneBatchSwimlane } from "../../utils/columnTitles";
import { needsExportApprovalCheck } from "../../utils/cardHelpers";
import useCardsWithSendableSo from "../../hooks/useCardsWithSendableSo";
import { sanitizeSwimlaneColorCode } from "../../../EditWorkflows/workflow.utils";
import "@/design/scss/pages/kanban-board/swimlaneBoard.scss";

const EMPTY_COLLAPSED_SET = new Set();

/* Batch action lives on the Backlog column of the SAIPEM workflow only (SNAMPROGETTI is the
   name it is being renamed from, so both are accepted while that rename lands). */
const BATCH_ACTION_WORKFLOWS = ["SAIPEM", "SNAMPROGETTI"];
const BATCH_ACTION_COLUMN = "backlog";

const isBatchWorkflow = (workflow) => {
  const workflowTitle = String(workflow?.title ?? "").trim().toUpperCase();
  return BATCH_ACTION_WORKFLOWS.some((name) => workflowTitle.includes(name));
};

/* McDermott, BGP, Zamil Crew and Lamprell Saudi DA create batches from Backlog the same way; the backend moves
   them to its next column. The SAIPEM invoice/SE steps after Backlog stay SAIPEM-only (isBatchWorkflow). */
const BATCH_CREATE_WORKFLOWS = [...BATCH_ACTION_WORKFLOWS, "MCDERMOTT", "BGP", "ZAMIL"];
const LAMPRELL_SAUDI_WORKFLOW_PATTERN = /lamprell\s*saudi/i;

/* Lamprell Algihaz creates batches from Backlog by call category (Crewing / Port Call) like SAIPEM; the backend
   moves each batch to its category column. */
const isBatchCreateWorkflow = (workflow) => {
  const workflowTitle = String(workflow?.title ?? "").trim().toUpperCase();
  return (
    BATCH_CREATE_WORKFLOWS.some((name) => workflowTitle.includes(name)) ||
    LAMPRELL_SAUDI_WORKFLOW_PATTERN.test(workflowTitle) ||
    isLamprellAlgihazWorkflowTitle(workflowTitle)
  );
};

const isBacklogColumn = (column) =>
  String(column?.title ?? "").trim().toLowerCase() === BATCH_ACTION_COLUMN;

/* Zamil Marine creates no batches from Backlog, so its Backlog column header carries no batch icon. */
const NO_BATCH_ACTION_WORKFLOW_PATTERN = /zamil.*marine/i;

/* Batches are created on the DA board only; Operations boards show no batch icon in Backlog. */
const hasBatchAction = (boardId, workflow, ...columns) =>
  String(boardId ?? "") === DA_DESK_BOARD_ID &&
  isBatchCreateWorkflow(workflow) &&
  !NO_BATCH_ACTION_WORKFLOW_PATTERN.test(workflow?.title ?? "") &&
  columns.some(isBacklogColumn);

/* Invoice actions on SAIPEM column headers, shown only while a card in that column is ticked:
   "Upload Invoice" on "SE Received", "Merge Invoice" on "AR Invoices Issued", and on "Consolidated"
   "Create Submission Documents", which then opens the Final Submission Email. */
const SE_RECEIVED_COLUMN_PATTERN = /^se\s+received$/i;
const AR_INVOICES_ISSUED_COLUMN_PATTERN = /^ar\s+invoices?\s+issued$/i;
const CONSOLIDATED_COLUMN_PATTERN = /^consolidated\b/i;

/* McDermott DA: "Upload Invoice" on "Issue AR Invoice" for the cards the user ticks (no auto-tick),
   "Upload POs" on "Requested PO" for the cards the user ticks, "Upload SRF" on "Submitted to DA" for the
   cards the user ticks, and "Send Invoice" on "PO Received", shown only while exactly one card there is
   ticked (the invoice email goes per card). */
const ISSUE_AR_INVOICE_COLUMN_PATTERN = /^issue\s+ar\s+invoices?$/i;
const REQUESTED_PO_COLUMN_PATTERN = /^requested\s+po$/i;
const POSH_REQUESTED_PO_COLUMN_PATTERN = /^requested\b.*\bpo$/i;
const PO_RECEIVED_COLUMN_PATTERN =/^po\s+received$/i;
const SUBMITTED_TO_DA_COLUMN_PATTERN = /^submitted to da$/i;

/* L&T DA: "Convert to AR Invoice" takes the same bulk invoice upload as McDermott's "Issue AR Invoice",
   for the cards the user ticks. */
const CONVERT_TO_AR_INVOICE_COLUMN_PATTERN = /^convert\s+to\s+ar\s+invoices?$/i;
const READY_FOR_POSTING_IN_SAP_COLUMN_PATTERN = /^ready\s+(to|for)\s+post(ing)?\s+in\s+sap$/i;

/* L&T DA: "Ready for Dispatch" downloads the ticked cards' invoice PDF and XML files as a zip. */
const READY_FOR_SUBMISSION_COLUMN_PATTERN = /^(ready\s+for\s+submission|submit\s+invoice)$/i;
const READY_FOR_DISPATCH_COLUMN_PATTERN = /^ready\s+for\s+dispatch$/i;

/* L&T DA: "To be Uploaded to the Portal" shows "Move the Cards", which moves the ticked cards to the next
   column (Uploaded to Portal). */
const TO_BE_UPLOADED_TO_PORTAL_COLUMN_PATTERN = /^to\s+be\s+uploaded\s+to\s+(the\s+)?portal$/i;

/* DA: "Uploaded to Portal" shows "Upload Dispatch Proof" only while exactly one card there is ticked, and the
   board page keeps that column to a single ticked card (see isUploadedToPortalColumnTitle). L&T is the
   exception: it keeps multi-select and uploads for all ticked cards. */

/* L&T DA: "SCC Received" shows "Upload SCC Documents" for the cards the user ticks (signed SOs, SCCs and the
   approval email in one bulk upload), which then opens the SCC review. */
const SCC_RECEIVED_COLUMN_PATTERN = /^scc\s+received$/i;

/* L&T DA: "SO sent for SCC" shows "Send for SCC Approval" for the cards the user ticks; it opens the SCC
   approval email draft, and sending moves the cards to "SCC received". */
const SO_SENT_FOR_SCC_COLUMN_PATTERN = /^so\s+sent\s+for\s+scc$/i;

/* Zamil Marine DA has no batches: "Send for PO Request" on "Request for PO" sends one request for
   every card the user ticks. */
const ZAMIL_MARINE_WORKFLOW_PATTERN = /zamil.*marine/i;
const REQUEST_FOR_PO_COLUMN_PATTERN = /^request[^a-z]*for[^a-z]*po$/i;

/* "Upload PO" on "PO Requested" takes the PO for every card the user ticks. */
const PO_REQUESTED_COLUMN_PATTERN = /^po[^a-z]*requested$/i;

/* "Upload SAP Invoices" on "PO Received / Submitted to DA" takes the SAP invoices for every card the user ticks. */
const PO_RECEIVED_SUBMITTED_TO_DA_COLUMN_PATTERN = /^po\W*rec(ei|ie)ved(\W+submitted\W*to\W*da)?$/i;
const isZamilMarineWorkflow = (workflow) => ZAMIL_MARINE_WORKFLOW_PATTERN.test(workflow?.title ?? "");

/* Lamprell UAE Operations has no batches: "Request for PO" on "Send for PO Approval" opens the same PO request
   email draft as Zamil Marine for every card the user ticks. */
const LAMPRELL_UAE_WORKFLOW_PATTERN = /lamprell\s*uae/i;
const SEND_FOR_PO_APPROVAL_COLUMN_PATTERN = /^send\s+for\s+po\s+approval$/i;

/* Lamprell Algihaz has no batches after "To be sent for SO Approval": "Send for PO Request" on "SO Approval Received"
   opens the same PO request email draft as Zamil Marine, and "Upload PO" on "Requested for PO" takes one PO for
   every ticked card; the backend moves the cards on in both. */
const SO_APPROVAL_RECEIVED_COLUMN_PATTERN = /^so\s+approval\s+received$/i;
const REQUESTED_FOR_PO_COLUMN_PATTERN = /^requested[^a-z]*for[^a-z]*po$/i;

const getInvoiceAction = (workflow, column) => {
  const title = String(column?.title ?? "").trim();
  if (isLamprellAlgihazWorkflowTitle(workflow?.title)) {
    if (SO_APPROVAL_RECEIVED_COLUMN_PATTERN.test(title)) return "requestZamilMarinePo";
    if (REQUESTED_FOR_PO_COLUMN_PATTERN.test(title)) return "uploadZamilMarinePo";
    /* "Upload Invoices" on "PO Received": the same bulk AR invoice upload and review as the other workflows. */
    if (PO_RECEIVED_COLUMN_PATTERN.test(title)) return "issueArInvoice";
    /* "Create documents" on "AR Invoice Issued": the submission documents zip is downloaded and the backend moves the cards on. */
    if (AR_INVOICES_ISSUED_COLUMN_PATTERN.test(title)) return "createSubmissionDocuments";
  }
  if (LAMPRELL_UAE_WORKFLOW_PATTERN.test(workflow?.title ?? "") && SEND_FOR_PO_APPROVAL_COLUMN_PATTERN.test(title)) {
    return "requestLamprellUaePo";
  }
  /* Lamprell UAE: "Download Invoices" on "To be Uploaded to the Portal" downloads the ticked cards' invoice files
     as a zip, then moves them to "Uploaded to the Portal" (da/portal_files does not move them for this workflow).
     "Uploaded to the Portal" itself keeps the one-card dispatch proof upload. */
  if (LAMPRELL_UAE_WORKFLOW_PATTERN.test(workflow?.title ?? "") && TO_BE_UPLOADED_TO_PORTAL_COLUMN_PATTERN.test(title)) {
    return "downloadAndMoveInvoices";
  }
  /* "Upload PO" on Lamprell UAE's "PO Received / Submitted to DA" takes the client's reply for every card the
     user ticks; confirming the review moves them to the DA board. */
  if (isLamprellUaePoReceivedColumn(workflow?.title, title)) {
    return "uploadLamprellUaePo";
  }
  if (ZAMIL_MARINE_WORKFLOW_PATTERN.test(workflow?.title ?? "") && PO_REQUESTED_COLUMN_PATTERN.test(title)) {
    return "uploadZamilMarinePo";
  }
  if (isZamilMarineWorkflow(workflow) && PO_RECEIVED_SUBMITTED_TO_DA_COLUMN_PATTERN.test(title)) {
    return "issueArInvoice";
  }
  if (ZAMIL_MARINE_WORKFLOW_PATTERN.test(workflow?.title ?? "") && REQUEST_FOR_PO_COLUMN_PATTERN.test(title)) {
    return "requestZamilMarinePo";
  }
  if (isMcDermottWorkflow(workflow)) {
    if (ISSUE_AR_INVOICE_COLUMN_PATTERN.test(title)) return "issueArInvoice";
    if (REQUESTED_PO_COLUMN_PATTERN.test(title)) return "uploadPos";
    if (PO_RECEIVED_COLUMN_PATTERN.test(title)) return "sendInvoice";
    if (SUBMITTED_TO_DA_COLUMN_PATTERN.test(title)) return "uploadSrf";
    return null;
  }
  if (ISSUE_AR_INVOICE_COLUMN_PATTERN.test(title)) return "issueArInvoice";
  /* L&T DA "Received from Ops": the bulk SAP invoice upload, with L&T's own upload and review store. */
  if (isLntReceivedFromOps(workflow?.title, title)) return "issueArInvoice";
  if (isLntSubmittedToDa(workflow?.title, title)) return "checkSignatures";
  if (isLntInvoiceIssued(workflow?.title, title)) return "downloadPortalFiles";
  if (SCC_RECEIVED_COLUMN_PATTERN.test(title)) return "uploadSccDocuments";
  /* Zamil Crew uploads from each batch header (BatchGroup), so its column header has no upload button. */
  if (CONVERT_TO_AR_INVOICE_COLUMN_PATTERN.test(title)) return isZamilWorkflow(workflow) ? null : "issueArInvoice";
  if (READY_FOR_DISPATCH_COLUMN_PATTERN.test(title)) return "downloadInvoices";
  if (TO_BE_UPLOADED_TO_PORTAL_COLUMN_PATTERN.test(title)) return "moveCards";
  if (isUploadedToPortalColumnTitle(title) || isLntReadyToSubmit(workflow?.title, title) || isBgpReadyToSubmit(workflow?.title, title)) return "uploadDispatchProof";
  if (SO_SENT_FOR_SCC_COLUMN_PATTERN.test(title)) return "sendSccApproval";
  /* POSH DA has no batches: "Request PO" on "AR Invoices Issued" sends the PO request for the one ticked
     card (the backend takes one card at a time). */
  if (POSH_WORKFLOW_PATTERN.test(workflow?.title ?? "")) {
    if (AR_INVOICES_ISSUED_COLUMN_PATTERN.test(title)) return "requestPo";
    /* POSH names the PO column "Requested/ Awaiting for PO"; it uploads one PO for one ticked card. */
    if (POSH_REQUESTED_PO_COLUMN_PATTERN.test(title)) return "uploadPos";
    if (PO_RECEIVED_COLUMN_PATTERN.test(title)) return "sendInvoice";
  }
  /* Subsea 7 DA and the DA Default workflow upload the SAP invoices for the cards the user ticks on "Ready to post in SAP". */
  if ((isSubseaWorkflow(workflow) || isDaDefaultWorkflow(workflow)) && READY_FOR_POSTING_IN_SAP_COLUMN_PATTERN.test(title)) return "issueArInvoice";
  /* Subsea 7 DA sends the final invoice for the one ticked card from "AR Invoices Issued". */
  if (isSubseaWorkflow(workflow) && AR_INVOICES_ISSUED_COLUMN_PATTERN.test(title)) return "sendInvoice";
  /* Zamil Crew and Zamil Marine DA send the final invoice for the one ticked card from "AR Invoice Issued". */
  if (isZamilWorkflow(workflow) && AR_INVOICES_ISSUED_COLUMN_PATTERN.test(title)) return "sendInvoice";
  /* Default DA checks the invoice pages of the one ticked card on "AR Invoice Issued". */
  if (isDaDefaultWorkflow(workflow) && AR_INVOICES_ISSUED_COLUMN_PATTERN.test(title)) return "checkInvoice";
  /* Default DA submits the one ticked card's final invoice from "Ready for Submission": by email (second button)
     or through the portal (main button, which takes the dispatch proof). */
  if (isDaDefaultWorkflow(workflow) && READY_FOR_SUBMISSION_COLUMN_PATTERN.test(title)) return "submitViaPortal";
  if (!isBatchWorkflow(workflow)) {
    return AR_INVOICES_ISSUED_COLUMN_PATTERN.test(title) ? "enterServiceSheetNo" : null;
  }
  if (SE_RECEIVED_COLUMN_PATTERN.test(title)) return "upload";
  if (AR_INVOICES_ISSUED_COLUMN_PATTERN.test(title)) return "merge";
  if (CONSOLIDATED_COLUMN_PATTERN.test(title)) return "submission";
  return null;
};

const POSH_WORKFLOW_PATTERN = /posh/i;
/* POSH, BGP, Subsea 7, Lamprell Saudi and the DA Default workflow name the "Issue AR Invoice" column action "Upload SAP Invoices". */
const SAP_INVOICES_LABEL_WORKFLOW_PATTERN = /posh|bgp|subsea|lamprell\s*(saudi|uae)|zamil.*marine|default.*\bda\b|\bda\b.*default/i;
const ISSUE_AR_INVOICE_SAP_LABEL = "Upload SAP Invoices";

const INVOICE_ACTION_BUTTONS = {
  upload: { label: "Upload Invoice", icon: <FiUploadCloud size={16} aria-hidden /> },
  issueArInvoice: { label: "Upload Invoices", icon: <FiUploadCloud size={16} aria-hidden /> },
  uploadPos: { label: "Upload POs", icon: <FiUploadCloud size={16} aria-hidden /> },
  uploadSccDocuments: { label: "Upload SCC Documents", icon: <FiUploadCloud size={16} aria-hidden /> },
  uploadApprovedSccDocuments: { label: "Upload SCC Documents", icon: <FiUploadCloud size={16} aria-hidden /> },
  uploadSrf: { label: "Upload SRF", icon: <FiUploadCloud size={16} aria-hidden /> },
  sendInvoice: { label: "Send Invoice", icon: <FiSend size={16} aria-hidden /> },
  sendSccApproval: { label: "Send for SCC Approval", icon: <FiSend size={16} aria-hidden /> },
  sendSccForApproval: { label: "Send SCC for approval", icon: <FiSend size={16} aria-hidden /> },
  downloadInvoices: { label: "Download Invoices", icon: <FiDownload size={16} aria-hidden /> },
  downloadPortalFiles: { label: "Download portal files", icon: <FiDownload size={16} aria-hidden /> },
  downloadAndMoveInvoices: { label: "Download Invoices", icon: <FiDownload size={16} aria-hidden /> },
  uploadDispatchProof: { label: "Upload Dispatch Proof", icon: <FiUpload size={16} aria-hidden /> },
  moveCards: { label: "Move the Cards", icon: <FiArrowRight size={16} aria-hidden /> },
  requestPo: { label: "Request PO", icon: <FiSend size={16} aria-hidden /> },
  requestPoshSaudiPo: { label: "Request PO", icon: <FiSend size={16} aria-hidden /> },
  requestZamilMarinePo: { label: "Send for PO Request", icon: <FiSend size={16} aria-hidden /> },
  requestLamprellUaePo: { label: "Request for PO", icon: <FiSend size={16} aria-hidden /> },
  uploadZamilMarinePo: { label: "Upload PO", icon: <FiUploadCloud size={16} aria-hidden /> },
  createSubmissionDocuments: { label: "Create documents", icon: <FiDownload size={16} aria-hidden /> },
  uploadLamprellUaePo: { label: "Upload PO", icon: <FiUploadCloud size={16} aria-hidden /> },
  enterServiceSheetNo: { label: "Enter Service Sheet No", icon: <FiFileText size={16} aria-hidden /> },
  checkSignatures: { label: "Check Signatures", icon: <FiEdit3 size={16} aria-hidden /> },
  checkInvoice: { label: "Arrange invoice pages", icon: <FiFileText size={16} aria-hidden /> },
  submitViaPortal: { label: "Submit via Portal", icon: <FiUploadCloud size={16} aria-hidden /> },
  submitViaEmail: { label: "Submit via Email", icon: <FiMail size={16} aria-hidden /> },
  merge: { label: "Merge Invoice", icon: <MdCallMerge size={16} aria-hidden /> },
  prepareSubmission: { label: "Create Submission Documents", icon: <FiDownload size={16} aria-hidden /> },
  sendSubmission: { label: "Send For Final Submission", icon: <FiSend size={16} aria-hidden /> },
};

export default function WorkflowColumns({
  boardId,
  workflow,
  collapsedColumns,
  maxColumnHeights,
  onDragEnd,
  onSelectCard,
  cardsById,
  onColumnHeaderClick,
  onColumnBatchAction,
  onBatchSendSeRequest,
  onBatchUploadSeApproval,
  onBatchUploadInvoice,
  onBatchRequestPo,
  onColumnRequestPo,
  onColumnUploadInvoice,
  onColumnUploadPos,
  onUploadSrf,
  onUploadSccDocuments,
  onColumnSendInvoice,
  onColumnSendSccApproval,
  onColumnSubmitByEmail,
  onColumnMergeInvoice,
  onColumnDownloadInvoices,
  onColumnMoveCards,
  onUploadDispatchProof,
  onColumnPrepareSubmission,
  onColumnSendSubmission,
  onContextMenu,
  onHeightChange,
  isDarkMode,
  layoutView,
  selectedActionCardIds,
  onToggleCardSelect,
  onCardSelectDragStart,
  onCardSelectDragEnter,
}) {
  const collapsedColumnIds = collapsedColumns[workflow.id] ?? EMPTY_COLLAPSED_SET;
  const maxHeight = Math.max(maxColumnHeights[workflow.id] || 0, WORKFLOW_ROW_MIN_HEIGHT);

  const swimlaneOrder = useMemo(
    () => (workflow.swimlaneOrder?.length ? workflow.swimlaneOrder : ["lane-default"]),
    [workflow.swimlaneOrder]
  );

  const shouldShowSwimlaneTitle = swimlaneOrder.length > 1;

  /* "Send SCC for approval" stays disabled until every Marine and Husbandry line item of each ticked L&T card
     in "Sailed" is verified. */
  const sccTickedCards = useMemo(() => {
    const lntLanes = swimlaneOrder.filter((laneId) => isLntSwimlane(workflow.swimlanes?.[laneId]));
    const sailedColKeys = (workflow.columnOrder ?? []).filter((colKey) =>
      isSailedColumnTitle(workflow.columns?.[colKey]?.title)
    );
    return lntLanes
      .flatMap((laneId) => sailedColKeys.flatMap((colKey) => getSwimlaneColumnCards(workflow, laneId, colKey)))
      .filter((card) => selectedActionCardIds?.includes(card.id))
      .map((card) => ({ callId: card.callId ?? cardsById?.[card.id]?.callId, cardId: card.id }))
      .filter((card) => card.callId);
  }, [workflow, swimlaneOrder, selectedActionCardIds, cardsById]);
  const sendableSoByCardId = useCardsWithSendableSo(sccTickedCards, sccTickedCards.length > 0);

  /* Swimlanes start closed: track the lanes the user has opened, so lanes that arrive later
     (board reload, new swimlane) are closed by default too. */
  const [expandedLaneIds, setExpandedLaneIds] = useState(() => new Set());
  const toggleLane = (laneId) =>
    setExpandedLaneIds((prev) => {
      const next = new Set(prev);
      if (next.has(laneId)) next.delete(laneId);
      else next.add(laneId);
      return next;
    });
  const expandLane = (laneId) =>
    setExpandedLaneIds((prev) => (prev.has(laneId) ? prev : new Set(prev).add(laneId)));

  /* Client label stage summary: scroll the board so the lane's cell for that stage sits just right
     of the sticky label. Row children are [label cell, ...one cell per columnOrder entry]. */
  const scrollToLaneCell = (event, colIndex) => {
    const container = scrollContainerRef.current;
    const row = event.currentTarget.closest(".kanban-swimlane__columns");
    const label = row?.children[0];
    const cell = row?.children[colIndex + 1];
    if (!container || !label || !cell) return;
    const delta = cell.getBoundingClientRect().left - label.getBoundingClientRect().right - 8;
    container.scrollBy({ left: delta, behavior: "smooth" });
  };

  /* Manage Clients: hidden rows (presentation only, independent of expanded/collapsed). */
  const { hiddenLaneIds, setHiddenLaneIds } = useHiddenLaneIds(boardId, workflow.id);
  const hiddenLaneSet = useMemo(() => new Set(hiddenLaneIds), [hiddenLaneIds]);
  const boardLanes = swimlaneOrder.map((laneId) => workflow.swimlanes?.[laneId]).filter(Boolean);
  const hiddenLanes = boardLanes
    .filter((lane) => hiddenLaneSet.has(String(lane.id)))
    .map((lane) => ({ id: String(lane.id), title: lane.title }));
  const visibleLaneCount = boardLanes.length - hiddenLanes.length;
  /* Stored ids of lanes that no longer exist are dropped on the next change. */
  const hideLane = (lane) => setHiddenLaneIds([...hiddenLanes.map((item) => item.id), String(lane.id)]);
  const showLane = (laneId) =>
    setHiddenLaneIds(hiddenLanes.map((item) => item.id).filter((id) => id !== laneId));
  const showAllLanes = () => setHiddenLaneIds([]);

  /* Client / cell card counts follow the same permission that lets the cells render cards. */
  const { hasModule } = usePermissions();
  const canViewCards = hasModule(PERMISSION_MODULES.KANBAN_CARD);

  /* Lane titles mirror the board name bar's on-screen box, so they stay centered under the board
     name however the board is scrolled (whichever ancestor does the scrolling). */
  const scrollContainerRef = useRef(null);
  const boardRef = useRef(null);
  /* Card view level (sidebar 1/2/3/4) drives column/card widths; levels 2–4 are the dense board. */
  const cardViewLevel = useKanbanCardViewStore((state) => state.level);

  /* Keep the horizontal scroll position proportional when the level changes column widths, so
     the user stays over roughly the same columns instead of the board jumping. */
  const hScrollRatioRef = useRef(0);
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return undefined;
    const record = () => {
      const max = container.scrollWidth - container.clientWidth;
      hScrollRatioRef.current = max > 0 ? container.scrollLeft / max : 0;
    };
    container.addEventListener("scroll", record, { passive: true });
    return () => container.removeEventListener("scroll", record);
  }, [layoutView]);
  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const max = container.scrollWidth - container.clientWidth;
    if (max > 0) container.scrollLeft = Math.round(hScrollRatioRef.current * max);
  }, [cardViewLevel]);

  /* Horizontal scrollbar pinned to the bottom of the screen: the board's own scrollbar sits under
     its tallest column, so it is hidden and mirrored by a sticky proxy bar below the board. When
     the page is shorter than the screen, the last workflow is stretched so the bar lands at the
     bottom of the page instead of right under the cards. */
  const hScrollbarRef = useRef(null);
  const hScrollbarInnerRef = useRef(null);
  useEffect(() => {
    const container = scrollContainerRef.current;
    const bar = hScrollbarRef.current;
    const inner = hScrollbarInnerRef.current;
    if (!container || !bar || !inner) return undefined;
    const scroller = container.closest(".page-cont-wrp");
    const accordion = container.closest(".kanban-accordion");

    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        inner.style.width = `${container.scrollWidth}px`;
        bar.style.display = container.scrollWidth > container.clientWidth + 1 ? "" : "none";
        if (bar.scrollLeft !== container.scrollLeft) bar.scrollLeft = container.scrollLeft;

        if (scroller && accordion && !accordion.nextElementSibling) {
          const slack = scroller.clientHeight - scroller.scrollHeight;
          const current = parseFloat(container.style.minHeight) || 0;
          if (slack > 0 || current > 0) {
            const next = Math.max(0, container.offsetHeight + slack);
            if (Math.abs(next - current) >= 1) container.style.minHeight = next > 0 ? `${next}px` : "";
          }
        } else if (container.style.minHeight) {
          container.style.minHeight = "";
        }
      });
    };
    const fromContainer = () => {
      if (bar.scrollLeft !== container.scrollLeft) bar.scrollLeft = container.scrollLeft;
    };
    const fromBar = () => {
      if (container.scrollLeft !== bar.scrollLeft) container.scrollLeft = bar.scrollLeft;
    };

    measure();
    container.addEventListener("scroll", fromContainer, { passive: true });
    bar.addEventListener("scroll", fromBar, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    if (boardRef.current) observer.observe(boardRef.current);
    if (scroller) observer.observe(scroller);
    // Other workflows expanding/collapsing change how much room is left for this one.
    if (accordion?.parentElement) observer.observe(accordion.parentElement);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      container.removeEventListener("scroll", fromContainer);
      bar.removeEventListener("scroll", fromBar);
      window.removeEventListener("resize", measure);
      container.style.minHeight = "";
    };
  }, [layoutView]);

  /* Sticky column headers: the board container only scrolls horizontally (the page owns the
     vertical scroll), which traps `position: sticky` inside it. So push the header row down by
     however far the container has slid under the sticky board name bar (clamped to the board
     content, so the transform never grows the container's scroll area). */
  const headerRowRef = useRef(null);
  useEffect(() => {
    const container = scrollContainerRef.current;
    const board = boardRef.current;
    const headerRow = headerRowRef.current;
    const header = container?.closest(".kanban-accordion")?.querySelector(".kanban-accordion-header");
    if (!container || !board || !headerRow || !header) return undefined;

    let applied = 0;
    const sync = () => {
      const pinLine = header.getBoundingClientRect().bottom;
      // Where the row sits with CSS sticky alone (our own transform taken out).
      const naturalTop = headerRow.getBoundingClientRect().top - applied;
      const maxOffset = board.getBoundingClientRect().bottom - naturalTop - headerRow.offsetHeight;
      const offset = Math.round(Math.max(0, Math.min(pinLine - naturalTop, maxOffset)));
      if (offset === applied) return;
      applied = offset;
      headerRow.style.transform = offset > 0 ? `translateY(${offset}px)` : "";
    };

    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(board);
    observer.observe(header);
    window.addEventListener("scroll", sync, { capture: true, passive: true });
    window.addEventListener("resize", sync);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", sync, { capture: true });
      window.removeEventListener("resize", sync);
      headerRow.style.transform = "";
    };
  }, [layoutView]);

  /* Cards of the batch board's first lane, with any card a batch has moved drawn in its new
     column instead. */
  const columnByCardId = useBatchMoveStore((state) => state.columnByCardId);
  const batchByCardId = useBatchMoveStore((state) => state.batchByCardId);
  const batchIdByNumber = useBatchMoveStore((state) => state.batchIdByNumber);
  const ownBatchByNumber = useBatchMoveStore((state) => state.ownBatchByNumber);
  const submissionIdByCardId = useBatchMoveStore((state) => state.submissionIdByCardId);

  const loadExportApprovalStatuses = useExportApprovalStatusStore((state) => state.loadStatuses);

  /* get_full_board leaves is_export_approval_card out for some Backlog cards, and sends true for
     non-Export calls too, so those cards' export approval state is read from the call detail
     (re-read on every board load). */
  useEffect(() => {
    if (!isBatchCreateWorkflow(workflow)) return;
    const callIds = workflow.columnOrder
      .filter((colKey) => isBacklogColumn(workflow.columns[colKey]))
      .flatMap((colKey) => swimlaneOrder.flatMap((laneId) => getSwimlaneColumnCards(workflow, laneId, colKey)))
      .filter((card) => card?.callId && needsExportApprovalCheck(card))
      .map((card) => card.callId);
    if (callIds.length) loadExportApprovalStatuses([...new Set(callIds)]);
  }, [workflow, swimlaneOrder, loadExportApprovalStatuses]);

  const openSignatureCheckModal = useSignatureCheckStore((state) => state.openSignatureCheckModal);
  const openServiceSheetModal = useServiceSheetStore((state) => state.openServiceSheetModal);
  const openFinalInvoiceModal = useFinalInvoiceStore((state) => state.openFinalInvoiceModal);

  const handleCheckInvoice = async ([card]) => {
    const errorMessage = await openFinalInvoiceModal({ call_id: Number(card.callId), card_id: Number(card.id) });
    if (errorMessage) useAlertReducer.getState().error(errorMessage);
  };
  const openZamilMarinePoRequestModal = useZamilMarinePoRequestStore((state) => state.openPoRequestEmailModal);

  const openZamilMarinePoUploadModal = useZamilMarinePoUploadStore((state) => state.openPoUploadModal);

  const openLamprellUaePoUploadModal = useLamprellUaePoApprovalStore((state) => state.openPoUploadModal);

  const handleLamprellUaePoUpload = (cards) => {
    const { ok, message } = openLamprellUaePoUploadModal(cards);
    if (!ok) useAlertReducer.getState().error(message);
  };

  const handleZamilMarinePoUpload = (cards) => {
    const { ok, message } = openZamilMarinePoUploadModal(cards);
    if (!ok) useAlertReducer.getState().error(message);
  };

  const handleZamilMarinePoRequest = async (cards) => {
    const { ok, message } = await openZamilMarinePoRequestModal(cards);
    if (!ok) useAlertReducer.getState().error(message);
  };

  const openPoshSaudiPoRequestModal = usePoshSaudiPoRequestStore((state) => state.openPoRequestEmailModal);

  const handlePoshSaudiPoRequest = async (cards) => {
    const { ok, message } = await openPoshSaudiPoRequestModal(cards);
    if (!ok) useAlertReducer.getState().error(message);
  };

  const batchLaneCardsByColumn = useMemo(() => {
    if (!isBatchCreateWorkflow(workflow)) return null;
    const laneId = swimlaneOrder[0];
    const byColumn = {};
    const relocated = [];

    workflow.columnOrder.forEach((colKey) => {
      byColumn[colKey] = [];
      getSwimlaneColumnCards(workflow, laneId, colKey).forEach((card) => {
        const target = columnByCardId[card.id];
        if (target && target !== colKey) relocated.push({ card, target });
        else byColumn[colKey].push(card);
      });
    });

    relocated.forEach(({ card, target }) => byColumn[target]?.push(card));
    return byColumn;
  }, [workflow, swimlaneOrder, columnByCardId]);

  /* Cards of one lane's cell, as drawn on the board (batch moves applied). */
  const getLaneColumnCards = (laneId, colKey) =>
    batchLaneCardsByColumn && laneId === swimlaneOrder[0]
      ? batchLaneCardsByColumn[colKey]
      : getSwimlaneColumnCards(workflow, laneId, colKey);

  /* Cards of a column across every lane, as drawn on the board (batch moves applied). */
  const getColumnCards = (colKey) =>
    swimlaneOrder.flatMap((laneId) =>
      batchLaneCardsByColumn && laneId === swimlaneOrder[0]
        ? batchLaneCardsByColumn[colKey] ?? []
        : getSwimlaneColumnCards(workflow, laneId, colKey)
    );

  /* A column whose cards carry a batch renders them as groups (loose cards first, headerless). */
  const getBatchesForColumn = (colKey, laneId) => {
    const cards =
      batchLaneCardsByColumn && laneId === swimlaneOrder[0]
        ? batchLaneCardsByColumn[colKey]
        : getSwimlaneColumnCards(workflow, laneId, colKey);
    if (!cards?.length) return undefined;

    const loose = [];
    const byNumber = new Map();
    cards.forEach((card) => {
      const batchNumber = batchByCardId[card.id];
      if (!batchNumber) {
        loose.push(card);
        return;
      }
      if (!byNumber.has(batchNumber)) byNumber.set(batchNumber, []);
      byNumber.get(batchNumber).push(card);
    });
    if (byNumber.size === 0) return undefined;

    const batches = [];
    if (loose.length > 0) {
      batches.push({
        id: `${laneId}-${colKey}-loose`,
        title: "",
        isUngrouped: true,
        cards: loose,
      });
    }
    /* Newest batch (highest backend batch id) first; batches without an id keep their order. */
    const batchEntries = [...byNumber.entries()].sort(
      ([numberA], [numberB]) => (Number(batchIdByNumber[numberB]) || 0) - (Number(batchIdByNumber[numberA]) || 0)
    );
    batchEntries.forEach(([batchNumber, batchCards]) => {
      batches.push({
        id: `${laneId}-${colKey}-${batchNumber}`,
        title: batchNumber,
        cards: batchCards,
        ownBatch: ownBatchByNumber[batchNumber] ?? null,
      });
    });
    return batches;
  };

  const getColumnCount = (colKey) => {
    if (batchLaneCardsByColumn) return batchLaneCardsByColumn[colKey]?.length ?? 0;
    return countCardsInColumn(workflow, colKey);
  };

  /* Outer board grid: one track per column, collapsed columns get a fixed narrow track
     (see getColumnWidth / getBoardGridTemplateColumns) */
  const boardGridTemplateColumns = useMemo(
    () =>
      getBoardGridTemplateColumns(
        workflow.columns,
        workflow.columnOrder,
        collapsedColumnIds,
        layoutView,
        cardViewLevel
      ),
    [workflow.columns, workflow.columnOrder, collapsedColumnIds, layoutView, cardViewLevel]
  );

  const headerGroups = useMemo(
    () => getColumnHeaderGroups(workflow),
    [workflow.columns, workflow.columnOrder]
  );

  /* Multi-swimlane workflows render as a Client × Stage matrix: a sticky label column is prepended
     to the same stage tracks, on the header row and on every lane row, so they stay aligned. */
  const isMatrixLayout = shouldShowSwimlaneTitle;

  const boardRowGridStyle = useMemo(
    () => ({
      display: "grid",
      gridTemplateColumns: isMatrixLayout
        ? `${SWIMLANE_LABEL_COLUMN_WIDTH}px ${boardGridTemplateColumns}`
        : boardGridTemplateColumns,
      gap: `${BOARD_COLUMN_GAP_PX}px`,
      width: "max-content",
      minWidth: "100%",
      alignItems: "stretch",
    }),
    [boardGridTemplateColumns, isMatrixLayout]
  );

  return (
    <>
    <div
      ref={scrollContainerRef}
      className={`kanban-container kanban-container--board-hscroll ${layoutView === "normal" ? "kanban-normal-layout" : ""}`}
      key={layoutView}
    >
      <DragDropContext onDragEnd={KANBAN_DND_DISABLED ? () => {} : onDragEnd}>
        <div
          ref={boardRef}
          className={`kanban-board kanban-board--swimlanes kanban-board--level-${cardViewLevel} ${cardViewLevel >= 2 ? "kanban-board--dense" : ""} ${!shouldShowSwimlaneTitle ? "kanban-board--single-swimlane" : ""} ${isMatrixLayout ? "kanban-board--matrix" : ""}`}
        >
          {/* --- Column headers (workflow stages): same grid tracks as swimlane rows below --- */}
          <div ref={headerRowRef} className="kanban-board__header-row" style={boardRowGridStyle}>
            {isMatrixLayout && (
              <div className="kanban-board__corner-cell">
                <LaneVisibilityCorner
                  visibleCount={visibleLaneCount}
                  totalCount={boardLanes.length}
                  hiddenLanes={hiddenLanes}
                  onShowLane={showLane}
                  onShowAll={showAllLanes}
                />
              </div>
            )}
            {headerGroups.map((group) => {
              const firstColumn = workflow.columns[group.colKeys[0]];
              const isGrouped = group.colKeys.length > 1;
              const displayColumn = isGrouped
                ? {
                    id: `group-${firstColumn.parentColumnId}`,
                    title: firstColumn.parentTitle || firstColumn.title,
                    color: firstColumn.color,
                    wipLimit: null,
                  }
                : firstColumn;

              const isCollapsed = !isGrouped && collapsedColumnIds.has(firstColumn.id);
              const cardCount = group.colKeys.reduce(
                (sum, k) => sum + getColumnCount(k),
                0
              );
              const wipDisplay = String(cardCount);
              /* Operator board, ticked cards of the L&T swimlane only (the other clients' lanes keep their own
                 handling): "Sailed" shows "Send SCC for approval", "Approval Requested" shows
                 "Upload SCC Documents" for the approved SCCs. */
              const lntLaneIds = swimlaneOrder.filter((laneId) => isLntSwimlane(workflow.swimlanes?.[laneId]));
              /* DA Supervisor "Received from Ops": only the L&T swimlane's ticks count for L&T's SAP invoice upload. */
              const isLntUploadColumn = !isGrouped && isLntReceivedFromOps(workflow?.title, firstColumn?.title);
              /* DA Supervisor "Invoice Issued": "Download portal files" counts only the L&T swimlane's ticks too. */
              const isLntDownloadColumn =
                !isGrouped && isDaSupervisorWorkflow(workflow?.title) && isLntInvoiceIssued(workflow?.title, firstColumn?.title);
              /* DA Supervisor "PO Pending": the POSH Saudi swimlane's ticked cards take the bulk "Upload POs". */
              const isPoshSaudiPoColumn =
                !isGrouped && isDaSupervisorWorkflow(workflow?.title) && isPoPendingColumnTitle(firstColumn?.title);
              /* The same columns' Subsea 7 swimlane has its own actions (Subsea 7 DA): "Received from Ops" uploads
                 the SAP invoices through its own review, "Invoice Issued" sends the final invoice for one card. */
              const subseaLaneIds =
                isLntUploadColumn || isLntDownloadColumn
                  ? swimlaneOrder.filter((laneId) => isSubseaSwimlane(workflow.swimlanes?.[laneId]))
                  : [];
              /* DA Supervisor "Ready to Submit": the portal submission proof upload counts only the L&T swimlane's ticks. */
              const isLntSubmitColumn =
                !isGrouped && isDaSupervisorWorkflow(workflow?.title) && isLntReadyToSubmit(workflow?.title, firstColumn?.title);
              let lntLaneAction = null;
              if (!isGrouped && lntLaneIds.length > 0) {
                if (isSailedColumnTitle(firstColumn.title)) lntLaneAction = "sendSccForApproval";
                else if (isApprovalRequestedColumnTitle(firstColumn.title)) lntLaneAction = "uploadApprovedSccDocuments";
              }
              let invoiceAction = null;
              if (lntLaneAction) invoiceAction = lntLaneAction;
              else if (!isGrouped) invoiceAction = getInvoiceAction(workflow, firstColumn);
              const actionSourceCards = lntLaneAction || isLntUploadColumn || isLntDownloadColumn || isLntSubmitColumn
                ? lntLaneIds.flatMap((laneId) => getSwimlaneColumnCards(workflow, laneId, group.colKeys[0]))
                : invoiceAction
                  ? getColumnCards(group.colKeys[0])
                  : [];
              /* BGP "Ready to Submit": the dispatch proof upload takes only the ticked cards already sent (Awaiting proof). */
              const isBgpReadyToSubmitColumn = !isGrouped && isBgpReadyToSubmit(workflow?.title, firstColumn?.title);
              const lntTickedCards = actionSourceCards.filter(
                (card) =>
                  selectedActionCardIds?.includes(card.id) && (!isBgpReadyToSubmitColumn || isAwaitingProofCard(card))
              );
              const subseaTickedCards = subseaLaneIds
                .flatMap((laneId) => getSwimlaneColumnCards(workflow, laneId, group.colKeys[0]))
                .filter((card) => selectedActionCardIds?.includes(card.id));
              /* The BGP swimlane of "Received from Ops" uploads the SAP invoices through its own review; its
                 "Ready to Submit" uploads the dispatch proofs of the ticked Awaiting proof cards (Lamprell Saudi's lane too). */
              const bgpLaneIds = isLntUploadColumn || isLntSubmitColumn
                ? swimlaneOrder.filter(
                    (laneId) =>
                      isBgpSwimlane(workflow.swimlanes?.[laneId]) ||
                      (isLntSubmitColumn && isLamprellSaudiSwimlane(workflow.swimlanes?.[laneId]))
                  )
                : [];
              const bgpTickedLanes = bgpLaneIds
                .map((laneId) => ({
                  laneId,
                  cards: getSwimlaneColumnCards(workflow, laneId, group.colKeys[0]).filter(
                    (card) => selectedActionCardIds?.includes(card.id) && (!isLntSubmitColumn || isAwaitingProofCard(card))
                  ),
                }))
                .filter((lane) => lane.cards.length > 0);
              const bgpTickedCards = bgpTickedLanes.flatMap((lane) => lane.cards);
              /* The Lamprell Saudi swimlane of "Received from Ops" uploads the SAP invoices through its own review. */
              const lamprellSaudiTickedLanes = (isLntUploadColumn ? swimlaneOrder : [])
                .filter((laneId) => isLamprellSaudiSwimlane(workflow.swimlanes?.[laneId]))
                .map((laneId) => ({
                  laneId,
                  cards: getSwimlaneColumnCards(workflow, laneId, group.colKeys[0]).filter((card) =>
                    selectedActionCardIds?.includes(card.id)
                  ),
                }))
                .filter((lane) => lane.cards.length > 0);
              const lamprellSaudiTickedCards = lamprellSaudiTickedLanes.flatMap((lane) => lane.cards);
              /* So does the POSH Saudi swimlane; its "Invoice Issued" requests the PO for one card. */
              const poshSaudiTickedLanes = (isLntUploadColumn || isLntDownloadColumn || isPoshSaudiPoColumn ? swimlaneOrder : [])
                .filter((laneId) => isPoshSaudiSwimlane(workflow.swimlanes?.[laneId]))
                .map((laneId) => ({
                  laneId,
                  cards: getSwimlaneColumnCards(workflow, laneId, group.colKeys[0]).filter((card) =>
                    selectedActionCardIds?.includes(card.id)
                  ),
                }))
                .filter((lane) => lane.cards.length > 0);
              const poshSaudiTickedCards = poshSaudiTickedLanes.flatMap((lane) => lane.cards);
              /* Ticked L&T cards keep the L&T upload; otherwise the ticked Subsea 7 cards take it, then the BGP ones, then
                 Lamprell Saudi's, then POSH Saudi's. */
              const isSubseaLaneAction = lntTickedCards.length === 0 && subseaTickedCards.length > 0;
              const isSubseaUpload = isSubseaLaneAction && isLntUploadColumn;
              const isBgpUpload = lntTickedCards.length === 0 && subseaTickedCards.length === 0 && bgpTickedCards.length > 0;
              const isLamprellSaudiUpload =
                lntTickedCards.length === 0 && subseaTickedCards.length === 0 && bgpTickedCards.length === 0 &&
                lamprellSaudiTickedCards.length > 0;
              const isPoshSaudiLaneAction =
                lntTickedCards.length === 0 && subseaTickedCards.length === 0 && bgpTickedCards.length === 0 &&
                lamprellSaudiTickedCards.length === 0 && poshSaudiTickedCards.length > 0;
              const isPoshSaudiUpload = isPoshSaudiLaneAction && isLntUploadColumn;
              const invoiceCards = isPoshSaudiLaneAction
                ? poshSaudiTickedCards
                : isLamprellSaudiUpload
                ? lamprellSaudiTickedCards
                : isBgpUpload ? bgpTickedCards : isSubseaLaneAction ? subseaTickedCards : lntTickedCards;
              if (isSubseaLaneAction && isLntDownloadColumn) invoiceAction = "sendInvoice";
              if (isPoshSaudiLaneAction && isLntDownloadColumn) invoiceAction = "requestPoshSaudiPo";
              if (isPoshSaudiLaneAction && isPoshSaudiPoColumn) invoiceAction = "uploadPos";
              /* "Consolidated": ticked cards whose submission documents are not created yet get "Create
                 Submission Documents"; creating them opens the Final Submission Email. Ticked cards that
                 already have a submission get "Send For Final Submission", which reopens that email: it is
                 the main button when every ticked card has one, and the second button in a mixed selection. */
              const isSubmissionColumn = invoiceAction === "submission";
              const submissionCreateCards = isSubmissionColumn
                ? invoiceCards.filter((card) => submissionIdByCardId[String(card.id)] == null)
                : [];
              const submissionSendCards = isSubmissionColumn
                ? invoiceCards.filter((card) => submissionIdByCardId[String(card.id)] != null)
                : [];
              const isCreatingSubmission = submissionCreateCards.length > 0;
              let invoiceButton = invoiceAction;
              let invoiceButtonCards = invoiceCards;
              if (isSubmissionColumn) {
                invoiceButton = isCreatingSubmission ? "prepareSubmission" : "sendSubmission";
                invoiceButtonCards = isCreatingSubmission ? submissionCreateCards : submissionSendCards;
              }
              let sendSubmissionAction;
              if (isCreatingSubmission && submissionSendCards.length > 0) {
                sendSubmissionAction = {
                  ...INVOICE_ACTION_BUTTONS.sendSubmission,
                  onClick: () => onColumnSendSubmission?.(submissionSendCards),
                };
              }
              if (invoiceAction === "submitViaPortal") {
                sendSubmissionAction = {
                  ...INVOICE_ACTION_BUTTONS.submitViaEmail,
                  onClick: () => onColumnSendInvoice?.(invoiceCards[0], { isFinalInvoice: true }),
                };
              }
              /* Zamil Crew sends the final invoice for one or several ticked cards, one email after the other. */
              const isZamilCrewColumn = isZamilWorkflow(workflow) && !isZamilMarineWorkflow(workflow);
              const hasInvoiceButton =
                (invoiceAction === "sendInvoice" && !isZamilCrewColumn) ||
                invoiceAction === "requestPo" ||
                invoiceAction === "requestPoshSaudiPo" ||
                invoiceAction === "checkInvoice" ||
                invoiceAction === "submitViaPortal" ||
                (invoiceAction === "uploadDispatchProof" && !isLntWorkflow(workflow) && !isLntSubmitColumn && !isBgpReadyToSubmitColumn && !isMultiCardDispatchProofColumn(workflow, firstColumn?.title))
                  ? invoiceCards.length === 1 : invoiceButtonCards.length > 0;
              const invoiceActionHandlers = {
                upload: onColumnUploadInvoice,
                issueArInvoice: (cards) =>
                  onColumnUploadInvoice?.(cards, {
                    workflowId: workflow.workflow_id ?? workflow.id,
                    isZamilCrew: isZamilWorkflow(workflow) && !isZamilMarineWorkflow(workflow),
                    isZamilMarine: isZamilMarineWorkflow(workflow),
                    isLnt: isLntUploadColumn && !isSubseaUpload && !isBgpUpload && !isLamprellSaudiUpload && !isPoshSaudiUpload,
                    isSubsea7: isSubseaUpload,
                    isBgp: isBgpUpload,
                    isLamprellSaudi: isLamprellSaudiUpload,
                    isPoshSaudi: isPoshSaudiUpload,
                    swimlaneId: isBgpUpload
                      ? bgpTickedLanes[0].laneId
                      : isLamprellSaudiUpload
                        ? lamprellSaudiTickedLanes[0].laneId
                        : isPoshSaudiUpload
                          ? poshSaudiTickedLanes[0].laneId
                          : null,
                  }),
                uploadPos: (cards) =>
                  onColumnUploadPos?.(cards, { workflowId: workflow.workflow_id ?? workflow.id }),
                uploadSrf: (cards) =>
                  onUploadSrf?.(cards, { workflowId: workflow.workflow_id ?? workflow.id }),
                uploadSccDocuments: (cards) =>
                  onUploadSccDocuments?.(cards, { workflowId: workflow.workflow_id ?? workflow.id }),
                uploadApprovedSccDocuments: (cards) =>
                  onUploadSccDocuments?.(cards, { workflowId: workflow.workflow_id ?? workflow.id, isApprovedScc: true }),
                sendInvoice: ([card, ...queuedCards]) => onColumnSendInvoice?.(card, {
                    isFinalInvoice: isSubseaWorkflow(workflow) || isSubseaLaneAction,
                    chooseInvoices: isSubseaWorkflow(workflow) || isSubseaLaneAction,
                    isZamilCrew: isZamilCrewColumn,
                    isZamilMarine: isZamilMarineWorkflow(workflow),
                    queuedCards: isZamilCrewColumn ? queuedCards : [],
                  }),
                sendSccApproval: onColumnSendSccApproval,
                sendSccForApproval: onColumnSendSccApproval,
                requestPo: onColumnRequestPo,
                requestPoshSaudiPo: handlePoshSaudiPoRequest,
                requestZamilMarinePo: handleZamilMarinePoRequest,
                requestLamprellUaePo: handleZamilMarinePoRequest,
                uploadZamilMarinePo: handleZamilMarinePoUpload,
                uploadLamprellUaePo: handleLamprellUaePoUpload,
                merge: onColumnMergeInvoice,
                downloadInvoices: onColumnDownloadInvoices,
                downloadPortalFiles: onColumnDownloadInvoices,
                downloadAndMoveInvoices: (cards) => onColumnDownloadInvoices?.(cards, { moveAfterDownload: true }),
                uploadDispatchProof: onUploadDispatchProof,
                moveCards: onColumnMoveCards,
                checkInvoice: handleCheckInvoice,
                submitViaPortal: onUploadDispatchProof,
                checkSignatures: (cards) =>
                  openSignatureCheckModal(
                    cards
                      .filter((card) => card.callId)
                      .map((card) => ({ call_id: Number(card.callId), card_id: Number(card.id) }))
                  ),
                enterServiceSheetNo: (cards) =>
                  openServiceSheetModal(
                    cards
                      .filter((card) => card.callId)
                      .map((card) => ({
                        call_id: Number(card.callId),
                        card_id: Number(card.id),
                        sales_orders: card.raw?.sales_orders?.length
                          ? card.raw.sales_orders
                          : card.salesOrderNo
                            ? [{ sales_order_no: card.salesOrderNo, invoice_no: null }]
                            : [],
                      }))
                  ),
                prepareSubmission: onColumnPrepareSubmission,
                createSubmissionDocuments: (cards) => onColumnPrepareSubmission?.(cards, { openEmail: false }),
                sendSubmission: onColumnSendSubmission,
              };

              /* DA board "DA" workflow: BGP and Lamprell Saudi are swimlanes there, and only their ticked Backlog cards
                 make a batch. One batch is one client, so ticks in both lanes batch the first lane only. */
              const isLaneBatchBacklog =
                !isGrouped &&
                isDaSupervisorWorkflow(workflow?.title) &&
                isBacklogColumn(firstColumn);
              const laneBatchCards = isLaneBatchBacklog
                ? swimlaneOrder
                    .filter((laneId) => isDaLaneBatchSwimlane(workflow.swimlanes?.[laneId]))
                    .map((laneId) =>
                      getSwimlaneColumnCards(workflow, laneId, group.colKeys[0]).filter((card) =>
                        selectedActionCardIds?.includes(card.id)
                      )
                    )
                    .find((cards) => cards.length > 0) ?? []
                : [];

              /* Only Backlog's ticks: other columns keep cards ticked too. The batch icon shows only with a tick. */
              const batchCards = isLaneBatchBacklog
                ? laneBatchCards
                : hasBatchAction(boardId, workflow, displayColumn, firstColumn)
                ? group.colKeys.flatMap(getColumnCards).filter((card) => selectedActionCardIds?.includes(card.id))
                : [];

              return (
                <div
                  key={group.key}
                  className={`kanban-board__header-slot ${isCollapsed ? "kanban-board__header-slot--collapsed" : ""}`}
                  style={isGrouped ? { gridColumn: `span ${group.colKeys.length}` } : undefined}
                >
                  <ColumnHeader
                    column={displayColumn}
                    wipDisplay={wipDisplay}
                    isCollapsed={isCollapsed}
                    onHeaderClick={
                      isGrouped ? undefined : () => onColumnHeaderClick(workflow.id, firstColumn.id)
                    }
                    isDarkMode={isDarkMode}
                    actionLabel={
                      hasInvoiceButton
                        ? invoiceButton === "issueArInvoice" && (isBgpUpload || isLamprellSaudiUpload || isPoshSaudiUpload || SAP_INVOICES_LABEL_WORKFLOW_PATTERN.test(workflow?.title ?? ""))
                          ? ISSUE_AR_INVOICE_SAP_LABEL
                          : INVOICE_ACTION_BUTTONS[invoiceButton].label
                        : "Batch"
                    }
                    actionIcon={hasInvoiceButton ? INVOICE_ACTION_BUTTONS[invoiceButton].icon : undefined}
                    secondaryAction={hasInvoiceButton ? sendSubmissionAction : undefined}
                    actionDisabled={
                      hasInvoiceButton &&
                      invoiceButton === "sendSccForApproval" &&
                      invoiceButtonCards.some((card) => sendableSoByCardId[String(card.id)] !== true)
                    }
                    onActionClick={
                      hasInvoiceButton
                        ? () => invoiceActionHandlers[invoiceButton]?.(invoiceButtonCards)
                        : batchCards.length > 0
                        ? () =>
                            onColumnBatchAction({
                              cardIds: batchCards.map((card) => card.id),
                              nextColumnKey:
                                workflow.columnOrder[
                                  workflow.columnOrder.indexOf(group.colKeys[0]) + 1
                                ] ?? null,
                              /* Local batch moves are only drawn on single-client workflows, so this one reloads. */
                              reloadBoard: isLaneBatchBacklog,
                            })
                        : undefined
                    }
                  />
                  {isGrouped && (
                    <div
                      className="kanban-board__header-subrow"
                      style={{
                        display: "grid",
                        gridTemplateColumns: group.colKeys
                          .map((k) =>
                            getColumnTrack(workflow.columns[k], collapsedColumnIds, layoutView, cardViewLevel)
                          )
                          .join(" "),
                        gap: `${BOARD_COLUMN_GAP_PX}px`,
                      }}
                    >
                      {group.colKeys.map((colKey) => {
                        const child = workflow.columns[colKey];
                        const childIsCollapsed = collapsedColumnIds.has(child.id);
                        return (
                          <ColumnHeader
                            key={child.id}
                            column={child}
                            wipDisplay={String(getColumnCount(colKey))}
                            isCollapsed={childIsCollapsed}
                            onHeaderClick={() => onColumnHeaderClick(workflow.id, child.id)}
                            isDarkMode={isDarkMode}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {isMatrixLayout && visibleLaneCount === 0 && (
            <div className="kanban-matrix-all-hidden">
              All clients are hidden.{" "}
              <button type="button" className="kanban-matrix-all-hidden__action" onClick={showAllLanes}>
                Show all clients
              </button>
            </div>
          )}

          {/* --- Swimlane rows: each lane is a full-width band; one droppable cell per column --- */}
          {swimlaneOrder.map((laneId) => {
            const lane = workflow.swimlanes?.[laneId];
            if (!lane) return null;
            /* Hidden from Manage Clients: the row is not drawn; its cards are untouched. */
            if (isMatrixLayout && hiddenLaneSet.has(String(lane.id))) return null;

            /* Only real (non-default) swimlane colors get the colored title band — see workflow-swimlane-label-cell / board-minimap-lane-label for the same convention */
            const laneColorHex = sanitizeSwimlaneColorCode(lane.color);
            const hasLaneColor = Boolean(laneColorHex) && laneColorHex !== "#ffffff";
            const isLaneCollapsed = shouldShowSwimlaneTitle && !expandedLaneIds.has(laneId);

            /* Cards per cell exactly as drawn (same source as the cells below), for the counts. */
            const laneCardsByColumn = Object.fromEntries(
              workflow.columnOrder.map((colKey) => [colKey, getLaneColumnCards(laneId, colKey) ?? []])
            );
            const laneCardCount = Object.values(laneCardsByColumn).reduce((sum, cards) => sum + cards.length, 0);
            const laneUsersTooltipId = lane.users?.length ? `lane-users-${workflow.id}-${laneId}` : undefined;

            return (
              <section
                className={`kanban-swimlane ${!shouldShowSwimlaneTitle ? "kanban-swimlane--single" : ""} ${
                  isLaneCollapsed ? "kanban-swimlane--collapsed" : ""
                }`}
                key={laneId}
                aria-label={lane.title}
                style={
                  !shouldShowSwimlaneTitle && hasLaneColor
                    ? { borderLeft: `3px solid ${laneColorHex}` }
                    : undefined
                }
              >
                {/* Same gridTemplateColumns as header row — keeps headers and cells aligned */}
                <div className="kanban-swimlane__columns" style={boardRowGridStyle}>
                  {isMatrixLayout && (
                    /* Sticky client column: the lane title doubles as the expand/collapse toggle. */
                    <div
                      className="kanban-swimlane__label-cell"
                      style={hasLaneColor ? { "--lane-color": laneColorHex } : undefined}
                    >
                      <button
                        type="button"
                        className={`kanban-swimlane__title ${hasLaneColor ? "kanban-swimlane__title--colored" : ""}`}
                        onClick={() => toggleLane(laneId)}
                        aria-expanded={!isLaneCollapsed}
                        data-tooltip-id={laneUsersTooltipId}
                        /* The users tooltip replaces the native one, which would overlap it. */
                        title={
                          laneUsersTooltipId
                            ? undefined
                            : canViewCards
                            ? `${lane.title} · ${laneCardCount} card${laneCardCount === 1 ? "" : "s"}`
                            : lane.title
                        }
                      >
                        <span className="kanban-swimlane__title-text">{lane.title}</span>
                        <span className="kanban-swimlane__title-meta">
                          {canViewCards && (
                            <span
                              className={`kanban-swimlane__count ${laneCardCount === 0 ? "kanban-swimlane__count--zero" : ""}`}
                            >
                              {laneCardCount}
                            </span>
                          )}
                          <FiChevronDown className="kanban-swimlane__title-icon" aria-hidden="true" />
                        </span>
                      </button>
                      {/* On <body>: the sticky label cell's stacking context would keep it under the pinned scrollbar. */}
                      {laneUsersTooltipId &&
                        createPortal(
                          <Tooltip
                            id={laneUsersTooltipId}
                            place="right"
                            positionStrategy="fixed"
                            className="kanban-swimlane__users-tooltip"
                            opacity={1}
                            delayShow={300}
                            offset={10}
                            noArrow
                            clickable
                          >
                            <div className="kanban-swimlane__users-head">
                              <span>{lane.title}</span>
                              <span className="kanban-swimlane__users-count">{lane.users.length}</span>
                            </div>
                            <ul>
                              {lane.users.map((user) => {
                                const name = String(user.name || user.email || "").trim();
                                const initials = name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("");
                                return (
                                  <li key={user.user_id}>
                                    <span className="kanban-swimlane__users-avatar" aria-hidden="true">
                                      {initials.toUpperCase()}
                                    </span>
                                    <span>{name}</span>
                                  </li>
                                );
                              })}
                            </ul>
                          </Tooltip>,
                          document.body
                        )}
                      {/* Expanded row: every stage listed vertically with this client's card count; click scrolls to the stage. */}
                      {!isLaneCollapsed && canViewCards && (
                        <ul className="kanban-swimlane__summary">
                          {workflow.columnOrder.map((colKey, colIndex) => {
                            const count = laneCardsByColumn[colKey].length;
                            const column = workflow.columns[colKey];
                            return (
                              <li key={colKey}>
                                <button
                                  type="button"
                                  className={`kanban-swimlane__summary-item ${count === 0 ? "kanban-swimlane__summary-item--empty" : ""}`}
                                  onClick={(event) => scrollToLaneCell(event, colIndex)}
                                  title={`${count} card${count === 1 ? "" : "s"} in ${column.title}`}
                                  style={column.color ? { "--stage-color": column.color } : undefined}
                                >
                                  <span className="kanban-swimlane__summary-dot" aria-hidden="true" />
                                  <span className="kanban-swimlane__summary-label">{column.title}</span>
                                  <span className="kanban-swimlane__summary-count">{count}</span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {/* Hover / focus action on the client label: hides the whole row. */}
                      <button
                        type="button"
                        className="kanban-swimlane__hide"
                        onClick={() => hideLane(lane)}
                        aria-label={`Hide ${lane.title}`}
                        title={`Hide ${lane.title}`}
                      >
                        <FiEyeOff size={13} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                  {workflow.columnOrder.map((colKey) => {
                    const column = workflow.columns[colKey];
                    const cards = laneCardsByColumn[colKey];
                    const isCollapsed = collapsedColumnIds.has(column.id);
                    /* DA board: get_full_board da_lane_columns lists the columns this lane's flow uses
                       (da_flow_step); the rest are greyed out. Lanes missing from the map stay as-is. */
                    const laneFlowColumns = workflow.daLaneColumns?.[laneId];
                    const isOutOfFlow = Boolean(laneFlowColumns) && !laneFlowColumns.has(String(colKey));

                    /* Collapsed client row: compact cells with a count per populated cell (cards are
                       not rendered); clicking a populated cell expands the row. */
                    if (isMatrixLayout && isLaneCollapsed) {
                      const cellCount = canViewCards ? cards.length : 0;
                      const expandLabel = `${cellCount} card${cellCount === 1 ? "" : "s"} in ${column.title} — expand ${lane.title}`;
                      return (
                        <div
                          key={`${laneId}-${column.id}`}
                          className={`kanban-matrix-collapsed-cell ${cellCount > 0 ? "kanban-matrix-collapsed-cell--populated" : ""} ${isOutOfFlow ? "kanban-matrix-collapsed-cell--out-of-flow" : ""}`}
                          style={{ minHeight: `${MATRIX_COLLAPSED_ROW_HEIGHT}px`, "--stage-color": column.color }}
                          {...(cellCount > 0
                            ? {
                                role: "button",
                                tabIndex: 0,
                                title: expandLabel,
                                "aria-label": expandLabel,
                                onClick: () => expandLane(laneId),
                                onKeyDown: (event) => {
                                  if (event.key === "Enter" || event.key === " ") {
                                    event.preventDefault();
                                    expandLane(laneId);
                                  }
                                },
                              }
                            : {})}
                        >
                          {cellCount > 0 && <span className="kanban-matrix-count">{cellCount}</span>}
                        </div>
                      );
                    }

                    return (
                      <SwimlaneColumnCell
                        key={`${laneId}-${column.id}`}
                        laneId={laneId}
                        laneTitle={lane.title}
                        column={column}
                        cards={cards}
                        setSelectedCard={onSelectCard}
                        cardsById={cardsById}
                        isCollapsed={isCollapsed}
                        isOutOfFlow={isOutOfFlow}
                        onContextMenu={onContextMenu}
                        columnHeight={isMatrixLayout ? MATRIX_ROW_MIN_HEIGHT : maxHeight}
                        onHeightChange={onHeightChange}
                        isDarkMode={isDarkMode}
                        layoutView={layoutView}
                        workflowTitle={workflow.title}
                        selectedActionCardIds={selectedActionCardIds}
                        onBatchSendSeRequest={onBatchSendSeRequest}
                        onBatchUploadSeApproval={onBatchUploadSeApproval}
                        onBatchUploadInvoice={onBatchUploadInvoice}
                        onBatchIssueArInvoice={(cards) =>
                          onColumnUploadInvoice?.(cards, {
                            workflowId: workflow.workflow_id ?? workflow.id,
                            isZamilCrew: isZamilWorkflow(workflow) && !isZamilMarineWorkflow(workflow),
                            isZamilMarine: isZamilMarineWorkflow(workflow),
                          })
                        }
                        onBatchRequestPo={onBatchRequestPo}
                        onBatchUploadPos={(cards) =>
                          onColumnUploadPos?.(cards, { workflowId: workflow.workflow_id ?? workflow.id })
                        }
                        onBatchSubmitByEmail={onColumnSubmitByEmail}
                        hideCardSelect={isColumnBeforeArchive(workflow, colKey)}
                        onToggleCardSelect={onToggleCardSelect}
                        onCardSelectDragStart={onCardSelectDragStart}
                        onCardSelectDragEnter={onCardSelectDragEnter}
                        batches={getBatchesForColumn(colKey, laneId)}
                      />
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </DragDropContext>
    </div>
    <div ref={hScrollbarRef} className="kanban-board-hscrollbar" aria-hidden="true">
      <div ref={hScrollbarInnerRef} className="kanban-board-hscrollbar__track" />
    </div>
    </>
  );
}
