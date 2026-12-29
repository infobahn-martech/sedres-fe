import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useLayoutView } from "../../../shared/context/LayoutViewContext";
import { getBoardPageBackgroundStyle } from "../../../shared/utils/dashboardBackground";
import Workspaces from "../../Workspaces";
import useSyncKanbanSidebarWorkflows from "../../../shared/hooks/useSyncKanbanSidebarWorkflows";
import useKanbanAddCardFromSidebar from "../../../shared/hooks/useKanbanAddCardFromSidebar";
import { getAddModeCardFormWorkflow } from "../../../shared/helpers/kanbanSidebarWorkflow";
import KanbanBoardContent from "../components/board/KanbanBoardContent";
import CardForm from "../components/cards/components/shared/CardForm";
import { CardMenuContext } from "../components/cards/components/shared/cardMenuContext";
import StatusConfirmationModal from "../../../components/StatusConfirmationModal";
import confirmTickIcon from "../../../assets/images/toast-success.svg";
import SeCreationEmailModal from "../components/board/SeCreationEmailModal";
import SccSalesOrderPickerModal from "../components/board/SccSalesOrderPickerModal";
import SubseaInvoicePickerModal from "../components/board/SubseaInvoicePickerModal";
import useSubseaFinalInvoiceStore from "@/store/subseaFinalInvoiceStore";
import SeApprovalUploadModal from "../components/board/SeApprovalUploadModal";
import SeReviewMoveModal from "../components/board/SeReviewMoveModal";
import ArInvoiceReviewModal from "../components/board/ArInvoiceReviewModal";
import LntArInvoiceReviewModal from "../components/board/LntArInvoiceReviewModal";
import SignatureCheckModal from "../components/board/SignatureCheckModal";
import PoReviewModal from "../components/board/PoReviewModal";
import LamprellUaePoReviewModal from "../components/board/LamprellUaePoReviewModal";
import ServiceSheetModal from "../components/board/ServiceSheetModal";
import FinalInvoiceModal from "../components/board/FinalInvoiceModal";
import SccReviewModal from "../components/board/SccReviewModal";
import { isDaSupervisorWorkflow, isLamprellAlgihazDispatchProofColumn, isLntInvoiceIssued, isLntReadyToSubmit, isBgpReadyToSubmit, isLntWorkflow, isSubseaSwimlane, isPoshSaudiSwimlane, isMultiCardDispatchProofColumn, isPoshOneCardColumn, isUploadedToPortalColumnTitle } from "../utils/columnTitles";
import ContextMenu from "../components/menus/ContextMenu";
import AccordionMenu from "../components/menus/AccordionMenu";
import useKanbanBoardState from "../hooks/useKanbanBoardState";
import useWorkflowExpansion from "../hooks/useWorkflowExpansion";
import useWorkflowPinning from "../hooks/useWorkflowPinning";
import useColumnHeights from "../hooks/useColumnHeights";
import useKanbanDnD from "../hooks/useKanbanDnD";
import useKanbanRoleAccess from "../hooks/useKanbanRoleAccess";
import useKanbanMarqueeSelect from "../hooks/useKanbanMarqueeSelect";
import usePermissions from "../../../shared/hooks/usePermissions";
import { PERMISSION_MODULES, PERMISSION_SUBMODULES, PERMISSION_ACTIONS } from "../../../shared/constants/permissions";
import { createNewCardDraft } from "../utils/cardHelpers";
import { findWorkflowByCardId } from "../utils/boardHelpers";
import { resolveCardFormVariant } from "../../../shared/helpers/cardFormVariant";
import { getFirstUserRoleId } from "../../../shared/helpers/groUserRoles";
import useAuthReducer from "../../../store/AuthReducer";
import workflowService from "../../../services/workflowService";
import daService from "../../../services/daService";
import zamilCrewService from "../../../services/zamilCrewService";
import zamilMarineArInvoiceService from "../../../services/zamilMarineArInvoiceService";
import { notify } from "../../../components/Toaster";
import { downloadFile } from "../../../shared/utils/utils";
import { compressPdfFiles } from "../../../shared/utils/compressPdf";
import { useThemeStore } from "../../../store/themeStore";
import useKanbanCardSelectionStore from "../../../store/kanbanCardSelectionStore";
import useBatchMoveStore from "../../../store/batchMoveStore";
import useArInvoiceReviewStore from "../../../store/arInvoiceReviewStore";
import useZamilMarineArInvoiceStore from "../../../store/zamilMarineArInvoiceStore";
import useZamilCrewArInvoiceStore from "../../../store/zamilCrewArInvoiceStore";
import useLntArInvoiceStore from "../../../store/lntArInvoiceStore";
import lntArInvoiceService from "../../../services/lntArInvoiceService";
import useSubsea7ArInvoiceStore from "../../../store/subsea7ArInvoiceStore";
import subsea7ArInvoiceService from "../../../services/subsea7ArInvoiceService";
import useBgpArInvoiceStore from "../../../store/bgpArInvoiceStore";
import bgpArInvoiceService from "../../../services/bgpArInvoiceService";
import useLamprellSaudiArInvoiceStore from "../../../store/lamprellSaudiArInvoiceStore";
import lamprellSaudiArInvoiceService from "../../../services/lamprellSaudiArInvoiceService";
import usePoshSaudiArInvoiceStore from "../../../store/poshSaudiArInvoiceStore";
import poshSaudiArInvoiceService from "../../../services/poshSaudiArInvoiceService";
import useZamilMarinePoRequestStore from "../../../store/zamilMarinePoRequestStore";
import usePoshSaudiPoRequestStore from "../../../store/poshSaudiPoRequestStore";
import useZamilMarinePoUploadStore from "../../../store/zamilMarinePoUploadStore";
import useLamprellAlgihazSoApprovalStore from "../../../store/lamprellAlgihazSoApprovalStore";
import useZamilCrewFinalInvoiceStore from "../../../store/zamilCrewFinalInvoiceStore";
import useZamilMarineFinalInvoiceStore from "../../../store/zamilMarineFinalInvoiceStore";
import usePoReviewStore from "../../../store/poReviewStore";
import useSccReviewStore from "../../../store/sccReviewStore";
import useKanbanCardViewStore from "../../../store/kanbanCardViewStore";
import { Tooltip } from "react-tooltip";
import { MINIMAL_CARD_TOOLTIP_ID } from "../utils/cardDisplayHelpers";
import "../../../design/scss/pages/kanban-board/marquee-select.scss";

/* "SE Received" bulk invoice upload: PDFs only. da/upload_ar_invoices takes max_files_per_request
   (20) files per call, so larger uploads are sent in chunks of that size, one after another. */
const AR_INVOICE_FIELD_NAME = "invoices";
const AR_INVOICE_FILES_PER_REQUEST = 20;
/* How many unmatched file names the warning lists before summarising the rest. */
const AR_INVOICE_NOT_PLACED_PREVIEW = 5;
const arInvoiceUploadFields = [
  {
    name: AR_INVOICE_FIELD_NAME,
    accept: ".pdf",
    formatsHint: "PDF",
    multiple: true,
  },
];
/* Lamprell Algihaz "Upload approved SOs" on "Awaiting SO": the client-approved SOs go to da/upload_approved_so
   as approved_sos[]. */
const LAMPRELL_ALGIHAZ_APPROVED_SO_FIELD_NAME = "approved_sos";
const lamprellAlgihazApprovedSoUploadFields = [
  {
    name: LAMPRELL_ALGIHAZ_APPROVED_SO_FIELD_NAME,
    accept: ".pdf",
    formatsHint: "PDF",
    multiple: true,
  },
];
/* McDermott "Requested PO" bulk PO upload: PDFs only, sent to da/upload_pos in chunks of
   max_files_per_request (20), like the AR invoices above. */
const PO_FIELD_NAME = "pos";
const PO_FILES_PER_REQUEST = 20;
/* "Uploaded to Portal" dispatch proof upload: one file of any type (signed sheet, image, PDF, email) for the
   ticked card, sent to da/upload_dispatch_proof in chunks of max_files_per_request (20). */
const DISPATCH_PROOF_FIELD_NAME = "proofs";
const DISPATCH_PROOF_FILES_PER_REQUEST = 20;
const dispatchProofUploadFields = [
  {
    name: DISPATCH_PROOF_FIELD_NAME,
    formatsHint: "Any file type",
    multiple: false,
  },
];
/* BGP's and Lamprell Saudi's "Dispatch the Hard Copies" take any number of files of any type for the ticked cards. */
const multiDispatchProofUploadFields = [
  {
    name: DISPATCH_PROOF_FIELD_NAME,
    formatsHint: "Any file type",
    multiple: true,
  },
];
/* L&T uploads the proofs of all ticked cards at once (PDF or image) and confirms them in a review. */
const lntDispatchProofUploadFields = [
  {
    name: DISPATCH_PROOF_FIELD_NAME,
    accept: ".pdf,.jpg,.jpeg,.png",
    formatsHint: "PDF, JPG, PNG",
    multiple: true,
  },
];
/* Saves a remote file under its own name. The file host is another origin, where a plain download link
   is not honoured for a PDF (it only navigates), so the file is fetched as a blob first. While the file
   host sends no CORS header the fetch fails, and the plain link is clicked in this tab instead, so a zip
   downloads without a new tab opening and closing. */
const downloadDocument = async ({ url, name }) => {
  const fileName = name || decodeURIComponent(url.split("/").pop());
  try {
    const response = await fetch(url);
    if (response.ok) {
      downloadFile({ link: URL.createObjectURL(await response.blob()), fileName });
      return;
    }
  } catch {
    /* Falls back to the plain link below. */
  }
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

/* McDermott "Submitted to DA" SRF upload, from the workflow header: one SRF document for all the
   ticked cards. */
const SRF_FIELD_NAME = "srf";
const srfUploadFields = [
  {
    name: SRF_FIELD_NAME,
    accept: ".pdf",
    formatsHint: "PDF",
    multiple: false,
  },
];
/* L&T "SCC Received" bulk upload, from the workflow header: signed SOs and SCCs (PDF) and the approval
   email (normally one) for the ticked cards. */
const SCC_FILES_PER_REQUEST = 20;
const SCC_SIGNED_SO_FIELD_NAME = "signed_sos";
const SCC_FIELD_NAME = "sccs";
const SCC_APPROVAL_EMAIL_FIELD_NAME = "approval_email";
const sccDocumentUploadFields = [
  { name: SCC_SIGNED_SO_FIELD_NAME, label: "Signed SOs", accept: ".pdf", formatsHint: "PDF", multiple: true },
  { name: SCC_FIELD_NAME, label: "SCCs", accept: ".pdf", formatsHint: "PDF", multiple: true },
  {
    name: SCC_APPROVAL_EMAIL_FIELD_NAME,
    label: "Approval email",
    accept: ".pdf,.eml,.msg,.jpg,.jpeg,.png",
    formatsHint: "PDF, EML, MSG, JPG, PNG",
    multiple: false,
  },
];
/* Operator board L&T "Approval Requested": only the signed SCCs (one per sales order) and an optional approval email are taken. */
const approvedSccUploadFields = [
  { name: SCC_FIELD_NAME, label: "Signed SCCs", accept: ".pdf,.jpg,.jpeg,.png", formatsHint: "PDF, JPG, PNG", multiple: true, required: true },
  {
    name: SCC_APPROVAL_EMAIL_FIELD_NAME,
    label: "Approval email (optional)",
    accept: ".pdf,.eml,.msg,.jpg,.jpeg,.png",
    formatsHint: "PDF, EML, MSG, JPG, PNG",
    multiple: false,
  },
];
const ZAMIL_MARINE_PO_FIELD_NAME = "po_approval";
const zamilMarinePoUploadFields = [
  {
    name: ZAMIL_MARINE_PO_FIELD_NAME,
    accept: ".pdf,.eml,.msg,.jpg,.jpeg,.png",
    formatsHint: "PDF, EML, MSG, JPG, PNG",
    multiple: true,
  },
];
const poUploadFields = [
  {
    name: PO_FIELD_NAME,
    accept: ".pdf",
    formatsHint: "PDF",
    multiple: true,
  },
];
/* The files da/send_submission_email takes on top of the documents the draft already attaches,
   in the order the draft body lists them (the draft's merged invoices come last). The consolidated
   invoice and merged invoices are attached by the draft; a file picked on their row is sent in addition. */
const FINAL_SUBMISSION_FILE_FIELDS = [
  { name: "signed_letter", label: "Covering letter (signed and stamped)", required: true },
  { name: "consolidated_invoice", label: "Consolidated invoice (Excel)", multiple: true },
  { name: "approved_se_sheet", label: "Approved SE sheet", multiple: true },
  { name: "approved_se_copies", label: "Copies of approved SEs", multiple: true },
  { name: "merged_invoices", label: "Merged invoices", multiple: true },
];
/* The draft's attachments that belong to a field's row, by their `kind`, or by file name
   (Submission_Letter_<inv>_<id>.pdf, Consolidated_Invoice_<inv>_<id>.xlsx) for a draft without one. */
const FINAL_SUBMISSION_DRAFT_FILES = {
  signed_letter: { kind: "letter", pattern: /^submission_letter/i },
  consolidated_invoice: { kind: "consolidated", pattern: /^consolidated_invoice/i },
  approved_se_sheet: { kind: "se_sheet", pattern: /_approved_se\.[a-z]+$/i },
};

const isDraftFile = ({ kind, pattern }, attachment) =>
  attachment?.kind ? attachment.kind === kind : pattern.test(attachment?.name ?? "");

export default function KanbanBoardPage() {
  const { boardId: boardIdParam } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const selectedBoardId = useMemo(() => {
    if (boardIdParam != null && boardIdParam !== "") return boardIdParam;
    const segments = location.pathname.split("/").filter(Boolean);
    return segments[segments.length - 1] === "operator" ? "operator" : null;
  }, [boardIdParam, location.pathname]);

  const isOperatorBoard = String(selectedBoardId ?? "").toLowerCase() === "operator";
  const userProfile = useAuthReducer((state) => state.userProfile);
  const userRoleId = getFirstUserRoleId(userProfile);
  const { layoutView, setPageBackground } = useLayoutView();
  const { isDark: isDarkMode } = useThemeStore();

  const {
    workflows,
    setWorkflows,
    refetchBoard,
    refetchAfterRules,
    patchCardColor,
    patchCardTitle,
    patchCardType,
    patchCardBlocker,
    patchCardSticker,
    patchCardTag,
    boardLoading,
    boardLoadError,
    boardBackground,
    selectedCard,
    setSelectedCard,
    isAddMode,
    setIsAddMode,
    showWorkspaces,
    addTargetWorkflowId,
    setAddTargetWorkflowId,
    handleSelectCard,
    handleCloseCard,
    /* "My Cards / All Cards" per workflow header — filtered server-side via get_full_board ?scope=. */
    cardScopeByWorkflow,
    cardScopeLoadingByWorkflow,
    handleCardScopeChange,
  } = useKanbanBoardState(selectedBoardId);

  const {
    expandedWorkflows,
    collapsedColumns,
    toggleWorkflow,
    expandWorkflow,
    expandOnlyWorkflow,
    collapseWorkflow,
    collapseAllWorkflows,
    handleColumnHeaderClick,
  } = useWorkflowExpansion(workflows);

  const { pinnedWorkflows, toggleWorkflowPin } = useWorkflowPinning(
    workflows,
    setWorkflows
  );
  const { maxColumnHeights, handleColumnHeightChange } = useColumnHeights(workflows);
  const { findCardColumn, moveCardToColumn, createDragEndHandler } = useKanbanDnD(
    workflows,
    setWorkflows,
    { userProfile, refetchBoard, refetchAfterRules, boardId: selectedBoardId }
  );

  /** Flat id -> card lookup across every workflow, used to resolve linked-card navigation (see CardItem). */
  const cardsById = useMemo(
    () => Object.assign({}, ...workflows.map((wf) => wf.cards)),
    [workflows]
  );

  /* The card's three-dot menu; the static operator board has no card APIs, so no menu there. */
  const cardMenu = useMemo(
    () =>
      isOperatorBoard
        ? null
        : {
            boardId: selectedBoardId,
            onChanged: () => {
              refetchBoard({ silent: true });
              refetchAfterRules();
            },
          },
    [isOperatorBoard, selectedBoardId, refetchBoard, refetchAfterRules]
  );

  // Deep-link support: /kanban-board/:boardId?card=<id> (e.g. from Advanced
  // Search) opens that card's form once its workflows have loaded, then
  // strips the param so it doesn't reopen on a later navigation/back.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const cardId = params.get("card");
    if (!cardId) return;
    const card = cardsById[cardId];
    if (!card) return;
    handleSelectCard(card);
    params.delete("card");
    const nextSearch = params.toString();
    navigate(`${location.pathname}${nextSearch ? `?${nextSearch}` : ""}`, { replace: true });
  }, [location.search, location.pathname, cardsById, handleSelectCard, navigate]);

  useEffect(() => {
    setWorkflowFilterId(null);
  }, [selectedBoardId]);

  useKanbanRoleAccess();

  useEffect(() => {
    setPageBackground(getBoardPageBackgroundStyle(boardBackground));
    return () => setPageBackground(null);
  }, [boardBackground, setPageBackground]);

  const [contextMenu, setContextMenu] = useState(null);
  const [contextMenuColumn, setContextMenuColumn] = useState(null);
  const [contextMenuLaneId, setContextMenuLaneId] = useState(null);
  const [accordionMenu, setAccordionMenu] = useState(null);
  const [accordionMenuWorkflowId, setAccordionMenuWorkflowId] = useState(null);
  /* null = show every workflow; set from the sidebar's Select Workflow submenu to show only one. */
  const [workflowFilterId, setWorkflowFilterId] = useState(null);

  const visibleWorkflows = useMemo(
    () =>
      workflowFilterId == null
        ? workflows
        : workflows.filter((w) => String(w.id) === String(workflowFilterId)),
    [workflows, workflowFilterId]
  );

  useSyncKanbanSidebarWorkflows(workflows, selectedBoardId);

  // Card density (sidebar 1/2/3/4): restore this board's saved level; reset when leaving the board.
  const hydrateCardViewLevel = useKanbanCardViewStore((s) => s.hydrateForBoard);
  useEffect(() => {
    hydrateCardViewLevel(selectedBoardId);
    return () => hydrateCardViewLevel(null);
  }, [selectedBoardId, hydrateCardViewLevel]);
  useKanbanAddCardFromSidebar({
    setSelectedCard,
    setIsAddMode,
    setAddTargetWorkflowId,
  });

  const handleAccordionMenuClick = useCallback((event, workflowId) => {
    event.stopPropagation();
    setAccordionMenu({
      x: event.clientX,
      y: event.clientY,
    });
    setAccordionMenuWorkflowId(workflowId);
  }, []);

  const handleCloseAccordionMenu = useCallback(() => {
    setAccordionMenu(null);
    setAccordionMenuWorkflowId(null);
  }, []);

  const handleToggleWorkflow = useCallback(
    (workflowId) => {
      workflowService
        .toggleCollapseWorkflow(workflowId)
        .then(() => {
          toggleWorkflow(workflowId);
        })
        .catch((err) => {
          const msg = err?.response?.data?.message ?? err.message ?? "Could not update workflow.";
          notify(msg, "error");
        });
    },
    [toggleWorkflow]
  );

  const handleAccordionExpand = useCallback(() => {
    if (!accordionMenuWorkflowId) return;
    const workflowId = accordionMenuWorkflowId;
    workflowService
      .toggleCollapseWorkflow(workflowId)
      .then(() => {
        expandWorkflow(workflowId);
      })
      .catch((err) => {
        const msg = err?.response?.data?.message ?? err.message ?? "Could not expand workflow.";
        notify(msg, "error");
      });
  }, [accordionMenuWorkflowId, expandWorkflow]);

  const handleAccordionCollapse = useCallback(() => {
    if (!accordionMenuWorkflowId) return;
    const workflowId = accordionMenuWorkflowId;
    workflowService
      .toggleCollapseWorkflow(workflowId)
      .then(() => {
        collapseWorkflow(workflowId);
      })
      .catch((err) => {
        const msg = err?.response?.data?.message ?? err.message ?? "Could not collapse workflow.";
        notify(msg, "error");
      });
  }, [accordionMenuWorkflowId, collapseWorkflow]);

  const handleTogglePin = useCallback(() => {
    if (!accordionMenuWorkflowId) return;
    const workflowId = accordionMenuWorkflowId;
    workflowService
      .togglePinWorkflow(workflowId)
      .then(() => {
        toggleWorkflowPin(workflowId);
      })
      .catch((err) => {
        const msg = err?.response?.data?.message ?? err.message ?? "Could not update pin.";
        notify(msg, "error");
      })
      .finally(() => {
        handleCloseAccordionMenu();
      });
  }, [accordionMenuWorkflowId, toggleWorkflowPin, handleCloseAccordionMenu]);

  const handleJumpToWorkflow = useCallback(
    (workflowId) => {
      if (workflowId == null) return;
      if (workflowId === "all") {
        setWorkflowFilterId(null);
        const expandedIds = workflows
          .filter((w) => Boolean(expandedWorkflows[w.id]))
          .map((w) => w.id);
        collapseAllWorkflows();
        Promise.all(expandedIds.map((id) => workflowService.toggleCollapseWorkflow(id))).catch((err) => {
          const msg = err?.response?.data?.message ?? err.message ?? "Could not collapse workflows.";
          notify(msg, "error");
        });
        return;
      }
      setWorkflowFilterId(workflowId);
      const scrollToWorkflow = () => {
        requestAnimationFrame(() => {
          document
            .getElementById(`workflow-accordion-${workflowId}`)
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      };
      const wasExpanded = Boolean(expandedWorkflows[workflowId]);
      expandOnlyWorkflow(workflowId);
      if (wasExpanded) {
        scrollToWorkflow();
        return;
      }
      workflowService
        .toggleCollapseWorkflow(workflowId)
        .then(() => {
          scrollToWorkflow();
        })
        .catch((err) => {
          const msg = err?.response?.data?.message ?? err.message ?? "Could not expand workflow.";
          notify(msg, "error");
        });
    },
    [expandedWorkflows, expandOnlyWorkflow, collapseAllWorkflows, workflows]
  );

  useEffect(() => {
    const handleJumpToWorkflowEvent = (e) => handleJumpToWorkflow(e?.detail?.workflowId);
    window.addEventListener("kanban:jump-to-workflow", handleJumpToWorkflowEvent);
    return () => window.removeEventListener("kanban:jump-to-workflow", handleJumpToWorkflowEvent);
  }, [handleJumpToWorkflow]);

  const handleColumnContextMenu = useCallback((event, column, laneId) => {
    event.preventDefault();
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
    });
    setContextMenuColumn(column);
    setContextMenuLaneId(laneId !== undefined && laneId !== null ? String(laneId) : null);
  }, []);

  const handleCloseContextMenu = useCallback(() => {
    setContextMenu(null);
    setContextMenuColumn(null);
    setContextMenuLaneId(null);
  }, []);

  const { hasAnyPermission } = usePermissions();

  /* Board-level multi-card selection (see kanbanCardSelectionStore). Kept separate from
     `selectedCard` above, which drives the (unrelated) card-detail modal. Only ids are stored;
     full card data is resolved from this page's own `cardsById`. */
  const selectedCardIds = useKanbanCardSelectionStore((state) => state.selectedCardIds);
  const toggleCardSelectionId = useKanbanCardSelectionStore((state) => state.toggleCardId);
  const setCardSelectionId = useKanbanCardSelectionStore((state) => state.setCardSelected);
  const removeCardSelectionId = useKanbanCardSelectionStore((state) => state.removeCardId);
  const setSelectedCardIds = useKanbanCardSelectionStore((state) => state.setSelectedCardIds);

  /* Backlog column batch icon (SAIPEM board): confirm the batch built from the ticked cards. */
  const [showBatchConfirmModal, setShowBatchConfirmModal] = useState(false);
  /* Column the batch moves its cards to — the one after Backlog on the board. */
  const [selectedBatchTargetColumn, setSelectedBatchTargetColumn] = useState(null);
  /* The cards ticked in Backlog; ticks in other columns (e.g. the invoice columns) stay out. */
  const [selectedBatchCardIds, setSelectedBatchCardIds] = useState([]);
  const moveCardsToColumn = useBatchMoveStore((state) => state.moveCardsToColumn);
  const [isCreatingBatch, setIsCreatingBatch] = useState(false);
  const [shouldReloadAfterBatch, setShouldReloadAfterBatch] = useState(false);

  const handleColumnBatchAction = useCallback(
    ({ nextColumnKey, cardIds = [], reloadBoard = false }) => {
      if (cardIds.length === 0) return;
      setShouldReloadAfterBatch(reloadBoard);
      setSelectedBatchCardIds(cardIds);
      setSelectedBatchTargetColumn(nextColumnKey);
      setShowBatchConfirmModal(true);
    },
    []
  );

  const handleCloseBatchConfirm = useCallback(() => setShowBatchConfirmModal(false), []);

  /* "Send For SE creation" on a batch group header opens the email draft for that batch. */
  const [showSeRequestEmailModal, setShowSeRequestEmailModal] = useState(false);
  const [selectedSeRequestBatch, setSelectedSeRequestBatch] = useState(null);
  const [seRequestEmailDraft, setSeRequestEmailDraft] = useState(null);
  const batchIdByNumber = useBatchMoveStore((state) => state.batchIdByNumber);
  const clearCardColumns = useBatchMoveStore((state) => state.clearCardColumns);
  const clearSeTicks = useBatchMoveStore((state) => state.clearSeTicks);
  const resetCardPlacement = useBatchMoveStore((state) => state.resetCardPlacement);

  /* Unique call ids of the batch's cards. */
  const getBatchCallIds = useCallback(
    (batch) => [
      ...new Set(
        (batch?.cards || []).map((card) => card?.callId ?? cardsById[card?.id]?.callId).filter(Boolean)
      ),
    ],
    [cardsById]
  );

  /* Opens the email prefilled from the backend draft for the batch's ticked cards. */
  const handleBatchSendSeRequest = useCallback(
    async (batch) => {
      const batchId = batchIdByNumber[batch?.title];
      if (!batchId) {
        notify("Batch not found", "error");
        return;
      }
      const callIds = getBatchCallIds(batch);
      if (callIds.length === 0) {
        notify("Select at least one card to send for SE creation", "error");
        return;
      }
      let data;
      try {
        ({ data } = await daService.getSeCreationEmailDraft(batchId, callIds));
      } catch (error) {
        data = error?.response?.data;
      }
      if (data?.status !== "success" || !data?.data) {
        notify(data?.message || "Failed to load SE creation email draft", "error");
        return;
      }
      setSeRequestEmailDraft(data.data);
      setSelectedSeRequestBatch(batch);
      setShowSeRequestEmailModal(true);
    },
    [batchIdByNumber, getBatchCallIds]
  );

  const handleCloseSeRequestEmail = useCallback(() => {
    setShowSeRequestEmailModal(false);
    setSelectedSeRequestBatch(null);
    setSeRequestEmailDraft(null);
  }, []);

  /* Sends the SE creation email for the batch via da/send_se_creation_email, with the ticked cards' call ids. */
  const [isSendingSeRequestEmail, setIsSendingSeRequestEmail] = useState(false);

  const handleSendSeRequestEmail = useCallback(
    async (emailData) => {
      const batchId = seRequestEmailDraft?.batch_id ?? batchIdByNumber[selectedSeRequestBatch?.title];
      if (!batchId) {
        notify("Batch not found", "error");
        return;
      }

      const formData = new FormData();
      formData.append("batch_id", batchId);
      formData.append("to", emailData?.to ?? "");
      formData.append("cc", emailData?.cc ?? "");
      formData.append("subject", emailData?.subject ?? "");
      formData.append("body", emailData?.message ?? "");
      if (seRequestEmailDraft?.stage_document_id != null) {
        formData.append("stage_document_id", seRequestEmailDraft.stage_document_id);
      }
      const callIds = getBatchCallIds(selectedSeRequestBatch);
      if (callIds.length) {
        formData.append("call_ids", callIds.join(","));
      }
      (emailData?.attachments || []).forEach((file) => formData.append("attachments[]", file));

      setIsSendingSeRequestEmail(true);
      try {
        let data;
        try {
          ({ data } = await daService.sendSeCreationEmail(formData));
        } catch (error) {
          data = error?.response?.data;
        }
        if (data?.status !== "success") {
          notify(data?.message || "Failed to send SE creation email", "error");
          return;
        }
        notify(data.message || "Email sent successfully", "success");
        /* The backend moves the batch on; a column override left from creating it would keep drawing
           the cards in the old column, the unticked ones (returned to Backlog) included; every placement
           note is dropped so the board load decides, as after a page reload. */
        const sentCardIds = (selectedSeRequestBatch?.cards ?? []).map((card) => card.id);
        resetCardPlacement();
        /* The batch lands in "Awaiting SE" with no card ticked. */
        clearSeTicks(sentCardIds);
        handleCloseSeRequestEmail();
        refetchBoard?.();
      } finally {
        setIsSendingSeRequestEmail(false);
      }
    },
    [
      selectedSeRequestBatch,
      seRequestEmailDraft,
      batchIdByNumber,
      getBatchCallIds,
      resetCardPlacement,
      clearSeTicks,
      handleCloseSeRequestEmail,
      refetchBoard,
    ]
  );

  /* "Request PO" on a McDermott "Ready for PO Request" batch header opens the PO request email draft. */
  const [showPoRequestEmailModal, setShowPoRequestEmailModal] = useState(false);
  const [selectedPoRequestBatch, setSelectedPoRequestBatch] = useState(null);
  const [poRequestEmailDraft, setPoRequestEmailDraft] = useState(null);
  const [isSendingPoRequest, setIsSendingPoRequest] = useState(false);

  const handleBatchRequestPo = useCallback(
    async (batch) => {
      const batchId = batchIdByNumber[batch?.title];
      if (!batchId) {
        notify("Batch not found", "error");
        return;
      }
      let data;
      try {
        ({ data } = await daService.getPoRequestDraft(batchId, getBatchCallIds(batch)));
      } catch (error) {
        data = error?.response?.data;
      }
      if (data?.status !== "success" || !data?.data) {
        notify(data?.message || "Failed to load PO request email draft", "error");
        return;
      }
      setPoRequestEmailDraft(data.data);
      setSelectedPoRequestBatch(batch);
      setShowPoRequestEmailModal(true);
    },
    [batchIdByNumber, getBatchCallIds]
  );

  /* "Request PO" on the POSH "AR Invoices Issued" header: no batches, so the draft is read for the ticked
     cards' call and card ids. The cards stand in for a batch in the shared PO request modal state. */
  const handleColumnRequestPo = useCallback(async (cards) => {
    const requestCards = (cards ?? []).filter((card) => card?.callId);
    if (!requestCards.length) {
      notify("The selected cards have no call to request a PO for", "error");
      return;
    }
    let data;
    try {
      ({ data } = await daService.getPoRequestDraftByCards(
        requestCards.map((card) => card.callId),
        requestCards.map((card) => card.id)
      ));
    } catch (error) {
      data = error?.response?.data;
    }
    if (data?.status !== "success" || !data?.data) {
      notify(data?.message || "Failed to load PO request email draft", "error");
      return;
    }
    setPoRequestEmailDraft(data.data);
    setSelectedPoRequestBatch({ title: "", cards: requestCards, isCardRequest: true });
    setShowPoRequestEmailModal(true);
  }, []);

  const handleClosePoRequestEmail = useCallback(() => {
    setShowPoRequestEmailModal(false);
    setSelectedPoRequestBatch(null);
    setPoRequestEmailDraft(null);
  }, []);

  /* Zamil Marine "Send for PO Request" on "Request for PO": no batches, one request for the ticked cards.
     The modal state lives in its own store; the backend moves the cards to the next column on send. */
  const showZamilMarinePoRequestModal = useZamilMarinePoRequestStore((state) => state.showPoRequestEmailModal);
  const zamilMarinePoRequestCards = useZamilMarinePoRequestStore((state) => state.selectedPoRequestCards);
  const zamilMarinePoRequestDraft = useZamilMarinePoRequestStore((state) => state.poRequestEmailDraft);
  const isSendingZamilMarinePoRequest = useZamilMarinePoRequestStore((state) => state.isPoRequestSending);
  const closeZamilMarinePoRequestModal = useZamilMarinePoRequestStore((state) => state.closePoRequestEmailModal);
  const sendZamilMarinePoRequest = useZamilMarinePoRequestStore((state) => state.sendPoRequest);

  const handleSendZamilMarinePoRequest = useCallback(
    async (emailData) => {
      const formData = new FormData();
      if (zamilMarinePoRequestDraft?.stage_document_id != null) {
        formData.append("stage_document_id", zamilMarinePoRequestDraft.stage_document_id);
      }
      formData.append("call_ids", zamilMarinePoRequestCards.map((card) => card.callId).join(","));
      formData.append("card_ids", zamilMarinePoRequestCards.map((card) => card.id).join(","));
      formData.append("to", emailData?.to ?? "");
      formData.append("cc", emailData?.cc ?? "");
      formData.append("subject", emailData?.subject ?? "");
      formData.append("body", emailData?.message ?? "");
      (emailData?.attachments || []).forEach((file) => formData.append("attachments[]", file));

      const { ok, message } = await sendZamilMarinePoRequest(formData);
      if (!ok) {
        notify(message, "error");
        return;
      }
      notify(message || "PO request sent successfully", "success");
      clearCardColumns(zamilMarinePoRequestCards.map((card) => card.id));
      zamilMarinePoRequestCards.forEach((card) => removeCardSelectionId(card.id));
      refetchBoard?.();
    },
    [zamilMarinePoRequestDraft, zamilMarinePoRequestCards, sendZamilMarinePoRequest, clearCardColumns, removeCardSelectionId, refetchBoard]
  );

  /* POSH Saudi "Request PO" on "Invoice Issued": one ticked card, no batches; the backend moves it to "PO Pending". */
  const showPoshSaudiPoRequestModal = usePoshSaudiPoRequestStore((state) => state.showPoRequestEmailModal);
  const poshSaudiPoRequestCards = usePoshSaudiPoRequestStore((state) => state.selectedPoRequestCards);
  const poshSaudiPoRequestDraft = usePoshSaudiPoRequestStore((state) => state.poRequestEmailDraft);
  const isSendingPoshSaudiPoRequest = usePoshSaudiPoRequestStore((state) => state.isPoRequestSending);
  const closePoshSaudiPoRequestModal = usePoshSaudiPoRequestStore((state) => state.closePoRequestEmailModal);
  const sendPoshSaudiPoRequest = usePoshSaudiPoRequestStore((state) => state.sendPoRequest);

  const handleSendPoshSaudiPoRequest = useCallback(
    async (emailData) => {
      const formData = new FormData();
      if (poshSaudiPoRequestDraft?.stage_document_id != null) {
        formData.append("stage_document_id", poshSaudiPoRequestDraft.stage_document_id);
      }
      formData.append("call_ids", poshSaudiPoRequestCards.map((card) => card.callId).join(","));
      formData.append("card_ids", poshSaudiPoRequestCards.map((card) => card.id).join(","));
      formData.append("to", emailData?.to ?? "");
      formData.append("cc", emailData?.cc ?? "");
      formData.append("subject", emailData?.subject ?? "");
      formData.append("body", emailData?.message ?? "");
      (emailData?.attachments || []).forEach((file) => formData.append("attachments[]", file));

      const { ok, message } = await sendPoshSaudiPoRequest(formData);
      if (!ok) {
        notify(message, "error");
        return;
      }
      notify(message || "PO request sent successfully", "success");
      clearCardColumns(poshSaudiPoRequestCards.map((card) => card.id));
      poshSaudiPoRequestCards.forEach((card) => removeCardSelectionId(card.id));
      refetchBoard?.();
    },
    [poshSaudiPoRequestDraft, poshSaudiPoRequestCards, sendPoshSaudiPoRequest, clearCardColumns, removeCardSelectionId, refetchBoard]
  );

  /* Zamil Marine "Upload PO" on "PO Requested": the PO for the ticked cards goes to da/upload_po_approval;
     the cards move to the next column on the backend. */
  const showZamilMarinePoUploadModal = useZamilMarinePoUploadStore((state) => state.showPoUploadModal);
  const zamilMarinePoUploadCards = useZamilMarinePoUploadStore((state) => state.selectedPoUploadCards);
  const isUploadingZamilMarinePo = useZamilMarinePoUploadStore((state) => state.isPoUploading);
  const closeZamilMarinePoUploadModal = useZamilMarinePoUploadStore((state) => state.closePoUploadModal);
  const uploadZamilMarinePo = useZamilMarinePoUploadStore((state) => state.uploadPo);

  const handleUploadZamilMarinePo = useCallback(
    async ({ [ZAMIL_MARINE_PO_FIELD_NAME]: files = [] }) => {
      const formData = new FormData();
      formData.append("call_ids", zamilMarinePoUploadCards.map((card) => card.callId).join(","));
      formData.append("card_ids", zamilMarinePoUploadCards.map((card) => card.id).join(","));
      files.forEach((file) => formData.append("po_approval[]", file));

      const { ok, message } = await uploadZamilMarinePo(formData);
      if (!ok) {
        notify(message, "error");
        return;
      }
      notify(message || "PO uploaded successfully", "success");
      clearCardColumns(zamilMarinePoUploadCards.map((card) => card.id));
      zamilMarinePoUploadCards.forEach((card) => removeCardSelectionId(card.id));
      refetchBoard?.();
    },
    [zamilMarinePoUploadCards, uploadZamilMarinePo, clearCardColumns, removeCardSelectionId, refetchBoard]
  );

  /* Lamprell UAE "Upload PO" on "PO Received / Submitted to DA" opens one PO popup: fill the rows by hand or
     upload the client's reply to pre-fill them. Both are saved via da/confirm_po_approval, and the backend moves
     the cards on. */
  const handleLamprellUaePoConfirmed = useCallback(
    (cardIds) => {
      clearCardColumns(cardIds);
      cardIds.forEach((cardId) => removeCardSelectionId(cardId));
      refetchBoard?.();
    },
    [clearCardColumns, removeCardSelectionId, refetchBoard]
  );

  /* Lamprell Algihaz "Send SO" on "To be sent for SO Approval": the SO approval email is drafted and sent per
     batch (da/po_request_draft/{batch_id}, da/send_po_request); the backend moves the cards on. The modal
     state lives in its own store, opened from the batch header. */
  const showLamprellAlgihazSoEmailModal = useLamprellAlgihazSoApprovalStore((state) => state.showSoEmailModal);
  const lamprellAlgihazSoEmailBatch = useLamprellAlgihazSoApprovalStore((state) => state.soEmailBatch);
  const lamprellAlgihazSoEmailDraft = useLamprellAlgihazSoApprovalStore((state) => state.soEmailDraft);
  const isSendingLamprellAlgihazSo = useLamprellAlgihazSoApprovalStore((state) => state.isSoSending);
  const closeLamprellAlgihazSoEmailModal = useLamprellAlgihazSoApprovalStore((state) => state.closeSoEmailModal);
  const sendLamprellAlgihazSoEmail = useLamprellAlgihazSoApprovalStore((state) => state.sendSoEmail);

  const handleSendLamprellAlgihazSoEmail = useCallback(
    async (emailData) => {
      const batchCards = lamprellAlgihazSoEmailBatch?.cards ?? [];
      const formData = new FormData();
      formData.append("batch_id", lamprellAlgihazSoEmailBatch?.batchId ?? "");
      /* Only the ticked cards move on; the unticked ones stay in the batch. */
      if (lamprellAlgihazSoEmailBatch?.isPartial) {
        formData.append("call_ids", getBatchCallIds(lamprellAlgihazSoEmailBatch).join(","));
      }
      if (lamprellAlgihazSoEmailDraft?.stage_document_id != null) {
        formData.append("stage_document_id", lamprellAlgihazSoEmailDraft.stage_document_id);
      }
      formData.append("to", emailData?.to ?? "");
      formData.append("cc", emailData?.cc ?? "");
      formData.append("subject", emailData?.subject ?? "");
      formData.append("body", emailData?.message ?? "");
      (emailData?.attachments || []).forEach((file) => formData.append("attachments[]", file));

      const { ok, message } = await sendLamprellAlgihazSoEmail(formData);
      if (!ok) {
        notify(message, "error");
        return;
      }
      notify(message || "SO approval request sent successfully", "success");
      clearCardColumns(batchCards.map((card) => card.id));
      batchCards.forEach((card) => removeCardSelectionId(card.id));
      refetchBoard?.();
    },
    [
      lamprellAlgihazSoEmailBatch,
      lamprellAlgihazSoEmailDraft,
      sendLamprellAlgihazSoEmail,
      getBatchCallIds,
      clearCardColumns,
      removeCardSelectionId,
      refetchBoard,
    ]
  );

  /* Lamprell Algihaz "Upload approved SOs" on "Awaiting SO": for the whole batch (batch_id) or its ticked cards
     (call_ids + card_ids). No review: the backend moves every card whose SOs are all covered to the next column. */
  const showLamprellAlgihazSoUploadModal = useLamprellAlgihazSoApprovalStore((state) => state.showSoUploadModal);
  const lamprellAlgihazSoUploadBatch = useLamprellAlgihazSoApprovalStore((state) => state.soUploadBatch);
  const isUploadingLamprellAlgihazSo = useLamprellAlgihazSoApprovalStore((state) => state.isSoUploading);
  const closeLamprellAlgihazSoUploadModal = useLamprellAlgihazSoApprovalStore((state) => state.closeSoUploadModal);
  const uploadLamprellAlgihazApprovedSos = useLamprellAlgihazSoApprovalStore((state) => state.uploadApprovedSos);

  const handleUploadLamprellAlgihazApprovedSos = useCallback(
    async ({ [LAMPRELL_ALGIHAZ_APPROVED_SO_FIELD_NAME]: files = [] }) => {
      const batchCards = lamprellAlgihazSoUploadBatch?.cards ?? [];
      const formData = new FormData();
      if (lamprellAlgihazSoUploadBatch?.isPartial) {
        formData.append("call_ids", getBatchCallIds(lamprellAlgihazSoUploadBatch).join(","));
        formData.append("card_ids", batchCards.map((card) => card.id).join(","));
      } else {
        formData.append("batch_id", lamprellAlgihazSoUploadBatch?.batchId ?? "");
      }
      files.forEach((file) => formData.append("approved_sos[]", file));

      const { ok, message, result } = await uploadLamprellAlgihazApprovedSos(formData);
      if (!ok) {
        notify(message, "error");
        return;
      }
      const movedCount = result?.moved?.length ?? 0;
      const notPlacedFiles = result?.not_placed_files ?? [];
      const stillWaitingCount = result?.still_waiting?.length ?? 0;
      notify(
        movedCount
          ? `${movedCount} ${movedCount === 1 ? "card" : "cards"} moved to the next column`
          : "Approved SOs uploaded, no card is complete yet",
        "success"
      );
      if (notPlacedFiles.length) {
        notify(
          `${notPlacedFiles.length} ${notPlacedFiles.length === 1 ? "file" : "files"} not placed: ${notPlacedFiles
            .map((file) => file.file_name)
            .join(", ")}`,
          "warn"
        );
      }
      if (stillWaitingCount) {
        notify(
          `${stillWaitingCount} ${stillWaitingCount === 1 ? "card is" : "cards are"} still waiting for more SOs`,
          "warn"
        );
      }
      clearCardColumns(batchCards.map((card) => card.id));
      batchCards.forEach((card) => removeCardSelectionId(card.id));
      refetchBoard?.();
    },
    [
      lamprellAlgihazSoUploadBatch,
      uploadLamprellAlgihazApprovedSos,
      getBatchCallIds,
      clearCardColumns,
      removeCardSelectionId,
      refetchBoard,
    ]
  );

  /* Sends the PO request via da/send_po_request; the backend moves the batch's cards to "Requested PO". */
  const handleSendPoRequestEmail = useCallback(
    async (emailData) => {
      const isCardRequest = Boolean(selectedPoRequestBatch?.isCardRequest);
      const batchId = poRequestEmailDraft?.batch_id ?? batchIdByNumber[selectedPoRequestBatch?.title];
      if (!batchId && !isCardRequest) {
        notify("Batch not found", "error");
        return;
      }

      const formData = new FormData();
      if (batchId) formData.append("batch_id", batchId);
      /* Only the ticked cards move to "Requested PO"; the unticked ones stay in the batch. */
      const callIds = getBatchCallIds(selectedPoRequestBatch);
      if (callIds.length) formData.append("call_ids", callIds.join(","));
      if (isCardRequest) {
        formData.append("card_ids", selectedPoRequestBatch.cards.map((card) => card.id).join(","));
      }
      if (poRequestEmailDraft?.stage_document_id != null) {
        formData.append("stage_document_id", poRequestEmailDraft.stage_document_id);
      }
      formData.append("to", emailData?.to ?? "");
      formData.append("cc", emailData?.cc ?? "");
      formData.append("subject", emailData?.subject ?? "");
      formData.append("body", emailData?.message ?? "");
      (emailData?.attachments || []).forEach((file) => formData.append("attachments[]", file));

      setIsSendingPoRequest(true);
      try {
        let data;
        try {
          ({ data } = await daService.sendPoRequest(formData));
        } catch (error) {
          data = error?.response?.data;
        }
        if (data?.status !== "success") {
          notify(data?.message || "Failed to send PO request", "error");
          return;
        }
        notify(data.message || "PO request sent successfully", "success");
        /* A column override left from creating the batch would keep drawing the cards in the old column. */
        clearCardColumns((selectedPoRequestBatch?.cards ?? []).map((card) => card.id));
        /* The batch's ticks (e.g. from select all) belong to the column it leaves, not to "Requested PO". */
        (selectedPoRequestBatch?.cards ?? []).forEach((card) => removeCardSelectionId(card.id));
        handleClosePoRequestEmail();
        refetchBoard?.();
      } finally {
        setIsSendingPoRequest(false);
      }
    },
    [
      poRequestEmailDraft,
      selectedPoRequestBatch,
      batchIdByNumber,
      getBatchCallIds,
      clearCardColumns,
      removeCardSelectionId,
      handleClosePoRequestEmail,
      refetchBoard,
    ]
  );

  /* "Upload SE Approval" on an "Awaiting SE" batch header opens the upload modal for that batch. */
  const [showSeApprovalUploadModal, setShowSeApprovalUploadModal] = useState(false);
  const [selectedSeApprovalBatch, setSelectedSeApprovalBatch] = useState(null);
  const [isUploadingSeApproval, setIsUploadingSeApproval] = useState(false);

  const handleBatchUploadSeApproval = useCallback((batch) => {
    setSelectedSeApprovalBatch(batch);
    setShowSeApprovalUploadModal(true);
  }, []);

  const handleCloseSeApprovalUpload = useCallback(() => {
    setShowSeApprovalUploadModal(false);
    setSelectedSeApprovalBatch(null);
  }, []);

  const seDocumentUploadedByBatchId = useBatchMoveStore((state) => state.seDocumentUploadedByBatchId);
  const markSeDocumentUploaded = useBatchMoveStore((state) => state.markSeDocumentUploaded);
  const setSeReview = useBatchMoveStore((state) => state.setSeReview);
  const markSeUnticked = useBatchMoveStore((state) => state.markSeUnticked);
  const selectedSeApprovalBatchId = batchIdByNumber[selectedSeApprovalBatch?.title];

  /* SE excel sheet is required on a batch's first upload; the approval email is required every time. */
  const seApprovalUploadFields = useMemo(
    () => [
      {
        name: "se_document",
        label: "SE Document",
        accept: ".xlsx,.xls",
        formatsHint: "XLSX, XLS",
        required: !seDocumentUploadedByBatchId[selectedSeApprovalBatchId],
      },
      {
        name: "se_approval_email",
        label: "SE Approval Email",
        accept: ".pdf,.eml,.msg,.jpg,.jpeg,.png",
        formatsHint: "PDF, EML, MSG, JPG, PNG",
        required: true,
      },
    ],
    [seDocumentUploadedByBatchId, selectedSeApprovalBatchId]
  );

  /* Stores the SE document and/or approval email against the batch via da/upload_se_approval. */
  const handleUploadSeApproval = useCallback(
    async ({ se_document: seDocument, se_approval_email: seApprovalEmail }) => {
      const batchId = selectedSeApprovalBatchId;
      if (!batchId) {
        notify("Batch not found", "error");
        return;
      }

      const formData = new FormData();
      formData.append("batch_id", batchId);
      /* The SE document and approval email are for the ticked cards only (call_ids, as in the SE creation email). */
      const callIds = getBatchCallIds(selectedSeApprovalBatch);
      if (callIds.length) formData.append("call_ids", callIds.join(","));
      if (seDocument?.[0]) formData.append("se_document", seDocument[0]);
      if (seApprovalEmail?.[0]) formData.append("se_approval_email", seApprovalEmail[0]);

      setIsUploadingSeApproval(true);
      try {
        let data;
        try {
          ({ data } = await daService.uploadSeApproval(formData));
        } catch (error) {
          data = error?.response?.data;
        }
        if (data?.status !== "success") {
          notify(data?.message || "Failed to upload SE approval", "error");
          return;
        }
        if (seDocument?.[0]) markSeDocumentUploaded(batchId);
        markSeUnticked((selectedSeApprovalBatch?.untickedCards ?? []).map((card) => card.id));
        setSeReview(data.data?.se_review);
        notify(data.message || "SE approval uploaded successfully", "success");
        handleCloseSeApprovalUpload();
        /* Any card the backend returned to Backlog must not stay drawn in this column by an old placement note. */
        resetCardPlacement();
        refetchBoard?.();
      } finally {
        setIsUploadingSeApproval(false);
      }
    },
    [
      selectedSeApprovalBatchId,
      selectedSeApprovalBatch,
      getBatchCallIds,
      markSeUnticked,
      markSeDocumentUploaded,
      setSeReview,
      resetCardPlacement,
      handleCloseSeApprovalUpload,
      refetchBoard,
    ]
  );

  /* "Upload Invoice" on an "SE Received" batch header opens the upload modal for that batch. */
  const [showInvoiceUploadModal, setShowInvoiceUploadModal] = useState(false);
  const [selectedInvoiceBatch, setSelectedInvoiceBatch] = useState(null);

  const handleBatchUploadInvoice = useCallback((batch) => {
    setSelectedInvoiceBatch(batch);
    setShowInvoiceUploadModal(true);
  }, []);

  const handleCloseInvoiceUpload = useCallback(() => {
    setShowInvoiceUploadModal(false);
    setSelectedInvoiceBatch(null);
  }, []);

  const batchByCardId = useBatchMoveStore((state) => state.batchByCardId);

  /* The same upload from the "SE Received" column header, for the cards ticked in that column
     (loose cards have no batch header to carry the button). McDermott's "Issue AR Invoice" uses it
     too, with its workflowId: its invoice review is read per workflow. */
  const handleColumnUploadInvoice = useCallback(
    (cards, { workflowId = null, isZamilCrew = false, isZamilMarine = false, isLnt = false, isSubsea7 = false, isBgp = false, isLamprellSaudi = false, isPoshSaudi = false, swimlaneId = null } = {}) => {
      if (!cards?.length) return;
      const batchNumbers = [...new Set(cards.map((card) => batchByCardId[card.id]).filter(Boolean))];
      handleBatchUploadInvoice({
        id: "se-received-selection",
        title: batchNumbers.join(", "),
        cards,
        workflowId,
        isZamilCrew,
        isZamilMarine,
        isLnt,
        isSubsea7,
        isBgp,
        isLamprellSaudi,
        isPoshSaudi,
        swimlaneId,
      });
    },
    [batchByCardId, handleBatchUploadInvoice]
  );

  const [isUploadingInvoices, setIsUploadingInvoices] = useState(false);
  const openArInvoiceReviewModal = useArInvoiceReviewStore((state) => state.openArInvoiceReviewModal);
  const openZamilCrewArInvoiceReviewModal = useZamilCrewArInvoiceStore((state) => state.openArInvoiceReviewModal);
  const openZamilMarineArInvoiceReviewModal = useZamilMarineArInvoiceStore((state) => state.openArInvoiceReviewModal);
  const openLntArInvoiceReviewModal = useLntArInvoiceStore((state) => state.openArInvoiceReviewModal);
  const openSubsea7ArInvoiceReviewModal = useSubsea7ArInvoiceStore((state) => state.openArInvoiceReviewModal);
  const openBgpArInvoiceReviewModal = useBgpArInvoiceStore((state) => state.openArInvoiceReviewModal);
  const openLamprellSaudiArInvoiceReviewModal = useLamprellSaudiArInvoiceStore((state) => state.openArInvoiceReviewModal);

  const openPoshSaudiArInvoiceReviewModal = usePoshSaudiArInvoiceStore((state) => state.openArInvoiceReviewModal);

  /* Bulk AR invoice upload for the ticked cards: the backend matches each PDF to a card's sales
     order. Files go in chunks of AR_INVOICE_FILES_PER_REQUEST; each response carries the latest
     state of every card, so the last one wins per card, and unmatched files are collected. */
  const [invoiceUploadProgress, setInvoiceUploadProgress] = useState(null);

  const handleUploadInvoices = useCallback(
    async ({ [AR_INVOICE_FIELD_NAME]: invoices = [] }) => {
      const cards = selectedInvoiceBatch?.cards ?? [];
      const callIds = getBatchCallIds(selectedInvoiceBatch);
      const isZamilCrew = Boolean(selectedInvoiceBatch?.isZamilCrew);
      const isZamilMarine = Boolean(selectedInvoiceBatch?.isZamilMarine);
      const isLnt = Boolean(selectedInvoiceBatch?.isLnt);
      const isSubsea7 = Boolean(selectedInvoiceBatch?.isSubsea7);
      const isBgp = Boolean(selectedInvoiceBatch?.isBgp);
      const isLamprellSaudi = Boolean(selectedInvoiceBatch?.isLamprellSaudi);
      const isPoshSaudi = Boolean(selectedInvoiceBatch?.isPoshSaudi);
      const uploadService = isPoshSaudi
        ? poshSaudiArInvoiceService
        : isLamprellSaudi
        ? lamprellSaudiArInvoiceService
        : isBgp
        ? bgpArInvoiceService
        : isSubsea7
        ? subsea7ArInvoiceService
        : isLnt
        ? lntArInvoiceService
        : isZamilMarine
          ? zamilMarineArInvoiceService
          : isZamilCrew
            ? zamilCrewService
            : daService;
      const openReviewModal = isPoshSaudi
        ? openPoshSaudiArInvoiceReviewModal
        : isLamprellSaudi
        ? openLamprellSaudiArInvoiceReviewModal
        : isBgp
        ? openBgpArInvoiceReviewModal
        : isSubsea7
        ? openSubsea7ArInvoiceReviewModal
        : isLnt
        ? openLntArInvoiceReviewModal
        : isZamilMarine
          ? openZamilMarineArInvoiceReviewModal
          : isZamilCrew
            ? openZamilCrewArInvoiceReviewModal
            : openArInvoiceReviewModal;
      if (!callIds.length) {
        notify("The selected cards have no call to upload invoices for", "error");
        return;
      }

      const chunks = [];
      for (let start = 0; start < invoices.length; start += AR_INVOICE_FILES_PER_REQUEST) {
        chunks.push(invoices.slice(start, start + AR_INVOICE_FILES_PER_REQUEST));
      }

      const reviewCardById = {};
      const reviewInvoiceById = {};
      const notPlacedFiles = [];
      let receivedCount = 0;
      let failedMessage = null;

      setIsUploadingInvoices(true);
      setInvoiceUploadProgress({ done: 0, total: invoices.length });
      try {
        for (const chunk of chunks) {
          const formData = new FormData();
          formData.append("call_ids", callIds.join(","));
          formData.append("card_ids", cards.map((card) => card.id).join(","));
          /* Compressed one chunk at a time so a very large selection is never held in memory twice. */
          (await compressPdfFiles(chunk)).forEach((file) => formData.append("invoices[]", file));

          let data;
          try {
            ({ data } = await uploadService.uploadArInvoices(formData));
          } catch (error) {
            data = error?.response?.data;
          }
          if (data?.status !== "success") {
            failedMessage = data?.message || "Failed to upload invoices";
            break;
          }
          receivedCount += data.data?.received_files?.length ?? chunk.length;
          /* L&T lists each unplaced file with the reason; the other workflows list bare file names. */
          notPlacedFiles.push(
            ...(data.data?.not_placed_files ?? []).map((file) =>
              typeof file === "string" ? file : [file.file_name, file.reason].filter(Boolean).join(": ")
            )
          );
          (data.data?.invoices ?? []).forEach((invoice) => {
            reviewInvoiceById[String(invoice.invoice_id)] = invoice;
          });
          (data.data?.cards ?? []).forEach((card) => {
            reviewCardById[String(card.card_id)] = card;
          });
          setInvoiceUploadProgress((prev) => ({ ...prev, done: prev.done + chunk.length }));
        }

        if (!receivedCount) {
          notify(failedMessage || "Failed to upload invoices", "error");
          return;
        }
        if (failedMessage) {
          notify(
            `Uploaded ${receivedCount} of ${invoices.length} invoices, then stopped: ${failedMessage}`,
            "error"
          );
        } else {
          notify(
            `${receivedCount} ${receivedCount === 1 ? "invoice" : "invoices"} uploaded successfully`,
            "success"
          );
        }
        if (notPlacedFiles.length) {
          const preview = notPlacedFiles.slice(0, AR_INVOICE_NOT_PLACED_PREVIEW).join(", ");
          const restCount = notPlacedFiles.length - AR_INVOICE_NOT_PLACED_PREVIEW;
          notify(
            `${notPlacedFiles.length} ${
              notPlacedFiles.length === 1 ? "file" : "files"
            } not matched to any sales order: ${preview}${restCount > 0 ? ` and ${restCount} more` : ""}`,
            "warn"
          );
        }
        cards.forEach((card) => removeCardSelectionId(card.id));
        handleCloseInvoiceUpload();
        /* The response lists every SE Received card; the review covers only the ones uploaded for. */
        if (isLnt || isSubsea7 || isBgp) {
          openReviewModal(Object.values(reviewInvoiceById));
        } else {
          openReviewModal(cards.map((card) => reviewCardById[String(card.id)]).filter(Boolean), {
            ...(isLamprellSaudi || isPoshSaudi
              ? { swimlaneId: selectedInvoiceBatch?.swimlaneId ?? null }
              : { workflowId: selectedInvoiceBatch?.workflowId ?? null }),
            files: invoices,
            invoices: Object.values(reviewInvoiceById).filter((invoice) => invoice.sales_order_options),
          });
        }
        refetchBoard?.();
      } finally {
        setIsUploadingInvoices(false);
        setInvoiceUploadProgress(null);
      }
    },
    [
      selectedInvoiceBatch,
      getBatchCallIds,
      removeCardSelectionId,
      handleCloseInvoiceUpload,
      openArInvoiceReviewModal,
      openZamilCrewArInvoiceReviewModal,
      openZamilMarineArInvoiceReviewModal,
      openLntArInvoiceReviewModal,
      openSubsea7ArInvoiceReviewModal,
      openBgpArInvoiceReviewModal,
      openLamprellSaudiArInvoiceReviewModal,
      openPoshSaudiArInvoiceReviewModal,
      refetchBoard,
    ]
  );

  /* "Upload POs" on McDermott's "Requested PO" column header, for the cards ticked there (all of
     them by default). The backend matches each PO PDF to a card's sales order by its invoice. */
  const [showPoUploadModal, setShowPoUploadModal] = useState(false);
  const [selectedPoUploadCards, setSelectedPoUploadCards] = useState([]);
  const [selectedPoUploadWorkflowId, setSelectedPoUploadWorkflowId] = useState(null);
  const [isUploadingPos, setIsUploadingPos] = useState(false);
  const [poUploadProgress, setPoUploadProgress] = useState(null);
  const openPoReviewModal = usePoReviewStore((state) => state.openPoReviewModal);

  const handleColumnUploadPos = useCallback((cards, { workflowId = null } = {}) => {
    if (!cards?.length) return;
    setSelectedPoUploadCards(cards);
    setSelectedPoUploadWorkflowId(workflowId);
    setShowPoUploadModal(true);
  }, []);

  const handleClosePoUpload = useCallback(() => {
    setShowPoUploadModal(false);
    setSelectedPoUploadCards([]);
    setSelectedPoUploadWorkflowId(null);
  }, []);

  /* Files go in chunks of PO_FILES_PER_REQUEST; each response carries the latest state of every
     card, so the last one wins per card, and unplaced files are collected for the review. */
  const handleUploadPos = useCallback(
    async ({ [PO_FIELD_NAME]: pos = [] }) => {
      const cards = selectedPoUploadCards;
      const workflowId = selectedPoUploadWorkflowId;
      const callIds = getBatchCallIds({ cards });
      if (!callIds.length) {
        notify("The selected cards have no call to upload POs for", "error");
        return;
      }

      const chunks = [];
      for (let start = 0; start < pos.length; start += PO_FILES_PER_REQUEST) {
        chunks.push(pos.slice(start, start + PO_FILES_PER_REQUEST));
      }

      const reviewCardById = {};
      const notPlacedFiles = [];
      let receivedCount = 0;
      let failedMessage = null;

      setIsUploadingPos(true);
      setPoUploadProgress({ done: 0, total: pos.length });
      try {
        for (const chunk of chunks) {
          const formData = new FormData();
          formData.append("call_ids", callIds.join(","));
          formData.append("card_ids", cards.map((card) => card.id).join(","));
          chunk.forEach((file) => formData.append("pos[]", file));

          let data;
          try {
            ({ data } = await daService.uploadPos(formData));
          } catch (error) {
            data = error?.response?.data;
          }
          if (data?.status !== "success") {
            failedMessage = data?.message || "Failed to upload POs";
            break;
          }
          receivedCount += data.data?.received_files?.length ?? chunk.length;
          notPlacedFiles.push(...(data.data?.not_placed_files ?? []));
          (data.data?.cards ?? []).forEach((card) => {
            reviewCardById[String(card.card_id)] = card;
          });
          setPoUploadProgress((prev) => ({ ...prev, done: prev.done + chunk.length }));
        }

        if (!receivedCount) {
          notify(failedMessage || "Failed to upload POs", "error");
          return;
        }
        if (failedMessage) {
          notify(`Uploaded ${receivedCount} of ${pos.length} POs, then stopped: ${failedMessage}`, "error");
        } else {
          notify(`${receivedCount} ${receivedCount === 1 ? "PO" : "POs"} uploaded successfully`, "success");
        }
        cards.forEach((card) => removeCardSelectionId(card.id));
        handleClosePoUpload();
        /* POSH Saudi's review is built from the upload response alone. */
        const isPoshSaudiUpload = cards.some((card) => isPoshSaudiSwimlane({ title: cardsById[card.id]?.swimlaneTitle }));
        openPoReviewModal(
          cards.map((card) => reviewCardById[String(card.id)]).filter(Boolean),
          { notPlacedFiles, workflowId, refreshReview: !isPoshSaudiUpload }
        );
        refetchBoard?.();
      } finally {
        setIsUploadingPos(false);
        setPoUploadProgress(null);
      }
    },
    [
      selectedPoUploadCards,
      selectedPoUploadWorkflowId,
      cardsById,
      getBatchCallIds,
      removeCardSelectionId,
      handleClosePoUpload,
      openPoReviewModal,
      refetchBoard,
    ]
  );

  /* The workflow header's "Upload SRF files" icon, for the cards ticked in "Submitted to DA". */
  const [showSrfUploadModal, setShowSrfUploadModal] = useState(false);
  const [selectedSrfUploadCards, setSelectedSrfUploadCards] = useState([]);
  const [isUploadingSrf, setIsUploadingSrf] = useState(false);

  const handleUploadSrfClick = useCallback((cards) => {
    if (!cards?.length) return;
    setSelectedSrfUploadCards(cards);
    setShowSrfUploadModal(true);
  }, []);

  const handleCloseSrfUpload = useCallback(() => {
    setShowSrfUploadModal(false);
    setSelectedSrfUploadCards([]);
  }, []);

  const handleUploadSrf = useCallback(
    async ({ [SRF_FIELD_NAME]: srfFiles = [] }) => {
      const cards = selectedSrfUploadCards;
      const callIds = getBatchCallIds({ cards });
      if (!callIds.length) {
        notify("The selected cards have no call to upload SRF files for", "error");
        return;
      }
      const formData = new FormData();
      formData.append("call_ids", callIds.join(","));
      formData.append("card_ids", cards.map((card) => card.id).join(","));
      formData.append("srf", srfFiles[0]);

      setIsUploadingSrf(true);
      try {
        let data;
        try {
          ({ data } = await daService.uploadSrf(formData));
        } catch (error) {
          data = error?.response?.data;
        }
        if (data?.status !== "success") {
          notify(data?.message || "Failed to upload SRF files", "error");
          return;
        }
        const movedCount = data.data?.moved_to_da?.length ?? 0;
        notify(
          movedCount
            ? `SRF uploaded for ${cards.length} ${cards.length === 1 ? "card" : "cards"}, ${movedCount} moved to DA`
            : `SRF uploaded for ${cards.length} ${cards.length === 1 ? "card" : "cards"}`,
          "success"
        );
        cards.forEach((card) => removeCardSelectionId(card.id));
        handleCloseSrfUpload();
        refetchBoard?.();
      } finally {
        setIsUploadingSrf(false);
      }
    },
    [selectedSrfUploadCards, getBatchCallIds, removeCardSelectionId, handleCloseSrfUpload, refetchBoard]
  );

  /* The workflow header's "Upload SCC Documents" button, for the cards ticked in "SCC Received". */
  const [showSccUploadModal, setShowSccUploadModal] = useState(false);
  const [selectedSccUploadCards, setSelectedSccUploadCards] = useState([]);
  const [selectedSccUploadWorkflowId, setSelectedSccUploadWorkflowId] = useState(null);
  const [isApprovedSccUpload, setIsApprovedSccUpload] = useState(false);
  const [isUploadingSccDocuments, setIsUploadingSccDocuments] = useState(false);
  const openSccReviewModal = useSccReviewStore((state) => state.openSccReviewModal);

  const handleUploadSccDocumentsClick = useCallback((cards, { workflowId = null, isApprovedScc = false } = {}) => {
    if (!cards?.length) return;
    setSelectedSccUploadCards(cards);
    setSelectedSccUploadWorkflowId(workflowId);
    setIsApprovedSccUpload(isApprovedScc);
    setShowSccUploadModal(true);
  }, []);

  const handleCloseSccUpload = useCallback(() => {
    setShowSccUploadModal(false);
    setSelectedSccUploadCards([]);
    setSelectedSccUploadWorkflowId(null);
    setIsApprovedSccUpload(false);
  }, []);

  const handleUploadSccDocuments = useCallback(
    async (filesByField) => {
      const cards = selectedSccUploadCards;
      const workflowId = selectedSccUploadWorkflowId;
      const isApprovedScc = isApprovedSccUpload;
      const callIds = getBatchCallIds({ cards });
      if (!callIds.length) {
        notify("The selected cards have no call to upload SCC documents for", "error");
        return;
      }
      const fileCount = Object.values(filesByField).reduce((sum, files) => sum + (files?.length ?? 0), 0);
      if (fileCount > SCC_FILES_PER_REQUEST) {
        notify(`Upload at most ${SCC_FILES_PER_REQUEST} files at a time (${fileCount} selected)`, "error");
        return;
      }
      const formData = new FormData();
      formData.append("call_ids", callIds.join(","));
      formData.append("card_ids", cards.map((card) => card.id).join(","));
      (filesByField[SCC_SIGNED_SO_FIELD_NAME] ?? []).forEach((file) => formData.append("signed_sos[]", file));
      (filesByField[SCC_FIELD_NAME] ?? []).forEach((file) => formData.append("sccs[]", file));
      const approvalEmail = filesByField[SCC_APPROVAL_EMAIL_FIELD_NAME]?.[0];
      if (approvalEmail) formData.append("approval_email", approvalEmail);

      setIsUploadingSccDocuments(true);
      try {
        let data;
        try {
          ({ data } = await daService.uploadSccDocuments(formData));
        } catch (error) {
          data = error?.response?.data;
        }
        if (data?.status !== "success") {
          notify(data?.message || "Failed to upload SCC documents", "error");
          return;
        }
        notify("SCC documents uploaded", "success");
        const reviewCardById = {};
        (data.data?.cards ?? []).forEach((card) => {
          reviewCardById[String(card.card_id)] = card;
        });
        cards.forEach((card) => removeCardSelectionId(card.id));
        handleCloseSccUpload();
        openSccReviewModal(
          cards.map((card) => reviewCardById[String(card.id)]).filter(Boolean),
          {
            notPlacedFiles: data.data?.not_placed_files ?? [],
            unassignedSccs: data.data?.unassigned_sccs ?? [],
            workflowId,
            isApprovedScc,
          }
        );
      } finally {
        setIsUploadingSccDocuments(false);
      }
    },
    [
      selectedSccUploadCards,
      selectedSccUploadWorkflowId,
      isApprovedSccUpload,
      getBatchCallIds,
      removeCardSelectionId,
      handleCloseSccUpload,
      openSccReviewModal,
    ]
  );

  /* "Send Invoice" on McDermott's "PO Received" column header, for the one card ticked there,
     opens that card's invoice email draft. */
  const [showInvoiceDispatchEmailModal, setShowInvoiceDispatchEmailModal] = useState(false);
  const [selectedInvoiceDispatchCard, setSelectedInvoiceDispatchCard] = useState(null);
  const [invoiceDispatchDraft, setInvoiceDispatchDraft] = useState(null);
  const [isSendingInvoiceDispatch, setIsSendingInvoiceDispatch] = useState(false);

  /* Subsea 7 sends the final invoice through its own draft and send routes. */
  const [isFinalInvoiceDispatch, setIsFinalInvoiceDispatch] = useState(false);

  /* Zamil Crew sends the final invoice through its own service and store. */
  const [isZamilCrewInvoiceDispatch, setIsZamilCrewInvoiceDispatch] = useState(false);
  const fetchZamilCrewFinalInvoiceDraft = useZamilCrewFinalInvoiceStore((state) => state.fetchFinalInvoiceDraft);
  const sendZamilCrewFinalInvoice = useZamilCrewFinalInvoiceStore((state) => state.sendFinalInvoice);

  /* Zamil Marine sends the final invoice through its own service and store. */
  const [isZamilMarineInvoiceDispatch, setIsZamilMarineInvoiceDispatch] = useState(false);
  const fetchZamilMarineFinalInvoiceDraft = useZamilMarineFinalInvoiceStore((state) => state.fetchFinalInvoiceDraft);
  const sendZamilMarineFinalInvoice = useZamilMarineFinalInvoiceStore((state) => state.sendFinalInvoice);

  /* Zamil Crew can tick several cards: their invoice emails open one after the other, the rest wait here. */
  const [queuedInvoiceDispatchCards, setQueuedInvoiceDispatchCards] = useState([]);
  /* When the backend drafts one email for every ticked card, those cards are sent together. */
  const [combinedInvoiceDispatchCards, setCombinedInvoiceDispatchCards] = useState([]);
  const fetchZamilCrewCombinedFinalInvoiceDraft = useZamilCrewFinalInvoiceStore(
    (state) => state.fetchCombinedFinalInvoiceDraft
  );

  const {
    showInvoicePickerModal,
    selectedInvoicePicker,
    openInvoicePicker,
    closeInvoicePicker,
    fetchInvoices: fetchSubseaInvoices,
    fetchDraft: fetchSubseaInvoiceDraft,
  } = useSubseaFinalInvoiceStore();
  const [isLoadingInvoicePickerDraft, setIsLoadingInvoicePickerDraft] = useState(false);

  const handleColumnSendInvoice = useCallback(async (card, { isFinalInvoice = false, isZamilCrew = false, isZamilMarine = false, queuedCards = [], chooseInvoices = false } = {}) => {
    if (!card?.callId) {
      notify("The selected card has no call to send the invoice for", "error");
      return;
    }
    let draft;
    let combinedCards = [];
    let remainingCards = queuedCards;
    if (chooseInvoices) {
      const { invoices, errorMessage } = await fetchSubseaInvoices(card.callId, card.id);
      // Stop here: a draft without a choice would send every pending invoice.
      if (errorMessage) {
        notify(errorMessage, "error");
        return;
      }
      if (invoices.filter((invoice) => !invoice.sent).length > 1) {
        openInvoicePicker(card, invoices);
        return;
      }
    }
    if (isZamilCrew && queuedCards.length) {
      const allCards = [card, ...queuedCards];
      if (allCards.every((item) => item.callId)) {
        const combined = await fetchZamilCrewCombinedFinalInvoiceDraft(
          allCards.map((item) => item.callId),
          allCards.map((item) => item.id)
        );
        /* Only when the draft covers every ticked card is it one email; otherwise each card gets its own. */
        if (combined.draft && combined.draft.cards?.length === allCards.length) {
          draft = combined.draft;
          combinedCards = allCards;
          remainingCards = [];
        }
      }
    }
    if (!draft && (isZamilCrew || isZamilMarine)) {
      const fetchFinalInvoiceDraft = isZamilMarine ? fetchZamilMarineFinalInvoiceDraft : fetchZamilCrewFinalInvoiceDraft;
      const result = await fetchFinalInvoiceDraft(card.callId, card.id);
      if (result.errorMessage) {
        notify(result.errorMessage, "error");
        return;
      }
      draft = result.draft;
    } else if (!draft) {
      let data;
      try {
        ({ data } = isFinalInvoice
          ? await daService.getFinalInvoiceEmailDraft(card.callId, card.id)
          : await daService.getInvoiceDispatchDraft(card.callId));
      } catch (error) {
        data = error?.response?.data;
      }
      if (data?.status !== "success" || !data?.data) {
        notify(data?.message || "Failed to load invoice email draft", "error");
        return;
      }
      draft = data.data;
    }
    setInvoiceDispatchDraft(draft);
    setIsFinalInvoiceDispatch(isFinalInvoice);
    setIsZamilCrewInvoiceDispatch(isZamilCrew);
    setIsZamilMarineInvoiceDispatch(isZamilMarine);
    setSelectedInvoiceDispatchCard(card);
    setQueuedInvoiceDispatchCards(remainingCards);
    setCombinedInvoiceDispatchCards(combinedCards);
    setShowInvoiceDispatchEmailModal(true);
  }, [fetchZamilCrewFinalInvoiceDraft, fetchZamilCrewCombinedFinalInvoiceDraft, fetchZamilMarineFinalInvoiceDraft, fetchSubseaInvoices, openInvoicePicker]);

  /* Opens the invoice email for the ticked invoices; invoice_nos stays on the draft for the send. */
  const handleConfirmInvoicePicker = useCallback(
    async (invoiceNos) => {
      const card = selectedInvoicePicker?.card;
      if (!card) return;
      setIsLoadingInvoicePickerDraft(true);
      const { draft, errorMessage } = await fetchSubseaInvoiceDraft(card.callId, card.id, invoiceNos);
      setIsLoadingInvoicePickerDraft(false);
      if (errorMessage) {
        notify(errorMessage, "error");
        return;
      }
      closeInvoicePicker();
      setInvoiceDispatchDraft({ ...draft, invoice_nos: invoiceNos });
      setIsFinalInvoiceDispatch(true);
      setIsZamilCrewInvoiceDispatch(false);
      setIsZamilMarineInvoiceDispatch(false);
      setSelectedInvoiceDispatchCard(card);
      setShowInvoiceDispatchEmailModal(true);
    },
    [selectedInvoicePicker, fetchSubseaInvoiceDraft, closeInvoicePicker]
  );

  const handleCloseInvoiceDispatchEmail = useCallback(() => {
    setShowInvoiceDispatchEmailModal(false);
    setSelectedInvoiceDispatchCard(null);
    setInvoiceDispatchDraft(null);
    setQueuedInvoiceDispatchCards([]);
    setCombinedInvoiceDispatchCards([]);
  }, []);

  /* Sends the invoice email; the backend moves the card to "Invoice Dispatched". */
  const handleSendInvoiceDispatchEmail = useCallback(
    async (emailData) => {
      const callId = invoiceDispatchDraft?.call_id ?? selectedInvoiceDispatchCard?.callId;
      const cardId = invoiceDispatchDraft?.card_id ?? selectedInvoiceDispatchCard?.id;
      if (!callId || !cardId) {
        notify("Card not found", "error");
        return;
      }

      const isCombinedSend = combinedInvoiceDispatchCards.length > 1;
      const formData = new FormData();
      if (isCombinedSend) {
        formData.append("call_ids", combinedInvoiceDispatchCards.map((card) => card.callId).join(","));
        formData.append("card_ids", combinedInvoiceDispatchCards.map((card) => card.id).join(","));
        const stageDocumentIds = (invoiceDispatchDraft?.attachments ?? [])
          .map((attachment) => attachment.stage_document_id)
          .filter((id) => id != null);
        if (stageDocumentIds.length) formData.append("stage_document_ids", stageDocumentIds.join(","));
      } else {
        formData.append("call_id", callId);
        formData.append("card_id", cardId);
        if (invoiceDispatchDraft?.stage_document_id != null) {
          formData.append("stage_document_id", invoiceDispatchDraft.stage_document_id);
        }
      }
      if (invoiceDispatchDraft?.invoice_nos) {
        formData.append("invoice_nos", invoiceDispatchDraft.invoice_nos.join(","));
      }
      formData.append("to", emailData?.to ?? "");
      formData.append("cc", emailData?.cc ?? "");
      formData.append("subject", emailData?.subject ?? "");
      formData.append("body", emailData?.message ?? "");
      (emailData?.attachments || []).forEach((file) => formData.append("attachments[]", file));

      setIsSendingInvoiceDispatch(true);
      try {
        let result;
        if (isZamilMarineInvoiceDispatch) {
          result = await sendZamilMarineFinalInvoice(formData);
        } else if (isZamilCrewInvoiceDispatch) {
          result = await sendZamilCrewFinalInvoice(formData);
        } else {
          let data;
          try {
            ({ data } = await (isFinalInvoiceDispatch
              ? daService.sendFinalInvoiceEmail(formData)
              : daService.sendInvoiceDispatch(formData)));
          } catch (error) {
            data = error?.response?.data;
          }
          result =
            data?.status === "success"
              ? { message: data.message }
              : { errorMessage: data?.message || "Failed to send invoice" };
        }
        if (result.errorMessage) {
          notify(result.errorMessage, "error");
          return;
        }
        notify(result.message || "Invoice sent successfully", "success");
        (isCombinedSend ? combinedInvoiceDispatchCards : [selectedInvoiceDispatchCard]).forEach((card) =>
          removeCardSelectionId(card?.id)
        );
        const [nextCard, ...remainingCards] = queuedInvoiceDispatchCards;
        handleCloseInvoiceDispatchEmail();
        refetchBoard?.();
        if (nextCard) {
          await handleColumnSendInvoice(nextCard, { isZamilCrew: true, queuedCards: remainingCards });
        }
      } finally {
        setIsSendingInvoiceDispatch(false);
      }
    },
    [
      invoiceDispatchDraft,
      isFinalInvoiceDispatch,
      isZamilCrewInvoiceDispatch,
      sendZamilCrewFinalInvoice,
      isZamilMarineInvoiceDispatch,
      sendZamilMarineFinalInvoice,
      selectedInvoiceDispatchCard,
      queuedInvoiceDispatchCards,
      combinedInvoiceDispatchCards,
      handleColumnSendInvoice,
      removeCardSelectionId,
      handleCloseInvoiceDispatchEmail,
      refetchBoard,
    ]
  );

  /* The invoice PDF the backend already holds for the email, shown under its document name. */
  const invoiceDispatchDocuments = useMemo(
    () =>
      invoiceDispatchDraft?.attachments?.length
        ? invoiceDispatchDraft.attachments.map((attachment) => ({ name: attachment.name, url: attachment.url }))
        : invoiceDispatchDraft?.document_url
        ? [
            {
              name: invoiceDispatchDraft.document_name || "Invoice",
              url: invoiceDispatchDraft.document_url,
            },
          ]
        : [],
    [invoiceDispatchDraft]
  );

  /* "Send for SCC Approval" on L&T's "SO sent for SCC" column header, for the cards ticked there, opens one
     SCC approval email draft covering all of them. */
  const [showSccApprovalEmailModal, setShowSccApprovalEmailModal] = useState(false);
  const [selectedSccApprovalCards, setSelectedSccApprovalCards] = useState([]);
  const [sccApprovalDraft, setSccApprovalDraft] = useState(null);
  const [isSendingSccApproval, setIsSendingSccApproval] = useState(false);
  // Request cards ({call_id, card_id, sales_order_ids?}) the draft was built from; sent back as-is on send.
  const [sccApprovalRequestCards, setSccApprovalRequestCards] = useState([]);
  const [sccPickerCards, setSccPickerCards] = useState([]);
  const [isLoadingSccDraft, setIsLoadingSccDraft] = useState(false);

  const openSccApprovalDraft = useCallback(async (sccCards, requestCards) => {
    let data;
    try {
      ({ data } = await daService.getSccApprovalEmailDraft(requestCards));
    } catch (error) {
      data = error?.response?.data;
    }
    if (data?.status !== "success" || !data?.data) {
      notify(data?.message || "Failed to load SCC approval email draft", "error");
      return false;
    }
    setSccApprovalDraft(data.data);
    setSccApprovalRequestCards(requestCards);
    setSelectedSccApprovalCards(sccCards);
    setShowSccApprovalEmailModal(true);
    return true;
  }, []);

  const handleColumnSendSccApproval = useCallback(
    async (cards) => {
      const sccCards = (cards || []).filter((card) => card.callId);
      if (!sccCards.length) {
        notify("The selected cards have no call to send for SCC approval", "error");
        return;
      }
      // A card with 2+ SOs lets staff choose which to send; read each card's own SOs from action_state.
      const states = await Promise.all(
        sccCards.map((card) =>
          daService
            .getActionState(Number(card.callId), Number(card.id))
            .then(({ data }) => data?.data)
            .catch(() => null)
        )
      );
      const pickerCards = sccCards.map((card, index) => ({
        card_id: Number(card.id),
        title: card.title || card.name || `Card ${card.id}`,
        sales_orders: states[index]?.sales_orders ?? [],
      }));
      const requestCards = sccCards.map((card) => ({ call_id: Number(card.callId), card_id: Number(card.id) }));
      // One card with 2+ sales orders opens the picker, and it then lists every ticked card.
      if (pickerCards.some((card) => card.sales_orders.length >= 2)) {
        setSelectedSccApprovalCards(sccCards);
        setSccApprovalRequestCards(requestCards);
        setSccPickerCards(pickerCards);
        return;
      }
      await openSccApprovalDraft(sccCards, requestCards);
    },
    [openSccApprovalDraft]
  );

  const handleCloseSccPicker = useCallback(() => {
    setSccPickerCards([]);
    setSelectedSccApprovalCards([]);
  }, []);

  const handleConfirmSccPicker = useCallback(
    async (selectedBySoCard) => {
      setIsLoadingSccDraft(true);
      try {
        // A card with nothing ticked is left out of this email.
        const requestCards = sccApprovalRequestCards
          .filter((card) => selectedBySoCard[card.card_id]?.length)
          .map((card) => ({ ...card, sales_order_ids: selectedBySoCard[card.card_id] }));
        const requestIds = requestCards.map((card) => card.card_id);
        const sccCards = selectedSccApprovalCards.filter((card) => requestIds.includes(Number(card.id)));
        if (await openSccApprovalDraft(sccCards, requestCards)) setSccPickerCards([]);
      } finally {
        setIsLoadingSccDraft(false);
      }
    },
    [sccApprovalRequestCards, selectedSccApprovalCards, openSccApprovalDraft]
  );

  const handleCloseSccApprovalEmail = useCallback(() => {
    setShowSccApprovalEmailModal(false);
    setSelectedSccApprovalCards([]);
    setSccApprovalDraft(null);
    setSccApprovalRequestCards([]);
  }, []);

  /* Sends the SCC approval email; the backend moves the cards (or splits off a new card) to "SCC received". */
  const handleSendSccApprovalEmail = useCallback(
    async (emailData) => {
      if (!sccApprovalRequestCards.length) {
        notify("Cards not found", "error");
        return;
      }

      const formData = new FormData();
      formData.append("cards", JSON.stringify(sccApprovalRequestCards));
      formData.append("to", emailData?.to ?? "");
      formData.append("cc", emailData?.cc ?? "");
      formData.append("subject", emailData?.subject ?? "");
      formData.append("body", emailData?.message ?? "");
      (emailData?.attachments || []).forEach((file) => formData.append("attachments[]", file));

      setIsSendingSccApproval(true);
      try {
        let data;
        try {
          ({ data } = await daService.sendSccApprovalEmail(formData));
        } catch (error) {
          data = error?.response?.data;
        }
        if (data?.status !== "success") {
          notify(data?.message || "Failed to send SCC approval email", "error");
          return;
        }
        notify(data.message || "SCC approval email sent successfully", "success");
        selectedSccApprovalCards.forEach((card) => removeCardSelectionId(card.id));
        handleCloseSccApprovalEmail();
        // A partial send creates a new card, so reload the board instead of patching positions.
        refetchBoard?.();
      } finally {
        setIsSendingSccApproval(false);
      }
    },
    [
      sccApprovalRequestCards,
      selectedSccApprovalCards,
      removeCardSelectionId,
      handleCloseSccApprovalEmail,
      refetchBoard,
    ]
  );

  /* "Submit by Email" on the BGP and Lamprell Saudi "Submit by Email" column header, for the cards ticked there, opens one
     invoice submission email draft covering all of them. */
  const [showInvoiceSubmissionEmailModal, setShowInvoiceSubmissionEmailModal] = useState(false);
  const [selectedInvoiceSubmissionCards, setSelectedInvoiceSubmissionCards] = useState([]);
  const [invoiceSubmissionDraft, setInvoiceSubmissionDraft] = useState(null);
  const [isSendingInvoiceSubmission, setIsSendingInvoiceSubmission] = useState(false);

  const handleColumnSubmitByEmail = useCallback(async (cards) => {
    const submissionCards = (cards || []).filter((card) => card.callId);
    if (!submissionCards.length) {
      notify("The selected cards have no call to submit by email", "error");
      return;
    }
    let data;
    try {
      ({ data } = await daService.getInvoiceSubmissionDraft(
        submissionCards.map((card) => Number(card.callId)),
        submissionCards.map((card) => Number(card.id))
      ));
    } catch (error) {
      data = error?.response?.data;
    }
    if (data?.status !== "success" || !data?.data) {
      notify(data?.message || "Failed to load invoice submission email draft", "error");
      return;
    }
    setInvoiceSubmissionDraft(data.data);
    setSelectedInvoiceSubmissionCards(submissionCards);
    setShowInvoiceSubmissionEmailModal(true);
  }, []);

  const handleCloseInvoiceSubmissionEmail = useCallback(() => {
    setShowInvoiceSubmissionEmailModal(false);
    setSelectedInvoiceSubmissionCards([]);
    setInvoiceSubmissionDraft(null);
  }, []);

  /* Sends the invoice submission email; the backend moves the sent cards on. */
  const handleSendInvoiceSubmissionEmail = useCallback(
    async (emailData) => {
      const draftCards = invoiceSubmissionDraft?.cards?.length
        ? invoiceSubmissionDraft.cards
        : selectedInvoiceSubmissionCards.map((card) => ({ call_id: card.callId, card_id: card.id }));
      if (!draftCards.length) {
        notify("Cards not found", "error");
        return;
      }

      const formData = new FormData();
      formData.append("call_ids", draftCards.map((card) => card.call_id).join(","));
      formData.append("card_ids", draftCards.map((card) => card.card_id).join(","));
      if (invoiceSubmissionDraft?.stage_document_id != null) {
        formData.append("stage_document_id", invoiceSubmissionDraft.stage_document_id);
      }
      formData.append("to", emailData?.to ?? "");
      formData.append("cc", emailData?.cc ?? "");
      formData.append("subject", emailData?.subject ?? "");
      formData.append("body", emailData?.message ?? "");
      (emailData?.attachments || []).forEach((file) => formData.append("attachments[]", file));

      setIsSendingInvoiceSubmission(true);
      try {
        let data;
        try {
          ({ data } = await daService.sendInvoiceSubmission(formData));
        } catch (error) {
          data = error?.response?.data;
        }
        if (data?.status !== "success") {
          notify(data?.message || "Failed to send invoice submission email", "error");
          return;
        }
        notify(data.message || "Invoice submission email sent successfully", "success");
        /* The backend builds the hard copies zip (sheet and dispatch document); it is downloaded, then the
           sent cards are refreshed to their new column. */
        const { hard_copies_zip: hardCopiesZip } = data.data ?? {};
        if (hardCopiesZip?.url) await downloadDocument(hardCopiesZip);
        /* The backend has moved the cards, so their local batch column overrides go and the board draws
           them where get_full_board now says they are. */
        clearCardColumns(
          [...(data.data?.moved_to_dispatch_hard_copies ?? []), ...(data.data?.card_positions ?? [])].map(
            (movedCard) => movedCard.card_id
          )
        );
        selectedInvoiceSubmissionCards.forEach((card) => removeCardSelectionId(card.id));
        handleCloseInvoiceSubmissionEmail();
        refetchBoard?.();
      } finally {
        setIsSendingInvoiceSubmission(false);
      }
    },
    [
      invoiceSubmissionDraft,
      selectedInvoiceSubmissionCards,
      removeCardSelectionId,
      handleCloseInvoiceSubmissionEmail,
      clearCardColumns,
      refetchBoard,
    ]
  );

  /* The invoice document the backend already holds for the email, shown under its document name. */
  const invoiceSubmissionDocuments = useMemo(
    () =>
      invoiceSubmissionDraft?.document_url
        ? [
            {
              name: invoiceSubmissionDraft.document_name || "Invoice",
              url: invoiceSubmissionDraft.document_url,
            },
          ]
        : [],
    [invoiceSubmissionDraft]
  );

  /* The zip the backend already holds for the email, shown under its document name. */
  const sccApprovalDocuments = useMemo(
    () =>
      (sccApprovalDraft?.attachments || [])
        .filter((attachment) => attachment?.url)
        .map((attachment) => ({ name: attachment.name || "Attachment", url: attachment.url })),
    [sccApprovalDraft]
  );

  /* "Merge Invoice" on the "AR Invoices Issued" column header merges the ticked cards' confirmed
     AR invoices into one PDF via da/merge_ar_invoices, then shows the merged file in a new window. */
  const [isMergingInvoices, setIsMergingInvoices] = useState(false);

  const handleColumnMergeInvoice = useCallback(
    async (cards) => {
      if (!cards?.length || isMergingInvoices) return;
      const mergeCards = cards
        .filter((card) => card.callId)
        .map((card) => ({ call_id: Number(card.callId), card_id: Number(card.id) }));
      if (!mergeCards.length) {
        notify("The selected cards have no call to merge invoices for", "error");
        return;
      }

      /* Opened while still inside the click so the browser does not block it as a popup; the merged
         PDF is loaded into it once the response arrives. */
      const mergedWindow = window.open("", "_blank");
      if (mergedWindow) {
        mergedWindow.opener = null;
        mergedWindow.document.title = "Merge Invoice";
        mergedWindow.document.body.textContent = "Merging invoices...";
      }

      setIsMergingInvoices(true);
      try {
        let data;
        try {
          ({ data } = await daService.mergeArInvoices({ cards: mergeCards }));
        } catch (error) {
          data = error?.response?.data;
        }
        if (data?.status !== "success" || !data.data?.merged_url) {
          mergedWindow?.close();
          notify(data?.message || "Failed to merge invoices", "error");
          return;
        }
        const { invoice_count: invoiceCount, merged_page_count: pageCount, merged_url: mergedUrl } =
          data.data ?? {};
        notify(
          `${invoiceCount ?? mergeCards.length} ${invoiceCount === 1 ? "invoice" : "invoices"} merged${
            pageCount ? ` (${pageCount} ${pageCount === 1 ? "page" : "pages"})` : ""
          }`,
          "success"
        );
        /* Downloads the merged PDF, then shows it in the new tab. The file sits on another origin, so it
           is fetched as a blob first: a plain download link to it would only navigate. While the uploads
           folder sends no CORS header the fetch fails, and the new tab alone shows the file. */
        try {
          const response = await fetch(mergedUrl);
          if (response.ok) {
            downloadFile({
              link: URL.createObjectURL(await response.blob()),
              fileName: decodeURIComponent(mergedUrl.split("/").pop()) || "Merged_Invoices.pdf",
            });
          }
        } catch {
          /* The new tab below still shows the merged PDF. */
        }
        if (mergedWindow) mergedWindow.location.href = mergedUrl;
        else window.open(mergedUrl, "_blank", "noopener,noreferrer");
        cards.forEach((card) => removeCardSelectionId(card.id));
        refetchBoard?.();
      } finally {
        setIsMergingInvoices(false);
      }
    },
    [isMergingInvoices, removeCardSelectionId, refetchBoard]
  );

  /* "Download Invoices" on the "Ready for Dispatch" column header downloads the ticked cards' invoice PDF and
     XML files as the zip da/portal_files returns. That call moves the cards to "To be Uploaded to the Portal"
     itself (moved_to_be_uploaded), so the board is only refetched. */
  const [isDownloadingInvoices, setIsDownloadingInvoices] = useState(false);

  /* "Upload Dispatch Proof" on the "Uploaded to Portal" column header, for the one card ticked there. There is
     no review or confirm: the card moves on to the next column straight after the upload, so the board is
     only refetched. */
  const [showDispatchProofUploadModal, setShowDispatchProofUploadModal] = useState(false);
  const [selectedDispatchProofUploadCards, setSelectedDispatchProofUploadCards] = useState([]);
  const [isUploadingDispatchProof, setIsUploadingDispatchProof] = useState(false);
  const [dispatchProofUploadProgress, setDispatchProofUploadProgress] = useState(null);
  const isLntDispatchProofUpload = useCallback(
    (cards) =>
      cards.some((card) => {
        const boardCard = cardsById[card.id];
        const workflow = workflows.find((wf) => String(wf.id) === String(boardCard?.workflow_id));
        const columnTitle = workflow?.columns?.[boardCard?.columnId]?.title;
        return isLntWorkflow(workflow) || isLntReadyToSubmit(workflow?.title, columnTitle) || isBgpReadyToSubmit(workflow?.title, columnTitle);
      }),
    [workflows, cardsById]
  );

  /* A "Ready to Submit" proof the backend rejects (no signature) leaves the card in its column, so the board is
     reloaded to turn it red. */
  const isBgpReadyToSubmitUpload = useCallback(
    (cards) =>
      cards.some((card) => {
        const boardCard = cardsById[card.id];
        const workflow = workflows.find((wf) => String(wf.id) === String(boardCard?.workflow_id));
        return isBgpReadyToSubmit(workflow?.title, workflow?.columns?.[boardCard?.columnId]?.title, boardCard?.swimlaneTitle);
      }),
    [workflows, cardsById]
  );

  const isMultiCardDispatchProofUpload = useCallback(
    (cards) =>
      cards.some((card) => {
        const boardCard = cardsById[card.id];
        const workflow = workflows.find((wf) => String(wf.id) === String(boardCard?.workflow_id));
        return isMultiCardDispatchProofColumn(workflow, workflow?.columns?.[boardCard?.columnId]?.title);
      }),
    [workflows, cardsById]
  );

  const isSingleFileDispatchProofUpload = useCallback(
    (cards) =>
      cards.some((card) => {
        const boardCard = cardsById[card.id];
        const workflow = workflows.find((wf) => String(wf.id) === String(boardCard?.workflow_id));
        return isLamprellAlgihazDispatchProofColumn(workflow, workflow?.columns?.[boardCard?.columnId]?.title);
      }),
    [workflows, cardsById]
  );

  const handleUploadDispatchProofClick = useCallback((cards) => {
    if (!cards?.length) return;
    setSelectedDispatchProofUploadCards(cards);
    setShowDispatchProofUploadModal(true);
  }, []);

  const handleCloseDispatchProofUpload = useCallback(() => {
    setShowDispatchProofUploadModal(false);
    setSelectedDispatchProofUploadCards([]);
  }, []);

  /* Files go in chunks of DISPATCH_PROOF_FILES_PER_REQUEST. Each response says where the cards it placed a proof
     on now sit (card_positions): the backend moves them on by itself, there is no review or confirm. */
  const handleUploadDispatchProof = useCallback(
    async ({ [DISPATCH_PROOF_FIELD_NAME]: proofs = [] }) => {
      const cards = selectedDispatchProofUploadCards;
      const callIds = getBatchCallIds({ cards });
      if (!callIds.length) {
        notify("The selected cards have no call to upload dispatch proofs for", "error");
        return;
      }

      const chunks = [];
      for (let start = 0; start < proofs.length; start += DISPATCH_PROOF_FILES_PER_REQUEST) {
        chunks.push(proofs.slice(start, start + DISPATCH_PROOF_FILES_PER_REQUEST));
      }
      const cardPositions = [];
      const notPlacedFiles = [];
      let stillWaiting = [];
      let receivedCount = 0;
      let failedMessage = null;

      setIsUploadingDispatchProof(true);
      setDispatchProofUploadProgress({ done: 0, total: proofs.length });
      try {
        for (const chunk of chunks) {
          const formData = new FormData();
          formData.append("call_ids", callIds.join(","));
          formData.append("card_ids", cards.map((card) => card.id).join(","));
          chunk.forEach((file) => formData.append("proofs[]", file));

          let data;
          try {
            ({ data } = await daService.uploadDispatchProof(formData));
          } catch (error) {
            data = error?.response?.data;
          }
          if (data?.status !== "success") {
            failedMessage = data?.message || "Failed to upload dispatch proofs";
            break;
          }
          receivedCount += data.data?.received_files?.length ?? chunk.length;
          notPlacedFiles.push(...(data.data?.not_placed_files ?? []));
          cardPositions.push(...(data.data?.card_positions ?? []));
          /* Each answer carries its own still_waiting: the last one is the current state. */
          stillWaiting = data.data?.still_waiting ?? [];
          setDispatchProofUploadProgress((prev) => ({ ...prev, done: prev.done + chunk.length }));
        }

        if (!receivedCount) {
          notify(failedMessage || "Failed to upload dispatch proofs", "error");
          /* A "Dispatch the Hard Copies" proof without the signature is rejected and the card stays in its column;
             the board reload marks it red (signature_status "missing") so the proof can be uploaded again. */
          if (isMultiCardDispatchProofUpload(cards) || isBgpReadyToSubmitUpload(cards)) {
            handleCloseDispatchProofUpload();
            refetchBoard?.();
          }
          return;
        }
        if (failedMessage) {
          notify(
            `Uploaded ${receivedCount} of ${proofs.length} dispatch proofs, then stopped: ${failedMessage}`,
            "error"
          );
        } else if (receivedCount > notPlacedFiles.length) {
          /* A received file the backend could not place (e.g. no signature) is not a successful upload. */
          const placedCount = receivedCount - notPlacedFiles.length;
          notify(`${placedCount} dispatch ${placedCount === 1 ? "proof" : "proofs"} uploaded successfully`, "success");
        }
        cards.forEach((card) => removeCardSelectionId(card.id));
        handleCloseDispatchProofUpload();
        if (notPlacedFiles.length) {
          const details = notPlacedFiles.map((file) => {
            if (typeof file === "string") return file;
            return file?.reason ? `${file.file_name} (${file.reason})` : file?.file_name;
          });
          notify(`Could not place: ${details.join(", ")}`, "error");
        }
        /* card_positions also lists cards that stayed: count only those that left the column of a ticked card. */
        const sourceColumnIds = new Set(cards.map((card) => String(card.columnId)));
        const movedPositions = cardPositions.filter((p) => !sourceColumnIds.has(String(p.column_id)));
        const waitingInvoiceNos = stillWaiting.flatMap((w) => w?.invoice_nos ?? []);
        const waitingText = waitingInvoiceNos.length ? `. Still waiting for a proof: ${waitingInvoiceNos.join(", ")}` : "";
        if (movedPositions.length) {
          const columnName = movedPositions[0].column_name;
          notify(
            `${movedPositions.length} ${movedPositions.length === 1 ? "card" : "cards"} moved${columnName ? ` to ${columnName}` : " on"}${waitingText}`,
            "success"
          );
        } else if (waitingText) {
          notify(waitingText.slice(2), "info");
        }
        refetchBoard?.();
      } finally {
        setIsUploadingDispatchProof(false);
        setDispatchProofUploadProgress(null);
      }
    },
    [
      selectedDispatchProofUploadCards,
      getBatchCallIds,
      removeCardSelectionId,
      handleCloseDispatchProofUpload,
      isMultiCardDispatchProofUpload,
      isBgpReadyToSubmitUpload,
      refetchBoard,
    ]
  );

  const handleColumnDownloadInvoices = useCallback(
    async (cards, { moveAfterDownload = false } = {}) => {
      if (!cards?.length || isDownloadingInvoices) return;
      const downloadCards = cards
        .map((card) => ({ id: card.id, callId: card.callId ?? card.call_id ?? cardsById[card.id]?.callId }))
        .filter((card) => card.callId);
      if (!downloadCards.length) {
        notify("The selected cards have no call to download invoices for", "error");
        return;
      }

      setIsDownloadingInvoices(true);
      try {
        let data;
        try {
          ({ data } = await daService.getPortalFiles({
            call_ids: downloadCards.map((card) => Number(card.callId)),
            card_ids: downloadCards.map((card) => Number(card.id)),
          }));
        } catch (error) {
          data = error?.response?.data;
        }
        const zip = data?.data?.zip;
        if (data?.status !== "success" || !zip?.url) {
          notify(data?.message || "Failed to download invoices", "error");
          return;
        }
        downloadFile({ link: zip.url, fileName: zip.name || decodeURIComponent(zip.url.split("/").pop()) });
        const fileCount = data.data?.file_count;
        notify(`${fileCount ?? ""} ${fileCount === 1 ? "file" : "files"} downloaded`.trim(), "success");

        (data.data?.moved_to_be_uploaded ?? []).forEach((card) => removeCardSelectionId(String(card.card_id)));
        (data.data?.card_positions ?? []).forEach((card) => removeCardSelectionId(String(card.card_id)));

        /* Lamprell UAE: cards da/portal_files did not move itself (any moved_* list in its response) are moved to
           the next column with da/advance_stage once the zip is downloaded, so no card is moved twice. */
        if (moveAfterDownload) {
          const movedByBackend = new Set(
            Object.entries(data.data ?? {})
              .filter(([key, value]) => key.startsWith("moved") && Array.isArray(value))
              .flatMap(([, value]) => value.map((card) => String(card.card_id)))
          );
          const cardsToMove = downloadCards.filter((card) => !movedByBackend.has(String(card.id)));
          if (cardsToMove.length) {
            let moveData;
            try {
              ({ data: moveData } = await daService.advanceStageCards({
                cards: cardsToMove.map((card) => ({ call_id: Number(card.callId), card_id: Number(card.id) })),
              }));
            } catch (error) {
              moveData = error?.response?.data;
            }
            if (moveData?.status !== "success") {
              notify(moveData?.message || "Failed to move the cards", "error");
            } else {
              (moveData.data?.moved ?? []).forEach((card) => removeCardSelectionId(String(card.card_id)));
            }
          }
        }
        refetchBoard?.();
      } finally {
        setIsDownloadingInvoices(false);
      }
    },
    [isDownloadingInvoices, cardsById, removeCardSelectionId, refetchBoard]
  );

  /* "Move the Cards" on the "Ready for Dispatch" column header: confirm, then da/advance_stage moves the ticked
     cards to the next column (Uploaded to Portal). */
  const [showMoveCardsModal, setShowMoveCardsModal] = useState(false);
  const [selectedMoveCards, setSelectedMoveCards] = useState([]);
  const [isMovingCards, setIsMovingCards] = useState(false);

  const handleColumnMoveCards = useCallback(
    (cards) => {
      const moveCards = (cards ?? [])
        .map((card) => ({ id: card.id, callId: card.callId ?? card.call_id ?? cardsById[card.id]?.callId }))
        .filter((card) => card.callId);
      if (!moveCards.length) {
        notify("The selected cards have no call to move", "error");
        return;
      }
      setSelectedMoveCards(moveCards);
      setShowMoveCardsModal(true);
    },
    [cardsById]
  );

  const handleCloseMoveCards = useCallback(() => {
    if (isMovingCards) return;
    setShowMoveCardsModal(false);
    setSelectedMoveCards([]);
  }, [isMovingCards]);

  const handleConfirmMoveCards = useCallback(async () => {
    if (isMovingCards || !selectedMoveCards.length) return;
    setIsMovingCards(true);
    try {
      let data;
      try {
        ({ data } = await daService.advanceStageCards({
          cards: selectedMoveCards.map((card) => ({ call_id: Number(card.callId), card_id: Number(card.id) })),
        }));
      } catch (error) {
        data = error?.response?.data;
      }
      if (data?.status !== "success") {
        notify(data?.message || "Failed to move the cards", "error");
        return;
      }
      const moved = data.data?.moved ?? [];
      moved.forEach((card) => removeCardSelectionId(String(card.card_id)));
      notify(
        `${moved.length} ${moved.length === 1 ? "card" : "cards"} moved to ${data.data?.column_name ?? "the next column"}`,
        "success"
      );
      setShowMoveCardsModal(false);
      setSelectedMoveCards([]);
      refetchBoard?.();
    } finally {
      setIsMovingCards(false);
    }
  }, [isMovingCards, selectedMoveCards, removeCardSelectionId, refetchBoard]);

  /* "Consolidated" column: "Create Submission Documents" builds the ticked cards' documents into a zip via
     da/create_submission_documents and keeps the returned submission_id against the cards; the Final
     Submission Email (drafted by da/submission_email_draft) then opens right after. */
  const setSubmissionId = useBatchMoveStore((state) => state.setSubmissionId);
  const clearSubmissionId = useBatchMoveStore((state) => state.clearSubmissionId);
  const [isCreatingSubmissionDocuments, setIsCreatingSubmissionDocuments] = useState(false);
  const [showFinalSubmissionEmailModal, setShowFinalSubmissionEmailModal] = useState(false);
  const [selectedFinalSubmission, setSelectedFinalSubmission] = useState(null);
  const [isSendingFinalSubmission, setIsSendingFinalSubmission] = useState(false);

  /* Loads the submission's email draft and opens the Final Submission Email for its cards. */
  const openFinalSubmissionEmail = useCallback(
    async (submissionId, cards) => {
      let data;
      try {
        ({ data } = await daService.getSubmissionEmailDraft(submissionId));
      } catch (error) {
        data = error?.response?.data;
      }
      if (data?.status !== "success") {
        /* A stale submission (cards regrouped, already submitted, or moved on) has to be created again. */
        clearSubmissionId(submissionId);
        notify(data?.message || "Failed to load the final submission email", "error");
        refetchBoard?.();
        return;
      }
      setSelectedFinalSubmission({ submissionId, cards, draft: data.data ?? {} });
      setShowFinalSubmissionEmailModal(true);
    },
    [clearSubmissionId, refetchBoard]
  );

  /* The consolidated invoice number is generated by the backend, so nothing is asked for here. */
  const handleColumnPrepareSubmission = useCallback(
    async (cards, { openEmail = true } = {}) => {
      if (!cards?.length || isCreatingSubmissionDocuments) return;
      const submissionCards = cards
        .filter((card) => card.callId)
        .map((card) => ({ call_id: Number(card.callId), card_id: Number(card.id) }));
      if (!submissionCards.length) {
        notify("The selected cards have no call to create submission documents for", "error");
        return;
      }

      setIsCreatingSubmissionDocuments(true);
      try {
        let data;
        try {
          ({ data } = await daService.createSubmissionDocuments({ cards: submissionCards }));
        } catch (error) {
          data = error?.response?.data;
        }
        const { submission_id: submissionId, inv_no: invoiceNo, zip_url: zipUrlField, zip, moved } = data?.data ?? {};
        const zipUrl = zipUrlField ?? zip?.url;
        if (data?.status !== "success" || submissionId == null) {
          notify(data?.message || "Failed to create submission documents", "error");
          return;
        }
        /* A zip is always downloaded, so a plain link to it saves the file without leaving the board. */
        if (zipUrl) {
          downloadFile({ link: zipUrl, fileName: zip?.name || decodeURIComponent(zipUrl.split("/").pop()) || "Submission_Documents.zip" });
        }
        /* Lamprell Algihaz: no final submission email; the backend moves the cards to the next column. */
        if (!openEmail) {
          (moved ?? submissionCards).forEach((card) => removeCardSelectionId(String(card.card_id)));
          notify(
            invoiceNo ? `Documents created (Invoice No ${invoiceNo})` : "Documents created",
            "success"
          );
          refetchBoard?.();
          return;
        }
        setSubmissionId(
          submissionCards.map((card) => card.card_id),
          submissionId
        );
        notify(
          invoiceNo ? `Submission documents created (Invoice No ${invoiceNo})` : "Submission documents created",
          "success"
        );
        /* The zip is saved, so the Final Submission Email follows straight away for the same cards. */
        await openFinalSubmissionEmail(submissionId, cards);
      } finally {
        setIsCreatingSubmissionDocuments(false);
      }
    },
    [isCreatingSubmissionDocuments, setSubmissionId, openFinalSubmissionEmail, removeCardSelectionId, refetchBoard]
  );

  /* Cards whose documents are already created: reopens the Final Submission Email for their saved
     submission_id without creating the documents again. Ticked cards from different submissions are
     sent one submission at a time (the first card's). */
  const submissionIdByCardId = useBatchMoveStore((state) => state.submissionIdByCardId);
  const handleColumnSendSubmission = useCallback(
    async (cards) => {
      const submissionId = submissionIdByCardId[String(cards?.[0]?.id)];
      if (submissionId == null || isCreatingSubmissionDocuments) return;
      const submissionCards = cards.filter(
        (card) => String(submissionIdByCardId[String(card.id)]) === String(submissionId)
      );

      setIsCreatingSubmissionDocuments(true);
      try {
        await openFinalSubmissionEmail(submissionId, submissionCards);
      } finally {
        setIsCreatingSubmissionDocuments(false);
      }
    },
    [submissionIdByCardId, isCreatingSubmissionDocuments, openFinalSubmissionEmail]
  );

  const handleCloseFinalSubmissionEmail = useCallback(() => {
    if (isSendingFinalSubmission) return;
    setShowFinalSubmissionEmailModal(false);
    setSelectedFinalSubmission(null);
  }, [isSendingFinalSubmission]);

  const handleSendFinalSubmissionEmail = useCallback(
    async ({ to, cc, subject, message, fieldFiles }) => {
      if (!selectedFinalSubmission) return;
      const { submissionId, cards } = selectedFinalSubmission;
      const formData = new FormData();
      formData.append("submission_id", submissionId);
      formData.append("to", to);
      if (cc?.trim()) formData.append("cc", cc);
      formData.append("subject", subject);
      formData.append("body", message);
      (fieldFiles?.signed_letter ?? []).forEach((file) => formData.append("signed_letter", file));
      (fieldFiles?.approved_se_sheet ?? []).forEach((file) => formData.append("approved_se_sheet[]", file));
      (fieldFiles?.approved_se_copies ?? []).forEach((file) => formData.append("approved_se_copies[]", file));
      (fieldFiles?.consolidated_invoice ?? []).forEach((file) => formData.append("consolidated_invoice[]", file));
      (fieldFiles?.merged_invoices ?? []).forEach((file) => formData.append("merged_invoices[]", file));

      setIsSendingFinalSubmission(true);
      try {
        let data;
        try {
          ({ data } = await daService.sendSubmissionEmail(formData));
        } catch (error) {
          data = error?.response?.data;
        }
        if (data?.status !== "success") {
          notify(data?.message || "Failed to send the final submission email", "error");
          return;
        }
        const movedCount = data.data?.moved_to_submitted?.length ?? cards.length;
        notify(
          `Final submission sent. ${movedCount} ${movedCount === 1 ? "card" : "cards"} moved to Submitted Invoices`,
          "success"
        );
        clearSubmissionId(submissionId);
        cards.forEach((card) => removeCardSelectionId(card.id));
        setShowFinalSubmissionEmailModal(false);
        setSelectedFinalSubmission(null);
        refetchBoard?.();
      } finally {
        setIsSendingFinalSubmission(false);
      }
    },
    [selectedFinalSubmission, clearSubmissionId, removeCardSelectionId, refetchBoard]
  );

  const finalSubmissionDraft = selectedFinalSubmission?.draft;
  const isMergedInvoicesAttachment = useCallback(
    (attachment) =>
      attachment?.url === finalSubmissionDraft?.merged_invoices?.url || /^merged_invoices/i.test(attachment?.name ?? ""),
    [finalSubmissionDraft]
  );
  /* The draft's generated covering letter (to sign), consolidated invoice and the batch's approved SE sheet
     open from their own rows. */
  const finalSubmissionFileFields = useMemo(() => {
    const attachments = (finalSubmissionDraft?.attachments ?? []).filter((attachment) => attachment?.url);
    return FINAL_SUBMISSION_FILE_FIELDS.map((field) => {
      if (field.name === "merged_invoices") {
        const document = attachments.find((attachment) => isMergedInvoicesAttachment(attachment));
        return document ? { ...field, document } : field;
      }
      const draftFile = FINAL_SUBMISSION_DRAFT_FILES[field.name];
      const document = draftFile && attachments.find((attachment) => isDraftFile(draftFile, attachment));
      return document ? { ...field, document } : field;
    });
  }, [finalSubmissionDraft, isMergedInvoicesAttachment]);

  /* Draft attachments that have no row of their own are listed as plain attachments. */
  const finalSubmissionDocuments = useMemo(
    () =>
      (finalSubmissionDraft?.attachments ?? []).filter(
        (attachment) =>
          attachment?.url &&
          !isMergedInvoicesAttachment(attachment) &&
          !Object.values(FINAL_SUBMISSION_DRAFT_FILES).some((draftFile) => isDraftFile(draftFile, attachment))
      ),
    [finalSubmissionDraft, isMergedInvoicesAttachment]
  );

  /* Creates the batch on the backend from the ticked Backlog cards. The backend issues the batch
     number (e.g. Sep_26_Batch1) and returns it as batch_number. */
  const handleConfirmBatch = useCallback(async () => {
    const batchCards = selectedBatchCardIds
      .map((id) => cardsById[id])
      .filter((card) => card?.callId);
    if (batchCards.length === 0) {
      notify("Select at least one card with a call to create a batch", "error");
      setShowBatchConfirmModal(false);
      return;
    }

    const cards = batchCards.map((card) => ({ call_id: Number(card.callId), card_id: Number(card.id) }));
    setIsCreatingBatch(true);
    try {
      let data;
      try {
        ({ data } = await daService.createHubBatch({ cards }));
      } catch (error) {
        data = error?.response?.data;
      }

      if (data?.status !== true) {
        notify(data?.message || "Failed to create batch", "error");
        return;
      }

      /* The backend picks the target column by category (Crewing/Port Call) and returns it as
         column_id; column keys on the board are String(column_id). */
      moveCardsToColumn(
        batchCards.map((card) => card.id),
        data.column_id != null ? String(data.column_id) : selectedBatchTargetColumn,
        data.batch_number,
        data.batch_id
      );
      notify(
        data.column_name
          ? `Batch ${data.batch_number} created and moved to ${data.column_name}`
          : `Batch ${data.batch_number} created`,
        "success"
      );
      setShowBatchConfirmModal(false);
      selectedBatchCardIds.forEach((id) => removeCardSelectionId(id));
      if (shouldReloadAfterBatch) refetchBoard?.();
    } finally {
      setIsCreatingBatch(false);
    }
  }, [
    selectedBatchCardIds,
    cardsById,
    moveCardsToColumn,
    selectedBatchTargetColumn,
    removeCardSelectionId,
    shouldReloadAfterBatch,
    refetchBoard,
  ]);

  const handleToggleCardSelection = useCallback(
    (card) => toggleCardSelectionId(card.id),
    [toggleCardSelectionId]
  );

  /* Click-and-drag "paint" selection (Excel-style): mousedown on a card's checkbox flips it and
     starts a drag; every other card the pointer then enters is set to match that same target
     state, so a single drag can select or deselect a whole run of cards. `isDraggingRef`/
     `dragValueRef` are refs (not state) since they only need to be read from event handlers and
     must never trigger a re-render mid-drag. */
  const isDraggingRef = useRef(false);
  const dragValueRef = useRef(false);

  const handleCardSelectDragStart = useCallback(
    (card) => {
      const nextSelected = !selectedCardIds.includes(card.id);
      isDraggingRef.current = true;
      dragValueRef.current = nextSelected;
      setCardSelectionId(card.id, nextSelected);
    },
    [selectedCardIds, setCardSelectionId]
  );

  const handleCardSelectDragEnter = useCallback(
    (card) => {
      if (!isDraggingRef.current) return;
      setCardSelectionId(card.id, dragValueRef.current);
    },
    [setCardSelectionId]
  );

  useEffect(() => {
    const endDrag = () => {
      isDraggingRef.current = false;
    };
    window.addEventListener("mouseup", endDrag);
    return () => window.removeEventListener("mouseup", endDrag);
  }, []);

  const { marqueeRef, handleMarqueeMouseDown } = useKanbanMarqueeSelect({
    selectedCardIds,
    onSelectionChange: setSelectedCardIds,
  });

  /* Outside L&T (which uploads dispatch proofs in bulk) and the BGP / Lamprell Saudi "Dispatch the Hard Copies" (one proof for
     several cards), "Uploaded to Portal" takes one dispatch proof per card, so only one card there can stay
     ticked: the most recently ticked one wins, whichever way it was ticked (click, drag or marquee). */
  useEffect(() => {
    const portalCardIds = selectedCardIds.filter((id) => {
      const card = cardsById[id];
      const workflow = workflows.find((wf) => String(wf.id) === String(card?.workflow_id));
      return (
        card &&
        !isLntWorkflow(workflow) &&
        !isMultiCardDispatchProofColumn(workflow, workflow?.columns?.[card.columnId]?.title) &&
        isUploadedToPortalColumnTitle(workflow?.columns?.[card.columnId]?.title)
      );
    });
    if (portalCardIds.length < 2) return;
    portalCardIds.slice(0, -1).forEach((id) => removeCardSelectionId(id));
  }, [selectedCardIds, cardsById, workflows, removeCardSelectionId]);

  /* POSH requests the PO, uploads it and sends the invoice one card at a time, so only one card per POSH
     PO column can stay ticked: the most recently ticked one wins. */
  useEffect(() => {
    const cardIdsByColumn = {};
    selectedCardIds.forEach((id) => {
      const card = cardsById[id];
      const workflow = workflows.find((wf) => String(wf.id) === String(card?.workflow_id));
      const columnTitle = workflow?.columns?.[card.columnId]?.title;
      /* Subsea 7 (final invoice) and POSH Saudi (PO request) take one card at a time from the DA Supervisor
         "Invoice Issued" column; their lanes are keyed apart so L&T's multi-card download there is untouched. */
      const isOneCardInvoiceIssuedCard =
        card &&
        isDaSupervisorWorkflow(workflow?.title) &&
        isLntInvoiceIssued(workflow?.title, columnTitle) &&
        (isSubseaSwimlane({ title: card.swimlaneTitle }) || isPoshSaudiSwimlane({ title: card.swimlaneTitle }));
      if (!card || !(isPoshOneCardColumn(workflow, columnTitle) || isOneCardInvoiceIssuedCard)) return;
      const laneKey = isOneCardInvoiceIssuedCard ? `:${card.swimlaneTitle}` : "";
      (cardIdsByColumn[`${workflow.id}:${card.columnId}${laneKey}`] ??= []).push(id);
    });
    Object.values(cardIdsByColumn).forEach((ids) => {
      ids.slice(0, -1).forEach((id) => removeCardSelectionId(id));
    });
  }, [selectedCardIds, cardsById, workflows, removeCardSelectionId]);

  // Drop any selected id that disappears from the board (moved/removed by a refetch).
  useEffect(() => {
    const staleIds = selectedCardIds.filter((id) => !cardsById[id]);
    staleIds.forEach((id) => removeCardSelectionId(id));
  }, [cardsById, selectedCardIds, removeCardSelectionId]);
  const handleCreateCard = useCallback(() => {
    // ADD_CARD no longer has a VIEW action — it's gated by its granular
    // Basic fields / Email actions instead.
    if (
      !hasAnyPermission(
        [PERMISSION_ACTIONS.BASIC_FIELDS, PERMISSION_ACTIONS.EMAIL].map((actionKey) => ({
          moduleKey: PERMISSION_MODULES.KANBAN_CARD,
          submoduleKey: PERMISSION_SUBMODULES.ADD_CARD,
          actionKey,
        }))
      )
    ) {
      return;
    }
    const newCard = createNewCardDraft(contextMenuColumn?.color, contextMenuLaneId);
    setSelectedCard(newCard);
    setIsAddMode(true);
    setAddTargetWorkflowId(null);
  }, [contextMenuColumn, contextMenuLaneId, setSelectedCard, setIsAddMode, setAddTargetWorkflowId, hasAnyPermission]);

  const handleWorkflowColumnHeightChange = useCallback(
    (columnId, height, laneId) => {
      handleColumnHeightChange(workflows, columnId, height, laneId);
    },
    [handleColumnHeightChange, workflows]
  );

  useEffect(() => {
    const handleClickOutside = () => {
      if (contextMenu) {
        handleCloseContextMenu();
      }
    };

    if (contextMenu) {
      document.addEventListener("click", handleClickOutside);
      return () => {
        document.removeEventListener("click", handleClickOutside);
      };
    }
    return undefined;
  }, [contextMenu, handleCloseContextMenu]);

  useEffect(() => {
    const handleClickOutside = () => {
      if (accordionMenu) {
        handleCloseAccordionMenu();
      }
    };

    if (accordionMenu) {
      document.addEventListener("click", handleClickOutside);
      return () => {
        document.removeEventListener("click", handleClickOutside);
      };
    }
    return undefined;
  }, [accordionMenu, handleCloseAccordionMenu]);

  const selectedCardWorkflow = useMemo(() => {
    if (!selectedCard) return null;
    return findWorkflowByCardId(workflows, selectedCard.id);
  }, [selectedCard, workflows]);

  const addModeCardWorkflow = useMemo(
    () =>
      getAddModeCardFormWorkflow(
        workflows,
        isAddMode,
        selectedCardWorkflow,
        addTargetWorkflowId
      ),
    [workflows, isAddMode, selectedCardWorkflow, addTargetWorkflowId]
  );

  const columnsForCardForm = addModeCardWorkflow?.columns;
  const columnOrderForCardForm = addModeCardWorkflow?.columnOrder;

  if (showWorkspaces) {
    return <Workspaces />;
  }

  return (
    <CardMenuContext.Provider value={cardMenu}>
    <div
      className={
        isDarkMode ? "kanban-board-wrapper kanban-board-wrapper-dark" : "kanban-board-wrapper"
      }
    >
      {boardLoadError && !isOperatorBoard && (
        <div
          className="kanban-board-load-banner"
          role="status"
          style={{
            padding: "8px 16px",
            fontSize: 13,
            color: "var(--text-primary)",
            background: "var(--bg-secondary)",
            borderBottom: "1px solid var(--color-warning)",
          }}
        >
          {boardLoadError}
        </div>
      )}
      <div style={{ position: "relative" }} onMouseDown={handleMarqueeMouseDown}>
        <div ref={marqueeRef} className="kanban-marquee-select" aria-hidden="true" />
        {/* One shared tooltip for every Level 4 (minimal) card tile — cheaper than one per card */}
        <Tooltip id={MINIMAL_CARD_TOOLTIP_ID} place="top" className="kanban-card-minimal-tooltip" />
        {boardLoading && !isOperatorBoard && (
          <div
            aria-busy="true"
            aria-live="polite"
            className={
              isDarkMode
                ? "kanban-board-loader-overlay kanban-board-loader-overlay-dark"
                : "kanban-board-loader-overlay"
            }
          >
            <div className="kanban-board-loader">
              <div className="kanban-board-spinner" />
              <div className="kanban-board-loader-text">Loading board...</div>
            </div>
          </div>
        )}
        <KanbanBoardContent
          boardId={selectedBoardId}
          workflows={visibleWorkflows}
          cardsById={cardsById}
          boardLoading={boardLoading}
          suppressEmptyMessage={isOperatorBoard}
          expandedWorkflows={expandedWorkflows}
          collapsedColumns={collapsedColumns}
          maxColumnHeights={maxColumnHeights}
          createDragEndHandler={createDragEndHandler}
          onSelectCard={handleSelectCard}
          onColumnHeaderClick={handleColumnHeaderClick}
          onColumnBatchAction={handleColumnBatchAction}
          onBatchSendSeRequest={handleBatchSendSeRequest}
          onBatchUploadSeApproval={handleBatchUploadSeApproval}
          onBatchUploadInvoice={handleBatchUploadInvoice}
          onBatchRequestPo={handleBatchRequestPo}
          onColumnRequestPo={handleColumnRequestPo}
          onColumnUploadInvoice={handleColumnUploadInvoice}
          onColumnUploadPos={handleColumnUploadPos}
          onUploadSrf={handleUploadSrfClick}
          onUploadSccDocuments={handleUploadSccDocumentsClick}
          onColumnSendInvoice={handleColumnSendInvoice}
          onColumnSendSccApproval={handleColumnSendSccApproval}
          onColumnSubmitByEmail={handleColumnSubmitByEmail}
          onColumnMergeInvoice={handleColumnMergeInvoice}
          onColumnDownloadInvoices={handleColumnDownloadInvoices}
          onColumnMoveCards={handleColumnMoveCards}
          onUploadDispatchProof={handleUploadDispatchProofClick}
          onColumnPrepareSubmission={handleColumnPrepareSubmission}
          onColumnSendSubmission={handleColumnSendSubmission}
          onContextMenu={handleColumnContextMenu}
          onHeightChange={handleWorkflowColumnHeightChange}
          onToggleWorkflow={handleToggleWorkflow}
          onAccordionMenuClick={handleAccordionMenuClick}
          isDarkMode={isDarkMode}
          layoutView={layoutView}
          selectedActionCardIds={selectedCardIds}
          onToggleCardSelect={handleToggleCardSelection}
          onCardSelectDragStart={handleCardSelectDragStart}
          onCardSelectDragEnter={handleCardSelectDragEnter}
          cardScopeByWorkflow={cardScopeByWorkflow}
          cardScopeLoadingByWorkflow={cardScopeLoadingByWorkflow}
          onCardScopeChange={handleCardScopeChange}
        />
      </div>

      <StatusConfirmationModal
        show={showBatchConfirmModal}
        statusText={`Create a batch with the ${selectedBatchCardIds.length} selected ${
          selectedBatchCardIds.length === 1 ? "card" : "cards"
        }?`}
        icon={confirmTickIcon}
        onCancel={handleCloseBatchConfirm}
        onConfirm={handleConfirmBatch}
        isLoading={isCreatingBatch}
      />

      <StatusConfirmationModal
        show={showMoveCardsModal}
        statusText={`Move the ${selectedMoveCards.length} selected ${
          selectedMoveCards.length === 1 ? "card" : "cards"
        } to the next column?`}
        icon={confirmTickIcon}
        onCancel={handleCloseMoveCards}
        onConfirm={handleConfirmMoveCards}
        isLoading={isMovingCards}
      />

      <SeCreationEmailModal
        show={showSeRequestEmailModal}
        onClose={handleCloseSeRequestEmail}
        onSend={handleSendSeRequestEmail}
        isSubmitting={isSendingSeRequestEmail}
        batchTitle={seRequestEmailDraft?.batch_number || selectedSeRequestBatch?.title || ""}
        defaultTo={seRequestEmailDraft?.recipient ?? ""}
        defaultCc={seRequestEmailDraft?.cc ?? ""}
        defaultSubject={seRequestEmailDraft?.subject ?? ""}
        defaultBody={seRequestEmailDraft?.body ?? ""}
        documentUrl={seRequestEmailDraft?.document_url ?? ""}
        allowTables
      />

      <SeCreationEmailModal
        show={showPoRequestEmailModal}
        onClose={handleClosePoRequestEmail}
        onSend={handleSendPoRequestEmail}
        isSubmitting={isSendingPoRequest}
        batchTitle={poRequestEmailDraft?.batch_number || selectedPoRequestBatch?.title || ""}
        defaultTo={poRequestEmailDraft?.to ?? ""}
        defaultCc={poRequestEmailDraft?.cc ?? ""}
        defaultSubject={poRequestEmailDraft?.subject ?? ""}
        defaultBody={poRequestEmailDraft?.body ?? ""}
        documentUrl={poRequestEmailDraft?.document_url ?? ""}
        title="PO Request Email"
        subtitle={
          selectedPoRequestBatch?.isCardRequest
            ? "Request the purchase order for the selected cards"
            : "Request the purchase order for this batch"
        }
        sendLabel="Send PO Request"
        subjectPrefix="Request for PO"
        allowTables
      />

      <SeCreationEmailModal
        show={showZamilMarinePoRequestModal}
        onClose={closeZamilMarinePoRequestModal}
        onSend={handleSendZamilMarinePoRequest}
        isSubmitting={isSendingZamilMarinePoRequest}
        defaultTo={zamilMarinePoRequestDraft?.to ?? ""}
        defaultCc={zamilMarinePoRequestDraft?.cc ?? ""}
        defaultSubject={zamilMarinePoRequestDraft?.subject ?? ""}
        defaultBody={zamilMarinePoRequestDraft?.body ?? ""}
        documentUrl={zamilMarinePoRequestDraft?.document_url ?? ""}
        documents={zamilMarinePoRequestDraft?.attachments}
        folderLink={zamilMarinePoRequestDraft?.folder_link ?? ""}
        title="PO Request Email"
        subtitle="Request the purchase order for the selected cards"
        sendLabel="Send PO Request"
        subjectPrefix="Request for PO"
        allowTables
      />

      <SeCreationEmailModal
        show={showPoshSaudiPoRequestModal}
        onClose={closePoshSaudiPoRequestModal}
        onSend={handleSendPoshSaudiPoRequest}
        isSubmitting={isSendingPoshSaudiPoRequest}
        defaultTo={poshSaudiPoRequestDraft?.to ?? ""}
        defaultCc={poshSaudiPoRequestDraft?.cc ?? ""}
        defaultSubject={poshSaudiPoRequestDraft?.subject ?? ""}
        defaultBody={poshSaudiPoRequestDraft?.body ?? ""}
        documentUrl={poshSaudiPoRequestDraft?.document_url ?? ""}
        documents={poshSaudiPoRequestDraft?.attachments}
        folderLink={poshSaudiPoRequestDraft?.folder_link ?? ""}
        title="PO Request Email"
        subtitle="Request the purchase order for the selected card"
        sendLabel="Send PO Request"
        subjectPrefix="Request for PO"
        allowTables
      />

      <SeCreationEmailModal
        show={showLamprellAlgihazSoEmailModal}
        onClose={closeLamprellAlgihazSoEmailModal}
        onSend={handleSendLamprellAlgihazSoEmail}
        isSubmitting={isSendingLamprellAlgihazSo}
        batchTitle={lamprellAlgihazSoEmailDraft?.batch_number || lamprellAlgihazSoEmailBatch?.title || ""}
        defaultTo={lamprellAlgihazSoEmailDraft?.to ?? ""}
        defaultCc={lamprellAlgihazSoEmailDraft?.cc ?? ""}
        defaultSubject={lamprellAlgihazSoEmailDraft?.subject ?? ""}
        defaultBody={lamprellAlgihazSoEmailDraft?.body ?? ""}
        documents={lamprellAlgihazSoEmailDraft?.attachments}
        folderLink={lamprellAlgihazSoEmailDraft?.folder_link ?? ""}
        title="SO Approval Email"
        subtitle={
          lamprellAlgihazSoEmailBatch?.isPartial
            ? "Request SO approval for the selected cards"
            : "Request SO approval for this batch"
        }
        sendLabel="Send SO"
        subjectPrefix="Sales order Approval request"
        allowTables
      />

      <SeApprovalUploadModal
        show={showLamprellAlgihazSoUploadModal}
        onClose={closeLamprellAlgihazSoUploadModal}
        onUpload={handleUploadLamprellAlgihazApprovedSos}
        isSubmitting={isUploadingLamprellAlgihazSo}
        batchTitle={lamprellAlgihazSoUploadBatch?.title ?? ""}
        selectedCardCount={lamprellAlgihazSoUploadBatch?.isPartial ? lamprellAlgihazSoUploadBatch.cards.length : 0}
        title="Upload approved SOs"
        subtitle={
          lamprellAlgihazSoUploadBatch?.isPartial
            ? "Attach the approved SOs for the selected cards"
            : "Attach the approved SOs for this batch"
        }
        submitLabel="Upload approved SOs"
        fields={lamprellAlgihazApprovedSoUploadFields}
      />

      <SeCreationEmailModal
        show={showFinalSubmissionEmailModal}
        onClose={handleCloseFinalSubmissionEmail}
        onSend={handleSendFinalSubmissionEmail}
        isSubmitting={isSendingFinalSubmission}
        defaultTo={finalSubmissionDraft?.to ?? ""}
        defaultCc={finalSubmissionDraft?.cc ?? ""}
        defaultSubject={finalSubmissionDraft?.subject ?? ""}
        defaultBody={finalSubmissionDraft?.body ?? ""}
        documents={finalSubmissionDocuments}
        fileFields={finalSubmissionFileFields}
        title="Final Submission Email"
        subtitle="Send the submission documents to the client"
        sendLabel="Send for Final Submission"
        showSendIcon={false}
        subjectPrefix="INV Submission"
        allowTables
      />

      <SeApprovalUploadModal
        show={showSeApprovalUploadModal}
        onClose={handleCloseSeApprovalUpload}
        onUpload={handleUploadSeApproval}
        isSubmitting={isUploadingSeApproval}
        batchTitle={selectedSeApprovalBatch?.title ?? ""}
        subtitle="Attach the SE document and approval email for this batch"
        fields={seApprovalUploadFields}
      />

      <SeReviewMoveModal onConfirmed={refetchBoard} />

      <SeApprovalUploadModal
        show={showInvoiceUploadModal}
        onClose={handleCloseInvoiceUpload}
        onUpload={handleUploadInvoices}
        isSubmitting={isUploadingInvoices}
        submittingLabel={
          invoiceUploadProgress
            ? `Uploading ${invoiceUploadProgress.done} / ${invoiceUploadProgress.total}...`
            : undefined
        }
        batchTitle={selectedInvoiceBatch?.title ?? ""}
        selectedCardCount={selectedInvoiceBatch?.cards?.length ?? 0}
        title="Upload Invoice"
        subtitle="Attach the invoices for the selected cards"
        submitLabel="Upload Invoice"
        fields={arInvoiceUploadFields}
      />

      <ArInvoiceReviewModal onConfirmed={refetchBoard} />
      <ArInvoiceReviewModal onConfirmed={refetchBoard} useReviewStore={useZamilCrewArInvoiceStore} />
      <ArInvoiceReviewModal onConfirmed={refetchBoard} useReviewStore={useZamilMarineArInvoiceStore} />
      <LntArInvoiceReviewModal onConfirmed={refetchBoard} />
      <LntArInvoiceReviewModal onConfirmed={refetchBoard} useReviewStore={useSubsea7ArInvoiceStore} autoSelectOnSingleInvoice />
      <LntArInvoiceReviewModal onConfirmed={refetchBoard} useReviewStore={useBgpArInvoiceStore} />
      <ArInvoiceReviewModal onConfirmed={refetchBoard} useReviewStore={useLamprellSaudiArInvoiceStore} />
      <LntArInvoiceReviewModal onConfirmed={refetchBoard} useReviewStore={useArInvoiceReviewStore} onlyWithInvoices />
      <LntArInvoiceReviewModal onConfirmed={refetchBoard} useReviewStore={useZamilCrewArInvoiceStore} onlyWithInvoices />
      <LntArInvoiceReviewModal onConfirmed={refetchBoard} useReviewStore={useZamilMarineArInvoiceStore} onlyWithInvoices />
      <LntArInvoiceReviewModal onConfirmed={refetchBoard} useReviewStore={useLamprellSaudiArInvoiceStore} onlyWithInvoices />
      <ArInvoiceReviewModal onConfirmed={refetchBoard} useReviewStore={usePoshSaudiArInvoiceStore} />
      <LntArInvoiceReviewModal onConfirmed={refetchBoard} useReviewStore={usePoshSaudiArInvoiceStore} onlyWithInvoices />
      <SignatureCheckModal
        onConfirmed={(result) => {
          [...(result?.moved_to_da ?? []), ...(result?.returned_to_scc_received ?? [])].forEach((card) => removeCardSelectionId(String(card.card_id)));
          refetchBoard?.();
        }}
      />

      <SeApprovalUploadModal
        show={showPoUploadModal}
        onClose={handleClosePoUpload}
        onUpload={handleUploadPos}
        isSubmitting={isUploadingPos}
        submittingLabel={
          poUploadProgress ? `Uploading ${poUploadProgress.done} / ${poUploadProgress.total}...` : undefined
        }
        batchTitle={[
          ...new Set(selectedPoUploadCards.map((card) => batchByCardId[card.id]).filter(Boolean)),
        ].join(", ")}
        selectedCardCount={selectedPoUploadCards.length}
        title="Upload POs"
        subtitle="Attach the POs for the selected cards"
        submitLabel="Upload POs"
        fields={poUploadFields}
      />

      <SeApprovalUploadModal
        show={showZamilMarinePoUploadModal}
        onClose={closeZamilMarinePoUploadModal}
        onUpload={handleUploadZamilMarinePo}
        isSubmitting={isUploadingZamilMarinePo}
        selectedCardCount={zamilMarinePoUploadCards.length}
        title="Upload PO"
        subtitle="Attach the PO for the selected cards"
        submitLabel="Upload PO"
        fields={zamilMarinePoUploadFields}
      />

      <LamprellUaePoReviewModal onConfirmed={handleLamprellUaePoConfirmed} />

      <SeApprovalUploadModal
        show={showSrfUploadModal}
        onClose={handleCloseSrfUpload}
        onUpload={handleUploadSrf}
        isSubmitting={isUploadingSrf}
        batchTitle={[
          ...new Set(selectedSrfUploadCards.map((card) => batchByCardId[card.id]).filter(Boolean)),
        ].join(", ")}
        selectedCardCount={selectedSrfUploadCards.length}
        title="Upload SRF"
        subtitle="Attach the SRF document for the selected cards"
        submitLabel="Upload SRF"
        fields={srfUploadFields}
      />

      <SeApprovalUploadModal
        show={showSccUploadModal}
        onClose={handleCloseSccUpload}
        onUpload={handleUploadSccDocuments}
        isSubmitting={isUploadingSccDocuments}
        batchTitle={[
          ...new Set(selectedSccUploadCards.map((card) => batchByCardId[card.id]).filter(Boolean)),
        ].join(", ")}
        selectedCardCount={selectedSccUploadCards.length}
        title="Upload SCC Documents"
        subtitle={
          isApprovedSccUpload
            ? "Attach the signed SCCs and, if you have it, the approval email for the selected cards"
            : "Attach the signed SOs, SCCs and approval email for the selected cards"
        }
        submitLabel="Upload"
        fields={isApprovedSccUpload ? approvedSccUploadFields : sccDocumentUploadFields}
      />

      <SccReviewModal onConfirmed={refetchBoard} />

      <PoReviewModal onConfirmed={refetchBoard} />

      <ServiceSheetModal onSaved={refetchBoard} />
      <FinalInvoiceModal onSaved={refetchBoard} />

      <SeApprovalUploadModal
        show={showDispatchProofUploadModal}
        onClose={handleCloseDispatchProofUpload}
        onUpload={handleUploadDispatchProof}
        isSubmitting={isUploadingDispatchProof}
        submittingLabel={
          dispatchProofUploadProgress
            ? `Uploading ${dispatchProofUploadProgress.done} / ${dispatchProofUploadProgress.total}...`
            : undefined
        }
        batchTitle=""
        selectedCardCount={selectedDispatchProofUploadCards.length}
        title="Upload Dispatch Proof"
        subtitle={`Attach the dispatch proof for the selected ${selectedDispatchProofUploadCards.length > 1 ? "cards" : "card"}`}
        submitLabel="Upload Dispatch Proof"
        fields={
          isLntDispatchProofUpload(selectedDispatchProofUploadCards)
            ? lntDispatchProofUploadFields
            : isMultiCardDispatchProofUpload(selectedDispatchProofUploadCards) &&
                !isSingleFileDispatchProofUpload(selectedDispatchProofUploadCards)
              ? multiDispatchProofUploadFields
              : dispatchProofUploadFields
        }
      />

      <SeCreationEmailModal
        show={showInvoiceDispatchEmailModal}
        onClose={handleCloseInvoiceDispatchEmail}
        onSend={handleSendInvoiceDispatchEmail}
        isSubmitting={isSendingInvoiceDispatch}
        defaultTo={invoiceDispatchDraft?.to ?? ""}
        defaultCc={invoiceDispatchDraft?.cc ?? ""}
        defaultSubject={invoiceDispatchDraft?.subject ?? ""}
        defaultBody={invoiceDispatchDraft?.body ?? ""}
        documents={invoiceDispatchDocuments}
        title="Invoice Email"
        subtitle="Send the invoice to the client"
        sendLabel="Send Invoice"
        subjectPrefix="Tax Invoice"
        allowTables
      />

      <SubseaInvoicePickerModal
        show={showInvoicePickerModal}
        invoices={selectedInvoicePicker?.invoices ?? []}
        isLoading={isLoadingInvoicePickerDraft}
        onClose={closeInvoicePicker}
        onConfirm={handleConfirmInvoicePicker}
      />

      <SccSalesOrderPickerModal
        show={sccPickerCards.length > 0}
        cards={sccPickerCards}
        isLoading={isLoadingSccDraft}
        onClose={handleCloseSccPicker}
        onConfirm={handleConfirmSccPicker}
      />

      <SeCreationEmailModal
        show={showSccApprovalEmailModal}
        onClose={handleCloseSccApprovalEmail}
        onSend={handleSendSccApprovalEmail}
        isSubmitting={isSendingSccApproval}
        defaultTo={sccApprovalDraft?.to ?? ""}
        defaultCc={sccApprovalDraft?.cc ?? ""}
        defaultSubject={sccApprovalDraft?.subject ?? ""}
        defaultBody={sccApprovalDraft?.body ?? ""}
        documents={sccApprovalDocuments}
        title="SCC Approval Email"
        subtitle="Send the selected cards for SCC approval"
        sendLabel="Send for SCC Approval"
        allowTables
      />

      <SeCreationEmailModal
        show={showInvoiceSubmissionEmailModal}
        onClose={handleCloseInvoiceSubmissionEmail}
        onSend={handleSendInvoiceSubmissionEmail}
        isSubmitting={isSendingInvoiceSubmission}
        defaultTo={invoiceSubmissionDraft?.to ?? ""}
        defaultCc={invoiceSubmissionDraft?.cc ?? ""}
        defaultSubject={invoiceSubmissionDraft?.subject ?? ""}
        defaultBody={invoiceSubmissionDraft?.body ?? ""}
        documents={invoiceSubmissionDocuments}
        title="Invoice Submission Email"
        subtitle="Submit the selected invoices by email"
        sendLabel="Submit by Email"
        allowTables
      />

      {selectedCard && columnsForCardForm && (
        <CardForm
          show={true}
          close={handleCloseCard}
          card={selectedCard}
          moveCardToColumn={moveCardToColumn}
          columns={columnsForCardForm}
          columnOrder={columnOrderForCardForm}
          currentColumn={isAddMode ? null : findCardColumn(selectedCard.id)}
          isAddMode={isAddMode}
          variant={selectedCard?.cardVariant ?? resolveCardFormVariant(selectedCard?.workflow_role_id, userRoleId)}
          boardId={selectedBoardId}
          onBoardRefresh={isOperatorBoard ? undefined : async () => { await refetchBoard(); refetchAfterRules(); }}
          patchCardColor={patchCardColor}
          patchCardTitle={patchCardTitle}
          patchCardType={patchCardType}
          patchCardBlocker={patchCardBlocker}
          patchCardSticker={patchCardSticker}
          patchCardTag={patchCardTag}
        />
      )}

      <ContextMenu
        position={contextMenu}
        onClose={handleCloseContextMenu}
        onCreateCard={handleCreateCard}
      />

      <AccordionMenu
        position={accordionMenu}
        onClose={handleCloseAccordionMenu}
        onExpand={handleAccordionExpand}
        onCollapse={handleAccordionCollapse}
        isExpanded={
          accordionMenuWorkflowId ? expandedWorkflows[accordionMenuWorkflowId] : false
        }
        isPinned={
          accordionMenuWorkflowId ? pinnedWorkflows[accordionMenuWorkflowId] : false
        }
        onTogglePin={handleTogglePin}
      />
    </div>
    </CardMenuContext.Provider>
  );
}
