import React, { useEffect, useLayoutEffect, useState, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";
import { FiFilePlus, FiFileText, FiClipboard, FiTool, FiCheck, FiX, FiChevronLeft, FiChevronRight, FiRefreshCw, FiUpload, FiTrash2, FiCornerUpLeft, FiSend, FiXCircle, FiMail, FiUsers } from "react-icons/fi";
import { Tooltip } from "react-tooltip";
import "react-tooltip/dist/react-tooltip.css";
import "@/design/scss/salesOrder.scss";
import "@/design/scss/modal-designs.scss";
import "@/design/scss/prospect-modal.scss";
import "./salesOrderListScroll.scss";
import { PORT_OPTIONS_WITH_ID } from "@/shared/constants/ports";
import salesOrderService from "@/services/salesOrderService";
import billingEntityService from "@/services/billingEntityService";
import { useCallDetail } from "@/pages/KanbanBoard/CardFormTabs/shared/callDetailContext";
import daService from "@/services/daService";
import zamilMarineService from "@/services/zamilMarineService";
import useZamilMarineStore from "@/store/zamilMarineStore";
import useAttachmentsReducer from "@/store/AttachmentsReducer";
import useVendorReducer from "@/store/VendorReducer";
import DatePickerField from "../../../shared/components/DatePickerField";
import PremiumSelect from "@/components/form/PremiumSelect";
import useAlertReducer from "@/store/AlertReducer";
import useSignatureCheckStore from "@/store/signatureCheckStore";
import useMwpPaymentEmailStore from "@/store/mwpPaymentEmailStore";
import useAuthReducer from "@/store/AuthReducer";
import userService from "@/services/userService";
import { useDaLocalSoApproval, useDaLocalVerifiedItems } from "@/store/daStore";
import { getFirstUserRoleId } from "@/shared/helpers/groUserRoles";
import WorkOrderCreationModal from "./WorkOrderCreationModal";
import WorkOrderDetailsModal from "./WorkOrderDetailsModal";
import GeneratePOModal from "./GeneratePOModal";
import GoodsReceiptPOModal from "./GoodsReceiptPOModal";
import SoApprovalEmailModal from "./SoApprovalEmailModal";
import DocumentListModal from "./DocumentListModal";
import UploadInvoiceModal from "@/components/UploadInvoiceModal";
import { compressPdfFiles } from "@/shared/utils/compressPdf";
import { isApprovalRequestedColumnTitle, isSailedColumnTitle, isApprovalReceivedColumnTitle, isRejectedByDaColumnTitle, DA_BOARD_ID, isLntSwimlane, isSubseaSwimlane, isBgpSwimlane, isLamprellSaudiSwimlane, isPoshSaudiSwimlane } from "@/pages/KanbanBoard/utils/columnTitles";
import { SO_TYPE_OPTIONS, VERIFIED_ITEM_STATUS, areAllSosVerified, isSoSendable } from "@/pages/KanbanBoard/utils/soItemsVerification";
import SeApprovalUploadModal from "@/pages/KanbanBoard/components/board/SeApprovalUploadModal";
import CustomModal from "@/components/CustomModal";
import DeleteConfirmationModal from "@/components/DeleteConfirmationModal";
import { ROLES } from "@/shared/constants/roles";

const BP_CURRENCY_OPTIONS = ["SAR", "USD", "EURO"];
const USD_TO_SAR_RATE = 3.75;
const SALES_ORDER_PAGE_SIZE = 10;
/* users/get_users_by_role roles listed in the DA Supervisor / DA Coordinator multi-selects. */
const DA_SUPERVISOR_ROLE_ID = Number(ROLES.DA_SUPERVISOR);
const DA_COORDINATOR_ROLE_ID = Number(ROLES.DA_COORDINATOR);

/* Session-level request cache for lookup lists (users by role, vendors) that don't change while
   the board is open — without it every Sales Order tab mount (tab switch, card reopen) refired
   them. A failed request is evicted so the next mount retries. */
const lookupCache = new Map();
function cachedLookup(key, fetcher) {
  if (!lookupCache.has(key)) {
    const promise = fetcher().catch((err) => {
      lookupCache.delete(key);
      throw err;
    });
    lookupCache.set(key, promise);
  }
  return lookupCache.get(key);
}

/** Users of one role as { value: user_id, label: name } select options. */
function useUserOptionsByRole(roleId) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    cachedLookup(`usersByRole:${roleId}`, () =>
      userService.getUsersByRole({ role_id: roleId }).then(({ data }) => {
        const list = data?.data ?? [];
        return Array.isArray(list) ? list : [];
      })
    )
      .then((list) => {
        if (!cancelled) setUsers(list);
      })
      .catch(() => {
        if (!cancelled) setUsers([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [roleId]);
  const options = useMemo(
    () =>
      users
        .filter((u) => u?.user_id != null)
        .map((u) => ({ value: String(u.user_id), label: u.name ?? "" })),
    [users]
  );
  return { options, loading };
}
const POSH_WORKFLOW_PATTERN = /posh/i;
const CREW_HUB_WORKFLOW_PATTERN = /crew\s*hub/i;
const LAMPRELL_WORKFLOW_PATTERN = /lamprell\s*saudi\s*flow/i;
const LAMPRELL_UAE_WORKFLOW_PATTERN = /lamprell\s*uae/i;
const SEND_FOR_PO_APPROVAL_COLUMN_PATTERN = /send for po approval/i;
const SEND_FOR_SO_APPROVAL_COLUMN_PATTERN = /send for so approval|sent for so\s*\/\s*pr approval/i;
const SUBSEA_WORKFLOW_PATTERN = /subsea/i;
const ZAKHER_WORKFLOW_PATTERN = /zakher/i;
const ZAMIL_MARINE_WORKFLOW_PATTERN = /zamil\s*marine/i;
const AWAITING_SRT_COLUMN_PATTERN = /awaiting srt|srt requested/i;
const SIGNATURE_ERROR_PATTERN = /signature/i;
const SRT_SIGNATURE_MISSING_MESSAGE = "This SRT does not have a signature";
const SRT_RECEIVED_COLUMN_PATTERN = /srt rec(?:ie|ei)ved/i;
const AWAITING_SO_PR_APPROVAL_COLUMN_PATTERN = /awaiting so\s*\/\s*pr approval/i;
const PR_RECEIVED_COLUMN_PATTERN = /pr received/i;
const OPS_COMPLETED_COLUMN_PATTERN = /ops completed|sailed\s*\/\s*awaiting 3rd party invoices/i;
const SO_SENT_FOR_APPROVAL_COLUMN_PATTERN = /so sent for approval|so in progress/i;
/* "Upload Approved SO" runs for the POSH workflow and for workflows with a "Send for SO Approval" column. da/da_upload_so_approval_proof takes the
   approved SO as `proof` (required) and the SO email as `approval_email`; the field names are the
   request's form field names. */
const approvedSoUploadFields = [
  {
    name: "proof",
    label: "Approved SO",
    accept: ".pdf,.jpg,.jpeg,.png",
    formatsHint: "PDF, JPG, PNG",
    multiple: false,
    required: true,
  },
  {
    name: "approval_email",
    label: "SO email",
    accept: ".pdf,.eml,.msg,.jpg,.jpeg,.png",
    formatsHint: "PDF, EML, MSG, JPG, PNG",
    multiple: false,
  },
];
/* Subsea 7 (srt_flow) uses the same da/da_upload_so_approval_proof route: the signed SRT goes in as
   `srt` (required; pdf, jpg or png) and the approval email as `approval_email` (optional; eml, msg, pdf, jpg or png).
   The backend also requires the signed SO as `proof` (documents.proof) before it moves the card to "Submitted to DA". */
const srtUploadFields = [
  { ...approvedSoUploadFields[0], name: "srt", label: "Upload SRT" },
  { ...approvedSoUploadFields[1], label: "SRT approval eml" },
  { ...approvedSoUploadFields[0], label: "Signed SO" },
];
/* Zamil Marine uploads the signed SO (`proof`), the PR and the approval email through
   da/da_upload_so_approval_proof. da/action_state reports `pr` as a required document (`client_document: "pr"`),
   and the card only moves to DA once the required documents are in. */
const ZAMIL_MARINE_PR_FIELD_NAME = "pr";
const zamilMarineUploadFields = [
  { ...approvedSoUploadFields[0], label: "Signed SO" },
  { ...approvedSoUploadFields[0], name: ZAMIL_MARINE_PR_FIELD_NAME, label: "PR", required: true },
  { ...approvedSoUploadFields[1], label: "Approval email" },
];
// Column 4's ("SO Sent for approval") local-only per-session action state — see soActionState.
const SO_ACTION_STATE_DEFAULT = {
  button_state: "send",
  last_email_sent_date: null,
  last_decision: null,
  last_decision_date: null,
};

// Group Checkbox Component with indeterminate support
const GroupCheckbox = ({ checked, indeterminate, onChange, onClick }) => {
  const checkboxRef = useRef(null);

  useEffect(() => {
    if (checkboxRef.current) {
      checkboxRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <input
      ref={checkboxRef}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      onClick={onClick}
      style={{
        width: "18px",
        height: "18px",
        cursor: "pointer",
      }}
    />
  );
};

GroupCheckbox.propTypes = {
  checked: PropTypes.bool.isRequired,
  indeterminate: PropTypes.bool.isRequired,
  onChange: PropTypes.func.isRequired,
  onClick: PropTypes.func.isRequired,
};

const TAX_CODE_OPTIONS = ["15%", "5%", "0%"];
const TYPE_OF_PO_OPTIONS = ["Inhouse", "Outhouse PO", "Multiple PO"];
// { value, label } shapes for the Add Item form's PremiumSelect fields
const TAX_CODE_SELECT_OPTIONS = TAX_CODE_OPTIONS.map((t) => ({ value: t, label: t }));
const TYPE_OF_PO_SELECT_OPTIONS = TYPE_OF_PO_OPTIONS.map((t) => ({ value: t, label: t }));

const EMPTY_NEW_ITEM_FORM = {
  callFile: "",
  itemNo: "",
  tariffId: "",
  itemDescription: "",
  qty: "",
  unitPrice: "",
  discount: "0",
  taxCode: "15%",
  typeOfPo: "",
  supplierCode: "",
  supplierName: "",
  documents: [],
  remarks: "",
};

const isThirdParty = (value) => value === 1 || value === "1" || value === true;

// The two item_status values da/da_verify_sales_line_item flips a Sales Order line item
// between: ticking the Action-column checkbox must end on "Verified", un-ticking on
// "Completed". Compared through normalizeItemStatus so casing/padding from the API can't make
// a correct response read as a mismatch.
const COMPLETED_ITEM_STATUS = "Completed";
const normalizeItemStatus = (value) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (raw.toLowerCase() === VERIFIED_ITEM_STATUS.toLowerCase()) return VERIFIED_ITEM_STATUS;
  if (raw.toLowerCase() === COMPLETED_ITEM_STATUS.toLowerCase()) return COMPLETED_ITEM_STATUS;
  return raw;
};

// Vendor List Modal
const VendorListModal = ({ show, onClose, onSelect, vendors = [] }) => {
  const [search, setSearch] = useState("");
  if (!show) return null;

  const filtered = vendors.filter(
    (v) =>
      v.code.toLowerCase().includes(search.toLowerCase()) ||
      v.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div
      style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1100 }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{ background: "#fff", borderRadius: "10px", width: "480px", maxHeight: "70vh", display: "flex", flexDirection: "column", boxShadow: "0 8px 32px rgba(0,0,0,0.18)" }}>
        <div style={{ padding: "18px 22px", borderBottom: "1px solid #eee", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: "600", color: "#1a1a2e" }}>Select Vendor</h3>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: "22px", cursor: "pointer", color: "#888", lineHeight: 1 }}>×</button>
        </div>
        <div style={{ padding: "14px 22px", borderBottom: "1px solid #eee" }}>
          <input
            type="text"
            placeholder="Search by code or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
            style={{ width: "100%", padding: "8px 12px", border: "1px solid #dde0ea", borderRadius: "7px", fontSize: "13px", boxSizing: "border-box", fontFamily: "inherit" }}
          />
        </div>
        <div style={{ overflowY: "auto", flex: 1 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: "24px", textAlign: "center", color: "#888", fontSize: "13px" }}>No vendors found.</div>
          ) : (
            filtered.map((v) => (
              <div
                key={v.code}
                onClick={() => { onSelect(v); onClose(); }}
                style={{ padding: "12px 22px", cursor: "pointer", borderBottom: "1px solid #f4f4f8", display: "flex", alignItems: "center", gap: "14px", transition: "background 0.1s" }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "#f5f6ff")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "")}
              >
                <span style={{ fontFamily: "monospace", fontSize: "12px", color: "#5a5f8a", background: "#f0f2ff", padding: "3px 8px", borderRadius: "5px", flexShrink: 0 }}>{v.code}</span>
                <span style={{ fontSize: "14px", color: "#1a1a2e", fontWeight: "500" }}>{v.name}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

VendorListModal.propTypes = {
  show: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSelect: PropTypes.func.isRequired,
  vendors: PropTypes.arrayOf(
    PropTypes.shape({
      code: PropTypes.string,
      name: PropTypes.string,
    })
  ),
};

// Premium pagination control for the sales order table
const SalesOrderPagination = ({ page, total, limit, onPageChange, compact = false }) => {
  if (!total || total <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);

  const getPageNumbers = () => {
    const maxVisible = 5;
    if (totalPages <= maxVisible) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages = [1];
    let rangeStart = Math.max(2, page - 1);
    let rangeEnd = Math.min(totalPages - 1, page + 1);
    if (page <= 2) rangeEnd = 4;
    if (page >= totalPages - 1) rangeStart = totalPages - 3;
    if (rangeStart > 2) pages.push("ellipsis-start");
    for (let i = rangeStart; i <= rangeEnd; i++) pages.push(i);
    if (rangeEnd < totalPages - 1) pages.push("ellipsis-end");
    pages.push(totalPages);
    return pages;
  };

  return (
    <div className={`so-pagination${compact ? " so-pagination--compact" : ""}`}>
      <span className="so-pagination-info">
        Showing <strong>{start}</strong>–<strong>{end}</strong> of <strong>{total}</strong> entries
      </span>
      <div className="so-pagination-controls">
        <button
          type="button"
          className="so-pagination-btn so-pagination-nav"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page === 1}
          aria-label="Previous page"
        >
          <FiChevronLeft size={16} />
        </button>
        {getPageNumbers().map((p) =>
          typeof p === "number" ? (
            <button
              key={p}
              type="button"
              className={`so-pagination-btn so-pagination-page${page === p ? " is-active" : ""}`}
              onClick={() => onPageChange(p)}
              aria-current={page === p ? "page" : undefined}
            >
              {p}
            </button>
          ) : (
            <span key={p} className="so-pagination-ellipsis">
              &hellip;
            </span>
          )
        )}
        <button
          type="button"
          className="so-pagination-btn so-pagination-nav"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page === totalPages}
          aria-label="Next page"
        >
          <FiChevronRight size={16} />
        </button>
      </div>
    </div>
  );
};

SalesOrderPagination.propTypes = {
  page: PropTypes.number.isRequired,
  total: PropTypes.number.isRequired,
  limit: PropTypes.number.isRequired,
  onPageChange: PropTypes.func.isRequired,
  compact: PropTypes.bool,
};

// so_type values for sales_order/get_so_items_by_call (role_id 1 / 2 only).

const SalesOrderList = ({
  card,
  formValues,
  handleChange,
  cardColor,
  readOnly = false,
  isDAModule = false,
  isDaCardContext = false,
  boardId,
  isLoadingSalesOrder = false,
  salesOrderError = null,
  refreshSalesOrder,
  daStatusRefreshToken,
  onAdvanceDaStage,
  isAdvancingDaStage = false,
  onDaStatusRefresh,
  currentStep,
  stepLabels,
  soActionStateResetToken,
  onCloseCard,
  embedded = false,
  // Embedded (accordion) mode: the open panel's SO type (e.g. "Marine"), shown as the list header title.
  soTypeLabel = "",
}) => {
  // Broader "this is a DA card" signal — isDAModule alone only covers the dedicated DA-desk
  // board routes; isDaCardContext also covers DA-variant/DA-board cards reached via the
  // generic /kanban-board/:boardId route.
  // Zamil Marine cards (Jubail Marine board) are not on a board the DA flags above cover, so their
  // workflow name marks them.
  const isZamilMarineWorkflowCard = ZAMIL_MARINE_WORKFLOW_PATTERN.test(card?.workflow_name ?? "");
  const isDaContext = isDAModule || isDaCardContext || isZamilMarineWorkflowCard;
  //
  // The Sales Order tab's header DA action button (status/advance button, SO approval
  // email, Approve/Reject decisions) is restricted to Port Manager (role_id "1") and Port
  // Operator (role_id "2") only, per request.
  const userProfile = useAuthReducer((state) => state.userProfile);
  const userRoleId = getFirstUserRoleId(userProfile);
  const isPortManagerOrOperator = ["1", "2"].includes(String(userRoleId ?? ""));
  const isDaVerifyContext = isDaContext && isPortManagerOrOperator;
  // The table's own "Action" column (verify tick) is separately scoped, per request, to also
  // include the DA desk user (role_id "22") — the header button above stays PM/PO-only.
  const isDaRoleUser = String(userRoleId ?? "") === "22";
  const canViewActionColumn = isDaContext && (isPortManagerOrOperator || isDaRoleUser);
  const callId = card?.call_id ?? card?.callId ?? null;
  // The board card id: two cards of one call (after a per-SO split) must not share action state or drafts.
  const boardCardId = card?.id ?? card?.card_id ?? card?.cardId ?? null;
  // Deleted items are filtered purely from the API's own status field now — confirmed via
  // testing that da/da_delete_sales_line_item's response and sales_order/get_so_items_by_call
  // both reliably send item_status: "Cancelled" for a deleted row, and mapSalesOrderResponse.js
  // already excludes "cancelled" items on every fetch (see its `items` filter). No client-side
  // fallback needed for this — see updatedList in handleConfirmDeleteItem below for how the
  // row disappears immediately on delete regardless.
  const salesOrderList = useMemo(
    () => formValues.salesOrderList || [],
    [formValues.salesOrderList]
  );
  const billingEntity = formValues.billingEntity || "";

  // SO Header fields (no mock defaults — values come from API via mapSalesOrderResponse or user edits)
  const soCustomerCode = formValues.soCustomerCode || "";
  const soCustomerName = formValues.soCustomerName || "";
  const soContactPerson = formValues.soContactPerson || "";
  const soBpCurrency = formValues.soBpCurrency || "";
  const soEuroRate = formValues.soEuroRate || "";
  const soPort = formValues.soPort || "";
  const soSoNo = formValues.soSoNo || "";
  const soPostingDate = formValues.soPostingDate || "";
  const soDeliveryDate = formValues.soDeliveryDate || "";
  const soDocumentDate = formValues.soDocumentDate || "";
  const soShipName = formValues.soShipName || "";
  const branch = formValues.branch || "";
  const soContactEmail = formValues.email || "";
  const soBillingEntityFields = Array.isArray(formValues.soBillingEntityFields) ? formValues.soBillingEntityFields : [];
  const loggedInUserName = useAuthReducer((state) => state.profileData?.name || state.authData?.name || "");
  const soOwner = formValues.soOwner || loggedInUserName;
  const soRemarks = formValues.soRemarks || "";
  const soDaSupervisorIds = Array.isArray(formValues.soDaSupervisorIds) ? formValues.soDaSupervisorIds : [];
  const soDaCoordinatorIds = Array.isArray(formValues.soDaCoordinatorIds) ? formValues.soDaCoordinatorIds : [];
  const canMoveBackToOperations = formValues.soCanMoveBackToOperations === true;
  const soDaWaitingReasons = Array.isArray(formValues.soDaWaitingReasons) ? formValues.soDaWaitingReasons : [];
  const soDaReturned = formValues.soDaReturned || null;
  const [sendToDaReasons, setSendToDaReasons] = useState([]);
  const missingReasons = sendToDaReasons.length ? sendToDaReasons : soDaWaitingReasons;

  // Options for the DA Supervisor / DA Coordinator multi-selects (users/get_users_by_role).
  const { options: daSupervisorOptions, loading: daSupervisorsLoading } = useUserOptionsByRole(DA_SUPERVISOR_ROLE_ID);
  const { options: daCoordinatorOptions, loading: daCoordinatorsLoading } = useUserOptionsByRole(DA_COORDINATOR_ROLE_ID);

  const bpCurrencySelectOptions = useMemo(
    () => BP_CURRENCY_OPTIONS.map((c) => ({ value: c, label: c === "EURO" ? "EURO (€)" : c })),
    []
  );

  // State for accordion and form
  const [isAccordionOpen, setIsAccordionOpen] = useState(false);
  const [expandedCallFiles, setExpandedCallFiles] = useState(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  // Pagination lives under the table: on page change, scroll the table back to its first row.
  const tableScrollRef = useRef(null);
  const handleTablePageChange = (page) => {
    setCurrentPage(page);
    if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
  };
  // The SO type / open sales order can also be switched from outside (SalesOrder accordion),
  // so reset paging here.
  useEffect(() => {
    setCurrentPage(1);
  }, [formValues?.soType, formValues?.soActiveKey]);
  const [newItemForm, setNewItemForm] = useState(EMPTY_NEW_ITEM_FORM);

  // Item code lookup + item details autofill (sales_order/get_item_codes, sales_order/get_item_details)
  const [itemCodeOptions, setItemCodeOptions] = useState([]);
  const [isLoadingItemCodes, setIsLoadingItemCodes] = useState(false);
  const [isLoadingItemDetails, setIsLoadingItemDetails] = useState(false);
  const [isSavingItem, setIsSavingItem] = useState(false);
  const [itemNoError, setItemNoError] = useState("");

  // call_file/get_call_detail — the kanban `card` prop doesn't carry port_id/main_billing_entity_id;
  // read the drawer's shared copy (fetched once by CardForm) instead of fetching it again.
  const { detail: callDetailData } = useCallDetail(callId);

  // attachments/get_all_supporting_docs/{call_id} — always offered as pickable options in the
  // Select Supporting Documents modal, alongside whatever's already attached to the item.
  const supportingDocsLibrary = useAttachmentsReducer((state) => state.supportingDocs);
  const getAllSupportingDocs = useAttachmentsReducer((state) => state.getAllSupportingDocs);
  const updateSalesOrderItemAmount = useVendorReducer((state) => state.updateSalesOrderItemAmount);
  const updateSalesOrderReducer = useVendorReducer((state) => state.updateSalesOrder);

  const entityId =
    callDetailData?.entity_id ??
    callDetailData?.template?.billing_entity_id ??
    callDetailData?.main_billing_entity_id ??
    formValues.mainBillingEntity ??
    card?.main_billing_entity_id ??
    card?.mainBillingEntity ??
    null;
  const portId = useMemo(
    () =>
      callDetailData?.port_id ??
      card?.port_id ??
      card?.portId ??
      PORT_OPTIONS_WITH_ID.find((p) => p.name === soPort)?.id ??
      null,
    [callDetailData, card, soPort]
  );

  // State for checkbox selection (exclude DA module) — separate sets so a row that already
  // has a PO can still be selected for Work Order, and vice versa.
  const [selectedPoItems, setSelectedPoItems] = useState(new Set());
  const [selectedWoItems, setSelectedWoItems] = useState(new Set());
  const [selectedGrnItems, setSelectedGrnItems] = useState(new Set());
  // Opens the PO modal straight into its Goods Receipt preview (Generate GRN bulk action).
  const [openGrnOnPoLoad, setOpenGrnOnPoLoad] = useState(false);
  // Per-item verification (DA-only column) — persisted via da/da_verify_sales_line_item.
  // useDaLocalVerifiedItems (daStore.js) holds the tick per call + so_item_id; it is seeded on
  // load from each item's own item_status (see apiVerifiedItemIds below) so the ticks survive a
  // page reload, and is the same in-memory-only store pattern used elsewhere in DA.
  // verifyingItemIds just tracks which item currently has a verify request in flight (drives
  // the checkbox's `disabled` prop). It's React state, so it only takes effect on the NEXT
  // render — a fast double-click/double-fire on the same checkbox can land both events before
  // that render commits, letting both past the `disabled` guard and firing two independent
  // verify calls (confirmed live 2026-09-15: same so_item_id verified then immediately
  // reverted). verifyingItemIdsRef is a synchronous companion Set checked/set at the very top
  // of handleToggleVerified so the second of two near-simultaneous calls is blocked instantly,
  // before React has a chance to re-render.
  const [verifyingItemIds, setVerifyingItemIds] = useState(new Set());
  const verifyingItemIdsRef = useRef(new Set());
  // Latest known line-item list, kept so a verify toggle merges its new status into the result
  // of a toggle that is still in flight on ANOTHER row. Building `updatedList` from the value
  // this render closed over instead would drop that other row's new status, and the status
  // sync below would then un-tick a row whose own call had actually succeeded.
  const salesOrderListRef = useRef([]);
  const localVerifiedItemIds = useDaLocalVerifiedItems((s) => s.verifiedItemIds[callId]);
  const setLocalItemVerified = useDaLocalVerifiedItems((s) => s.setItemVerified);
  // Whether a row reads as verified. Read from the session store only (per request
  // 2026-09-10 — each tick is the client's own explicit action), never from the row's
  // `status` field directly; the store is instead kept in sync with that status below, so the
  // checkbox has a single source of truth in both the toggle and the load path.
  const isItemVerified = (item) => localVerifiedItemIds?.has(item?.id) === true;
  // Keeps the tick in step with each item's own item_status, in BOTH directions — "Verified"
  // ticks the row, any other real status un-ticks it. That is what keeps a click to ONE
  // da/da_verify_sales_line_item request: the endpoint only flips the status, so a checkbox
  // that disagreed with the backend would flip the item the wrong way ("Completed" on a tick)
  // and need a second, corrective call. Syncing only one way left exactly that gap — a row
  // un-ticked here but still "Verified" in the list data (or the reverse) stayed out of step.
  // Items whose status the backend leaves blank are skipped, so they keep this session's tick.
  const apiItemStatusFlags = useMemo(
    () =>
      (Array.isArray(salesOrderList) ? salesOrderList : [])
        .map((item) => [item?.id, normalizeItemStatus(item?.status)])
        .filter(([itemId, status]) => itemId != null && status !== "")
        .map(([itemId, status]) => [itemId, status === VERIFIED_ITEM_STATUS]),
    [salesOrderList]
  );
  useEffect(() => {
    salesOrderListRef.current = Array.isArray(salesOrderList) ? salesOrderList : [];
  }, [salesOrderList]);
  useEffect(() => {
    if (!callId) return;
    apiItemStatusFlags.forEach(([itemId, isVerified]) => {
      // An item with a request in flight is mid-flip; its row status is whatever the previous
      // call left behind, so syncing from it here would fight the click in progress.
      if (verifyingItemIdsRef.current.has(itemId)) return;
      if (useDaLocalVerifiedItems.getState().isItemVerified(callId, itemId) !== isVerified) {
        setLocalItemVerified(callId, itemId, isVerified);
      }
    });
  }, [apiItemStatusFlags, callId, setLocalItemVerified, verifyingItemIds]);
  // On column 4 ("SO Sent for approval"), the plain "Send For SO approval" button stays hidden
  // until every current line item has been verified. The non-empty check prevents an empty
  // sales-order list from passing Array.prototype.every() vacuously. Only the initial send
  // state is gated; the Awaiting-decision, approved, and post-reject states remain available
  // once the SO-approval cycle has started.
  const hasVerifiedAllItems =
    salesOrderList.length > 0 && salesOrderList.every((item) => isItemVerified(item));
  const [showWorkOrderModal, setShowWorkOrderModal] = useState(false);
  const [isGeneratingWorkOrder, setIsGeneratingWorkOrder] = useState(false);
  const bulkActionBarRef = useRef(null);

  // State for the Work Order Details modal (sales_order/get_work_order/{wo_id}) — opened by
  // clicking a Work Order No. in the table.
  const [workOrderDetailsTarget, setWorkOrderDetailsTarget] = useState(null); // order id
  const [workOrderDetails, setWorkOrderDetails] = useState(null);
  const [isLoadingWorkOrderDetails, setIsLoadingWorkOrderDetails] = useState(false);
  const [workOrderDetailsError, setWorkOrderDetailsError] = useState(null);

  // State for Generate PO modal
  const [showGeneratePOPopup, setShowGeneratePOPopup] = useState(false);
  const [isGeneratingPO, setIsGeneratingPO] = useState(false);
  const [generatePOError, setGeneratePOError] = useState(null);
  const [generatePOItemIds, setGeneratePOItemIds] = useState([]);
  // Captured from a successful sales_order/generate_po response — required to generate a GRN
  // against that PO. Reset whenever a new Generate PO session starts so a stale ID from a
  // previous PO can never be reused.
  const [lastGeneratedPurchaseOrderId, setLastGeneratedPurchaseOrderId] = useState(null);

  // State for Goods Receipt PO (GRN) modal - opened via "Copy To" on the Generate PO modal
  const [showGRNModal, setShowGRNModal] = useState(false);
  const [grnDetails, setGrnDetails] = useState(null);
  const [isGeneratingGRN, setIsGeneratingGRN] = useState(false);
  // Set when a GRN No. is clicked: the Goods Receipt modal then shows that receipt read-only.
  const [viewGrn, setViewGrn] = useState(null);

  // State for vendor modal (row-level supplier picker)
  const [vendorModalTarget, setVendorModalTarget] = useState(null); // orderId or "new"
  const [vendors, setVendors] = useState([]);
  const vendorSelectOptions = useMemo(
    () => vendors.map((v) => ({ value: v.code, label: `${v.code} — ${v.name}` })),
    [vendors]
  );

  // get_item_codes can return the same item_code under several tariff rows; show each code once
  // (first occurrence wins, same row handleItemCodeSelect resolves via find).
  const itemCodeSelectOptions = useMemo(() => {
    const seen = new Set();
    return itemCodeOptions.reduce((acc, o) => {
      if (!o?.item_code || seen.has(o.item_code)) return acc;
      seen.add(o.item_code);
      acc.push({ value: o.item_code, label: o.item_code });
      return acc;
    }, []);
  }, [itemCodeOptions]);

  // Vendor list — billingentity/getvendors, [{ customer_code, customer_name }]. Only the Add Item
  // form and the row-level supplier picker use it, so it's loaded the first time either opens
  // (see needsVendors) and cached for the session instead of on every tab mount.
  const needsVendors = isAccordionOpen || vendorModalTarget != null;
  useEffect(() => {
    if (!needsVendors) return undefined;
    let cancelled = false;
    cachedLookup("vendors", () =>
      billingEntityService.getVendors().then((response) => {
        const rows = Array.isArray(response?.data?.data) ? response.data.data : [];
        return rows.map((v) => ({
          code: v.customer_code != null ? String(v.customer_code) : "",
          name: v.customer_name != null ? String(v.customer_name) : "",
        }));
      })
    )
      .then((list) => {
        if (!cancelled) setVendors(list);
      })
      .catch(() => {
        if (!cancelled) setVendors([]);
      });
    return () => {
      cancelled = true;
    };
  }, [needsVendors]);

  // State for document modal (row-level document picker) — documents themselves come from
  // each item's own `documents` array (mapped from the API), not a shared pool.
  const [documentModalTarget, setDocumentModalTarget] = useState(null); // orderId or "new"

  // The supporting-doc library is only shown inside the document picker, so it's fetched when
  // the picker opens (fresh each time, so newly uploaded docs show up) rather than on tab mount.
  const isDocumentModalOpen = documentModalTarget != null;
  useEffect(() => {
    if (isDocumentModalOpen) getAllSupportingDocs(callId);
  }, [isDocumentModalOpen, callId, getAllSupportingDocs]);

  // State for the line item delete confirmation modal
  const [showDeleteItemModal, setShowDeleteItemModal] = useState(false);
  const [deletingItem, setDeletingItem] = useState(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);

  // Column 4 ("SO Sent for approval") button state: { button_state: "send" |
  // "awaiting_approval" | "approved", last_email_sent_date, last_decision, last_decision_date }.
  // Hydrated from api/da/action_state/{call_id} again (restored per request 2026-09-24 — the
  // 2026-09-11 local-only/per-session version is gone), so reopening a card shows the state the
  // backend actually persisted. The local setSoActionState calls in handleCreateSoApprovalEmail /
  // handleApproveDaClientDecision / handleRejectDaClientDecision below stay as optimistic
  // updates until the refetch below confirms them. Falls back to SO_ACTION_STATE_DEFAULT
  // ("send") whenever the fetch fails or the call isn't found.
  const [soActionState, setSoActionState] = useState(SO_ACTION_STATE_DEFAULT);
  // SO-approval progress kept per call in useDaLocalSoApproval (daStore.js) so a close + reopen
  // of the same card resumes where it was left — action_state has no field for any of these.
  // Keyed by card: the cards of a split call must not share SO-approval progress.
  const soApprovalKey = boardCardId ?? callId;
  const soApprovalProgress = useDaLocalSoApproval((s) => s.soApproval[soApprovalKey]);
  const setSoApprovalField = useDaLocalSoApproval((s) => s.setSoApprovalField);
  // Whether the client's approval was recorded in THIS session (handleApproveDaClientDecision
  // below) — see effectiveSoButtonState for why a persisted "approved" alone isn't enough.
  const didApproveSoInSession = soApprovalProgress?.didApproveSoInSession === true;
  const setDidApproveSoInSession = useCallback(
    (value) => setSoApprovalField(soApprovalKey, "didApproveSoInSession", value),
    [soApprovalKey, setSoApprovalField]
  );

  const fetchSoActionState = useCallback(() => {
    if (!callId) return;
    daService
      .getActionState(callId, boardCardId)
      .then(({ data }) =>
        setSoActionState(data?.status === "success" ? data.data ?? SO_ACTION_STATE_DEFAULT : SO_ACTION_STATE_DEFAULT)
      )
      .catch(() => setSoActionState(SO_ACTION_STATE_DEFAULT));
  }, [callId, boardCardId]);

  // soActionStateResetToken is bumped by CardForm's handleClose on every close (see there) —
  // closing and reopening the SAME card doesn't necessarily remount this component, so callId
  // alone wasn't enough to catch that case, only an actual page refresh (a real fresh mount).
  // Resets to the default first so the previous card's state never shows while the fetch below
  // is still in flight. The useDaLocalSoApproval progress is deliberately NOT reset here, so the
  // card resumes where it was left.
  useEffect(() => {
    setSoActionState(SO_ACTION_STATE_DEFAULT);
  }, [callId, boardCardId, soActionStateResetToken]);


  // The header action button reflects and acts on the DA record's REAL current stage.
  //
  // Deliberately NOT name-matched against "Ops completed" / "SO approval" text (an earlier
  // version did, via /ops completed/i and /so approval/i) — confirmed 2026-08-25 that
  // different calls' timelines use entirely different wording for this stage (e.g. one
  // call's step right after "Ops completed" is "To be sent for SRF", not "SO approval" at
  // all), so name-matching left the header button permanently hidden — even after
  // verifying — on every call whose next step isn't literally named "SO approval".

  // The card's real current stage — the card's own sticker (same flattened sticker_name field
  // the topbar sticker pill reads, kept in sync via kanban_card/update_card_sticker)
  // is now the only source; the
  // separate api/da/status_timeline fetch this used to also fall back to (and the local
  // override for the window before it loaded) was removed per request 2026-09-11 — it was
  // desyncing from the board column and leaking stale labels (e.g. "Closed Paid") into the
  // header/Subject on cards that hadn't actually reached that stage.
  const isAtArInvoiceColumn =
    Array.isArray(stepLabels) && currentStep != null && /ar invoice issued/i.test(stepLabels[currentStep - 1] || "");
  // Column-driven, same pattern as the other isAt*Column flags — while the card is physically
  // sitting on "Ops completed" (before it's moved on to "SO Sent for approval"), the header
  // action area must show nothing at all, regardless of what the granular DA status-timeline
  // says (it can already read "To be sent for SO approval" at this point, from verifying line
  // items — see handleToggleVerified's skipCardMove advance — which used to leak a button onto
  // this column even though the card hasn't reached the SO-approval column yet). Per request
  // 2026-09-10: reconfirmed no DA action button of any kind should show at this column, even
  // once verified — a same-day attempt to show it right after verify (before the column move)
  // was reverted.
  const isAtOpsCompletedColumn =
    Array.isArray(stepLabels) && currentStep != null && OPS_COMPLETED_COLUMN_PATTERN.test(stepLabels[currentStep - 1] || "");
  // Same masking problem as isAtArInvoiceColumn, but for column 4 ("SO Sent for approval").
  // Also reused by shouldShowDaActionButton further below.
  const opsCompletedStepIndex = Array.isArray(stepLabels)
    ? stepLabels.findIndex((label) => OPS_COMPLETED_COLUMN_PATTERN.test(label || ""))
    : -1;
  const isAtColumnAfterOpsCompleted =
    opsCompletedStepIndex !== -1 && currentStep != null && currentStep === opsCompletedStepIndex + 2;
  // POSH workflows run the SAIPEM SO approval flow but do not necessarily name that column "SO Sent
  // for approval", so for them the column right after "Ops Completed" is the SO approval column.
  // The Crew Hub Operations Flow and the Lamprell Saudi Flow follow the same column layout and SO approval UI as POSH.
  const isPoshWorkflowCard =
    POSH_WORKFLOW_PATTERN.test(card?.workflow_name ?? "") ||
    CREW_HUB_WORKFLOW_PATTERN.test(card?.workflow_name ?? "") ||
    LAMPRELL_WORKFLOW_PATTERN.test(card?.workflow_name ?? "");
  const isPoshAtSoApprovedColumn =
    isPoshWorkflowCard && opsCompletedStepIndex !== -1 && currentStep === opsCompletedStepIndex + 3;
  // Workflows that have their own "Send for SO Approval" column (e.g. BGP) are matched by that column's
  // title, not by workflow name. Their cards must reach it instead of being submitted to DA on the last
  // Verify tick.
  const hasSendForSoApprovalColumn =
    Array.isArray(stepLabels) && stepLabels.some((label) => SEND_FOR_SO_APPROVAL_COLUMN_PATTERN.test(label || ""));
  // Flows with an "Awaiting SO/PR Approval" column (Zamil Crew): the SO approval email is sent from the column
  // before it, the client's Approve / Reject shows on it, and approving moves the card on to the column where
  // the approved SO is uploaded.
  const awaitingSoPrStepIndex = Array.isArray(stepLabels)
    ? stepLabels.findIndex((label) => AWAITING_SO_PR_APPROVAL_COLUMN_PATTERN.test(label || ""))
    : -1;
  const isAtAwaitingSoPrColumn = awaitingSoPrStepIndex !== -1 && currentStep != null && currentStep === awaitingSoPrStepIndex + 1;
  // api/da/action_state's srt_flow marks the Subsea 7 flow: the column after "Ops Completed"
  // ("Awaiting SRT") has no SO approval process, only a "Send SRT request" email (same
  // da_action_email_draft + da_send_action_email path), and no Approve / Reject.
  // The card's own "Awaiting SRT" column marks the flow too, so the button does not wait on the flag.
  const isSubseaWorkflowCard = SUBSEA_WORKFLOW_PATTERN.test(card?.workflow_name ?? "");
  const isZakherWorkflowCard = ZAKHER_WORKFLOW_PATTERN.test(card?.workflow_name ?? "");
  // Zamil Marine sends "Send For PR" from the column after "Ops Completed"; it has no approve / reject step
  // and uses its own service for the line item and email calls.
  const salesLineItemService = isZamilMarineWorkflowCard ? zamilMarineService : daService;
  const isAtAwaitingSrtColumn =
    isSubseaWorkflowCard &&
    Array.isArray(stepLabels) &&
    currentStep != null &&
    AWAITING_SRT_COLUMN_PATTERN.test(stepLabels[currentStep - 1] || "");
  // Once the request is sent the card sits on "SRT Received", where the signed SRT is uploaded.
  const isAtSrtReceivedColumn =
    isSubseaWorkflowCard &&
    Array.isArray(stepLabels) &&
    currentStep != null &&
    SRT_RECEIVED_COLUMN_PATTERN.test(stepLabels[currentStep - 1] || "");
  // Operator board: a Subsea 7 swimlane card on "Approval Requested" sends the SRT request from there. The card
  // stays on the column with the Awaiting approval sticker until the client's Approved / Rejected is recorded.
  // The request can also be sent straight from "Sailed", where the line items are verified the same way.
  const isAtSubseaSailedColumn =
    isSubseaSwimlane({ title: card?.swimlaneTitle }) &&
    Array.isArray(stepLabels) &&
    currentStep != null &&
    isSailedColumnTitle(stepLabels[currentStep - 1]);
  const isOperatorSrtApprovalFlow =
    isAtSubseaSailedColumn ||
    (isSubseaSwimlane({ title: card?.swimlaneTitle }) &&
      Array.isArray(stepLabels) &&
      currentStep != null &&
      isApprovalRequestedColumnTitle(stepLabels[currentStep - 1]));
  // Operator board: a Subsea 7 swimlane card on "Approval Received" takes the signed SO, the signed SRT and the
  // optional approval email. A card whose SRT had no signature stays here (get_full_board signature_status
  // "missing") and takes only the SRT again.
  const isOperatorSrtReceivedFlow =
    isSubseaSwimlane({ title: card?.swimlaneTitle }) &&
    Array.isArray(stepLabels) &&
    currentStep != null &&
    isApprovalReceivedColumnTitle(stepLabels[currentStep - 1]);
  const isSrtResubmit =
    (isOperatorSrtReceivedFlow || isOperatorSrtApprovalFlow) && card?.signature_status === "missing";
  const isSrtFlow =
    soActionState?.srt_flow === true ||
    isAtAwaitingSrtColumn ||
    isAtSrtReceivedColumn ||
    isOperatorSrtApprovalFlow ||
    isOperatorSrtReceivedFlow;
  // Operator board: the signed SO is optional; only the signed SRT is required.
  const srtActiveUploadFields = isSrtResubmit
    ? srtUploadFields.slice(0, 1)
    : isOperatorSrtApprovalFlow
    ? srtUploadFields.map((field) => (field.name === "proof" ? { ...field, required: false } : field))
    : srtUploadFields;
  // The Operator board is not a DA board (isDaContext is false there), so the Subsea 7 Approval Requested and
  // Approval Received flows open the header button and its modals on their own, for any user, like their Action column.
  const isOperatorSrtFlow = isOperatorSrtApprovalFlow || isOperatorSrtReceivedFlow;
  // BGP, Lamprell Saudi and POSH Saudi swimlanes share the same SO approval and approved SO upload.
  const isOperatorSoSwimlane =
    isBgpSwimlane({ title: card?.swimlaneTitle }) ||
    isLamprellSaudiSwimlane({ title: card?.swimlaneTitle }) ||
    isPoshSaudiSwimlane({ title: card?.swimlaneTitle });
  // Operator board: a card of those swimlanes on "Approval Requested" uses the standard SO
  // approval flow (Send For SO approval email, then Approved / Rejected). It stays on the column with the Awaiting
  // approval sticker after the send and the backend moves it on once the approval is recorded.
  const isOperatorSoApprovalFlow =
    isOperatorSoSwimlane &&
    Array.isArray(stepLabels) &&
    currentStep != null &&
    isApprovalRequestedColumnTitle(stepLabels[currentStep - 1]);
  const isOperatorApprovalFlow = isOperatorSrtFlow || isOperatorSoApprovalFlow;
  // "Rejected by DA": the card lacks details needed before the DA board, or the DA sent it back.
  const isAtRejectedByDa =
    Array.isArray(stepLabels) && currentStep != null && isRejectedByDaColumnTitle(stepLabels[currentStep - 1]);
  // Operator board L&T and Subsea 7 "Approval Received": "Move Back to Operations" stays hidden.
  const isAtDaAssignApprovalReceived =
    (isLntSwimlane({ title: card?.swimlaneTitle }) &&
      Array.isArray(stepLabels) &&
      currentStep != null &&
      isApprovalReceivedColumnTitle(stepLabels[currentStep - 1])) ||
    (isOperatorSrtReceivedFlow && !isSrtResubmit);
  const isSrtApprovalContext = isDaVerifyContext || isOperatorApprovalFlow;
  // Operator board: a card of those swimlanes on "Approval Received" takes the signed SO the client sent and,
  // optionally, the client's approval email (da/da_upload_so_approval_proof); the backend then moves the
  // card on to "Sent to DA".
  const isOperatorSoReceivedFlow =
    isOperatorSoSwimlane &&
    Array.isArray(stepLabels) &&
    currentStep != null &&
    isApprovalReceivedColumnTitle(stepLabels[currentStep - 1]);
  // daStatusRefreshToken is bumped by onDaStatusRefresh after every action below, so the
  // authoritative button_state is refetched once per action instead of being called by hand.
  useEffect(() => {
    if (!canViewActionColumn && !isOperatorApprovalFlow) return;
    fetchSoActionState();
  }, [canViewActionColumn, isOperatorApprovalFlow, callId, daStatusRefreshToken, soActionStateResetToken, fetchSoActionState]);
  // Once the PR email is sent the Zamil Marine card sits on "PR Received", where the documents are uploaded.
  const isAtPrReceivedColumn =
    isZamilMarineWorkflowCard &&
    Array.isArray(stepLabels) &&
    currentStep != null &&
    PR_RECEIVED_COLUMN_PATTERN.test(stepLabels[currentStep - 1] || "");
  const isCardAtSoApprovalColumn =
    isAtPrReceivedColumn ||
    isAtAwaitingSoPrColumn ||
    isOperatorSrtApprovalFlow ||
    isOperatorSrtReceivedFlow ||
    isOperatorSoApprovalFlow ||
    (isSrtFlow && (isAtColumnAfterOpsCompleted || isAtAwaitingSrtColumn || isAtSrtReceivedColumn)) ||
    (Array.isArray(stepLabels) && currentStep != null && SO_SENT_FOR_APPROVAL_COLUMN_PATTERN.test(stepLabels[currentStep - 1] || "")) ||
    (Array.isArray(stepLabels) && currentStep != null && SEND_FOR_SO_APPROVAL_COLUMN_PATTERN.test(stepLabels[currentStep - 1] || "")) ||
    (isPoshWorkflowCard && isAtColumnAfterOpsCompleted) ||
    (isZamilMarineWorkflowCard && isAtColumnAfterOpsCompleted);
  // What column 4's header action actually renders from (see the header action block below).
  //
  // api/da/action_state can report button_state "approved" for a call that is still physically
  // sitting on column 4 — recording an approval moves the card ON to column 5 ("SO/PO Approval
  // Received"), which renders the Approved/Upload-Approval-Email UI through its own
  // isAtSoApprovalDecisionColumn branch, so an "approved" reading while the card is still on
  // column 4 is a leftover from an earlier cycle of the same call, not this one. Trusting it
  // there replaced the "Send For SO approval" action with the Upload Approval Email UI on cards
  // that had only just arrived at the column (reported 2026-09-24). Only an approval recorded in
  // this session (didApproveSoInSession) keeps the card showing Approved on column 4, and that's
  // purely to avoid a flash while the column move is still in flight. "awaiting_approval" is
  // trusted as persisted — that's the state worth surviving a card reopen.
  const effectiveSoButtonState =
    // Subsea 7 operator cards stay on "Approval Requested" once approved (to upload the SRT), so it is trusted.
    isCardAtSoApprovalColumn && !isOperatorSrtApprovalFlow && soActionState?.button_state === "approved" && !didApproveSoInSession
      ? "send"
      : soActionState?.button_state;
  // Operator Subsea 7: one call has several SOs, so send / approve / reject act on the open panel's SO only.
  const cardSalesOrders = (isOperatorSrtApprovalFlow && soActionState?.sales_orders) || [];
  const openSo = cardSalesOrders.find((so) => String(so.sales_order_id) === String(formValues.salesOrderId));
  const canSendSrt = openSo ? isSoSendable(openSo) : effectiveSoButtonState === "send" && hasVerifiedAllItems;
  const canSendAllSrt = cardSalesOrders.length > 1 && cardSalesOrders.every(isSoSendable);
  // SO of the email being written; undefined sends every SO of the card.
  const emailSalesOrderIdRef = useRef(undefined);
  // The Sales Order tab's own "Action" column (Verify + Delete, further below) needs a
  // different, column-POSITION-driven flag rather than isCardAtSoApprovalColumn's text match —
  // each department/client swimlane on the multi-workflow board runs its own column set (see
  // WorkflowAccordion/WorkflowColumns — e.g. Supervisor/Operator's column right after "Ops
  // Completed" is literally named "SO Sent for approval", but Subsea 7's is "Awaiting SRT"),
  // so a fixed name match only ever worked for the one workflow that happens to use that
  // wording. Per request 2026-09-11: show the Action column on whichever column comes
  // immediately after "Ops Completed" in THIS card's own workflow, regardless of its name.
  // Deliberately NOT reused for isCardAtSoApprovalColumn's own consumers (the header SO
  // approval email/decision button flow) — that flow is specifically about the SO-approval
  // sub-stage and must stay scoped to workflows that actually name a column that way.
  // api/da/status_timeline is no longer fetched here (removed per request 2026-09-11 — it was
  // the source of a "Closed Paid" label leaking into the Subject on cards that hadn't actually
  // reached that stage, and desynced from the board column in general). The card's own sticker
  // is now the only source for the real current stage; verify-tick and invoice-upload no longer
  // locally advance/revert this label (see handleToggleVerified / handleUploadInvoiceIssuance).
  const effectiveNextDaStatusLabel = formValues?.sticker_name || card?.sticker_name;

  // Stage-category flags, all derived from the real current stage name above so the button's
  // content self-heals to match the DA Status Timeline whenever the real data changes —
  // forward (verify, send email, record a decision) or backward (a rejection reverts it) — the
  // full sequence is real api/da/status_timeline rows (Ops completed → To be sent for SO
  // approval/SRF → Awaiting SO approval → Invoice Issuance → Invoice dispatched → Awaiting
  // payment → Closed paid), so reading the sticker directly replaces the old local-only
  // sub-flow simulation state that used to track these one click at a time.
  // "Awaiting" / "Closed" are structural/status words, not the varying approval-type noun (SO
  // approval / SRF / etc), so matching them is safe. "Invoice dispatched"
  // is also a decision checkpoint (client acknowledging the dispatched invoice) even though its
  // name doesn't literally say "awaiting" — Approve moves it on to Awaiting payment, Reject
  // reverts to Invoice Issuance so a corrected invoice can be re-sent.
  // On column 4 ("SO Sent for approval") this is no longer consulted for the decision UI —
  // that's now driven directly by api/da/action_state's button_state (see soActionState above),
  // which is authoritative and immune to the granular-status/board-column desync this flag used
  // to have to guard against. Still used as-is for every other awaiting-decision stage (Invoice
  // dispatched / Awaiting payment).
  const isAwaitingDecisionStage = /awaiting|invoice dispatched/i.test(effectiveNextDaStatusLabel || "");
  const isRealInvoiceIssuanceStage = /invoice issuance/i.test(effectiveNextDaStatusLabel || "");
  const isTerminalClosedStage = /closed/i.test(effectiveNextDaStatusLabel || "");
  // Every stage in the real sequence is now explicitly identified above (awaiting-decision /
  // invoice-issuance / closed) EXCEPT the one that still needs an email sent before it can
  // advance (e.g. "To be sent for SO approval" / "To be sent for SRF" — wording that varies per
  // call, per the useMemo comment above). handleAdvanceDaStatusFromHeader and daActionButtonLabel
  // below both treat that remaining case as the default ("needs email") rather than matching a
  // fixed prefix like /^to be sent for/i — that name-match used to be the bug: any call whose
  // wording didn't match fell through to a plain-advance branch that skipped the email step
  // entirely, silently jumping straight to "Awaiting SO approval" on a single click. Defaulting
  // to "needs email" for anything unrecognized instead means an unmatched wording can only ever
  // show the modal one extra time, never skip it.

  // The button shows the real current stage's own name (effectiveNextDaStatusLabel) — its
  // wording varies per call (seen as "SO approval", "To be sent for SRF", etc.), so a fixed
  // string would be wrong/misleading on calls using different wording. For the "needs email"
  // stage specifically, the real label already reads as "To be sent for X" — prefixing it with
  // another "Send for" produced the grammatically doubled "Send for To be sent for SO approval",
  // so strip that leading phrase for display only (detection above still reads the raw label).
  const displayStageLabel = (effectiveNextDaStatusLabel || "").replace(/^to be sent for\s+/i, "") || effectiveNextDaStatusLabel;
  const daActionButtonLabel = isTerminalClosedStage
    ? "Closed Paid"
    : isRealInvoiceIssuanceStage
    ? "Send for Invoice Dispatch"
    : displayStageLabel
    ? `Send for ${displayStageLabel}`
    : displayStageLabel;

  // "Send for SO approval" specifically should only show once the card's board column
  // (the footer stepper — currentStep/stepLabels, same source get_full_board feeds it)
  // has actually reached the "SO Sent for approval" column, not just once the DA's own
  // (coarser-independent, sub-stage-level) status timeline says the next email to send is
  // the SO approval one. Deliberately scoped to only this one wording — NOT a general
  // footer/DA-status name-match, which is exactly the bug class the comment above this
  // already fixed once: different calls phrase other sub-stages differently, so matching
  // those against column names would silently hide the button forever on calls whose
  // wording doesn't line up.
  const isSoApprovalActionButton =
    !isTerminalClosedStage && !isRealInvoiceIssuanceStage && !isAwaitingDecisionStage && /so approval/i.test(displayStageLabel || "");
  const shouldShowDaActionButton = !isSoApprovalActionButton || isCardAtSoApprovalColumn;

  // Looks up a board column's own title by pattern rather than a hardcoded literal string —
  // getColumnIdFromStepLabel (CardForm.jsx) needs an exact (trim+lowercase) match against the
  // column's real title, and hardcoding "AR invoice issued/ Submitted to FDA" here risks a
  // silent no-op advance if the real title's punctuation/spacing differs even slightly.
  const findBoardColumnLabel = (pattern) =>
    (Array.isArray(stepLabels) ? stepLabels.find((label) => pattern.test(label || "")) : null) ?? null;

  // McDermott cards are submitted to DA from the Sales Order tab while they are still on an earlier
  // column: the line items are ticked there, and ticking the last one moves the card to the
  // "Submitted to DA" column and closes it. SAIPEM's last column is named "Submitted to FDA", so it
  // never matches.
  const submittedToDaStepIndex = Array.isArray(stepLabels)
    ? stepLabels.findIndex((label) => /submitted to da(?!\w)/i.test(label || ""))
    : -1;
  const isBeforeSubmittedToDa =
    submittedToDaStepIndex !== -1 && currentStep != null && currentStep <= submittedToDaStepIndex;
  // On the "Submitted to DA" column itself the Verify/Delete column stays, and verifying the last line
  // item just closes the card (it is already there, so nothing to move).
  const isAtSubmittedToDaColumn =
    submittedToDaStepIndex !== -1 && currentStep != null && currentStep === submittedToDaStepIndex + 1;
  // L&T workflow: Verify/Delete also show on its "SO sent for SCC" column, matched by name since
  // that column is not guaranteed to sit directly after "Ops Completed".
  const isAtSoSentForSccColumn =
    Array.isArray(stepLabels) && currentStep != null && /so sent for scc/i.test(stepLabels[currentStep - 1] || "");
  // Operator board: the Action column (Verify/Delete) also shows on its "Approval Requested" column.
  const isAtApprovalRequestedColumn =
    Array.isArray(stepLabels) && currentStep != null && isApprovalRequestedColumnTitle(stepLabels[currentStep - 1]);
  // Operator board L&T: Verify/Delete show on its "Sailed" column, and verifying every line item closes the card.
  const isAtLntSailedColumn =
    Array.isArray(stepLabels) &&
    currentStep != null &&
    isSailedColumnTitle(stepLabels[currentStep - 1]) &&
    (isLntSwimlane({ title: card?.swimlaneTitle }) || isLntSwimlane({ title: card?.workflow_name }));
  const isAtSccReceivedColumn =
    Array.isArray(stepLabels) && currentStep != null && /scc received/i.test(stepLabels[currentStep - 1] || "");
  // Zamil Marine's "PR Received / Submitted to FDA" column is the PR Received column, which keeps the Upload Documents action.
  const isAtSubmittedToFdaColumn =
    !isAtPrReceivedColumn &&
    Array.isArray(stepLabels) && currentStep != null && /submitted to fda/i.test(stepLabels[currentStep - 1] || "");
  // Subsea 7 (an "Awaiting SRT" column in its workflow) shows the Action column only while the card is
  // on "Awaiting SRT" itself, not on the columns before or after it.
  const hasAwaitingSrtColumn =
    isSubseaWorkflowCard && Array.isArray(stepLabels) && stepLabels.some((label) => AWAITING_SRT_COLUMN_PATTERN.test(label || ""));
  // Zakher Marine cards are verified only once they sit on "Submitted to DA" itself, so the Action
  // column stays hidden on every earlier column.
  // Workflows with their own "Send for SO Approval" column (e.g. BGP) show it only while the card is on
  // that column, not on the earlier columns that precede their "Submitted to DA" column.
  const isAtSendForSoApprovalColumn =
    Array.isArray(stepLabels) &&
    currentStep != null &&
    SEND_FOR_SO_APPROVAL_COLUMN_PATTERN.test(stepLabels[currentStep - 1] || "");
  // Lamprell UAE Flow: Verify/Delete show only while the card is on its "Send for PO Approval" column, and
  // verifying the last line item closes the card.
  const isLamprellUaeWorkflowCard = LAMPRELL_UAE_WORKFLOW_PATTERN.test(card?.workflow_name ?? "");
  const isAtSendForPoApprovalColumn =
    Array.isArray(stepLabels) &&
    currentStep != null &&
    SEND_FOR_PO_APPROVAL_COLUMN_PATTERN.test(stepLabels[currentStep - 1] || "");
  // "Approval Requested" shows the usual Action column (verify tick + delete bin) to every user.
  const canUseActionColumn =
    canViewActionColumn || isAtApprovalRequestedColumn || isAtLntSailedColumn || isAtSubseaSailedColumn;
  const showActionColumn =
    isAtApprovalRequestedColumn ||
    isAtLntSailedColumn ||
    isAtSubseaSailedColumn ||
    (canViewActionColumn &&
    (isLamprellUaeWorkflowCard
      ? isAtSendForPoApprovalColumn
      : isZakherWorkflowCard
      ? isAtSubmittedToDaColumn
      : hasAwaitingSrtColumn
      ? isAtAwaitingSrtColumn
      : hasSendForSoApprovalColumn
      ? isAtSendForSoApprovalColumn
      : isAtColumnAfterOpsCompleted || isBeforeSubmittedToDa || isAtSubmittedToDaColumn || isAtSoSentForSccColumn));

  // Zakher Marine: moving a card to "Submitted to DA" (footer step click) while all its line items are
  // already verified closes the card, same as ticking the last item there. Only a change of column
  // counts, so opening a card that already sits on the column does not close it.
  const previousStepRef = useRef(currentStep);
  useEffect(() => {
    const previousStep = previousStepRef.current;
    previousStepRef.current = currentStep;
    if (isZakherWorkflowCard && isAtSubmittedToDaColumn && previousStep !== currentStep && hasVerifiedAllItems) {
      onCloseCard?.();
    }
  }, [currentStep, isZakherWorkflowCard, isAtSubmittedToDaColumn, hasVerifiedAllItems, onCloseCard]);

  // "SO/PO Approval Received" (column 5) is the client-decision column for the SO approval
  // sent at column 4 — approving moves on to column 6, rejecting reverts to column 4 (see
  // handleApproveDaClientDecision / handleRejectDaClientDecision below). Being physically on
  // this column always means "awaiting that decision" (there's no other sub-state parked
  // here — a decision always moves the card off it), so this is footer/column-driven rather
  // than text-matched against the granular DA status wording, same reasoning as
  // isCardAtSoApprovalColumn above.
  // Position-driven (same pattern as isAtColumnAfterOpsCompleted): whichever column comes
  // immediately after "SO Sent for approval" in THIS card's own workflow, regardless of its
  // name. Only the Supervisor/Operator workflow literally names it "SO/PO Approval Received" —
  // on the other workflows Approve moved the card one column on to a differently-named column,
  // so the "Approved" label flashed on column 4 and then vanished the moment the column changed
  // (reported 2026-09-16). The old name match is kept as a fallback for any workflow where
  // that column isn't directly after "SO Sent for approval".
  const soSentForApprovalStepIndex = Array.isArray(stepLabels)
    ? stepLabels.findIndex((label) => SO_SENT_FOR_APPROVAL_COLUMN_PATTERN.test(label || ""))
    : -1;
  const isAtSoApprovalDecisionColumn =
    (soSentForApprovalStepIndex !== -1 && currentStep != null && currentStep === soSentForApprovalStepIndex + 2) ||
    (Array.isArray(stepLabels) && currentStep != null && /so\s*\/?\s*po approval received/i.test(stepLabels[currentStep - 1] || ""));
  // Where the card lands once the SO is approved, which is where "Upload Approved SO" shows.
  // Workflows with their own "Send for SO Approval" column show it on the column right after it.
  const sendForSoApprovalStepIndex = Array.isArray(stepLabels)
    ? stepLabels.findIndex((label) => SEND_FOR_SO_APPROVAL_COLUMN_PATTERN.test(label || ""))
    : -1;
  const isAtColumnAfterSendForSoApproval =
    awaitingSoPrStepIndex !== -1
      ? currentStep != null && currentStep === awaitingSoPrStepIndex + 2
      : sendForSoApprovalStepIndex !== -1 && currentStep != null && currentStep === sendForSoApprovalStepIndex + 2;
  // SAIPEM's own "SO Sent for approval" flow lands on the column after it (isAtSoApprovalDecisionColumn).
  const isAtApprovedSoUploadColumn =
    isPoshAtSoApprovedColumn || isAtColumnAfterSendForSoApproval || isAtSoApprovalDecisionColumn;

  // State for the SO Approval email modal, opened from the header action button when
  // effectiveNextDaStatusLabel is the "SO Approval" stage. Sends via api/da/da_send_action_email
  // (see handleCreateSoApprovalEmail) — the DA status itself still only advances via
  // onAdvanceDaStage's normal click path, same as every other status; this just triggers the
  // real email send and refetches the timeline so any server-side change shows up.
  const [showSoApprovalEmailModal, setShowSoApprovalEmailModal] = useState(false);
  const mwpEmail = useMwpPaymentEmailStore((state) => state.mwpEmail);
  const isMwpEmailLoading = useMwpPaymentEmailStore((state) => state.isMwpEmailLoading);
  const openMwpEmail = useMwpPaymentEmailStore((state) => state.openMwpEmail);
  const closeMwpEmail = useMwpPaymentEmailStore((state) => state.closeMwpEmail);
  const sendMwpEmail = useMwpPaymentEmailStore((state) => state.sendMwpEmail);
  const isMwpEmailSending = useMwpPaymentEmailStore((state) => state.isMwpEmailSending);
  const [isSendingSoApprovalEmail, setIsSendingSoApprovalEmail] = useState(false);

  // The label the modal's Subject should echo. Deliberately captured explicitly per open call
  // (see handleOpenSoApprovalEmailModal below) instead of always reading daActionButtonLabel at
  // render time — daActionButtonLabel is driven by the granular DA status-timeline
  // (effectiveNextDaStatusLabel), which can disagree with the board-column-driven
  // isCardAtSoApprovalColumn/soActionState path (the same desync class already hit on column 4
  // before). When "Send For SO approval" is the button actually clicked, the Subject must say
  // that column's real name, not whatever the (possibly stale/desynced) granular status says.
  const [modalActionLabel, setModalActionLabel] = useState("");

  // Prefills the modal's "To" field — api/da/da_action_email_draft/{call_id} →
  // { status: "success", data: { recipient } }. Fetched right before opening the modal (see
  // handleOpenSoApprovalEmailModal) rather than on mount, since it's only relevant once staff
  // is actually about to send this stage's email.
  const [draftRecipientEmail, setDraftRecipientEmail] = useState("");

  // Prefills the modal's "Cc" field from the same draft response (data.cc) — the backend owns
  // the cc list for this stage just like the recipient; empty string when it sends none.
  const [draftCcEmail, setDraftCcEmail] = useState("");

  // Prefills the modal's message from the same draft response (data.body) — HTML with the Sedres
  // signature + logo already at the end, so no signature is added on our side.
  const [draftBody, setDraftBody] = useState("");

  // Prefills the modal's "Subject" from the same draft response (data.subject) — the backend
  // owns the subject wording for this stage.
  const [draftSubject, setDraftSubject] = useState("");

  // Pre-loaded attachments passed to SoApprovalEmailModal — only the backend's stage document
  // (the sales order itself) from da_action_email_draft.
  const [preLoadedDocuments, setPreLoadedDocuments] = useState([]);

  // Invoice Issuance modal — opened once staff records the client's approval. Reuses the
  // existing UploadInvoiceModal (components/UploadInvoiceModal.jsx), same component the
  // Vendor/Transport/Hotel portals already use for invoice upload. The upload itself persists
  // via da/da_upload_invoice (see handleUploadInvoiceIssuance) — the client-decision states
  // that follow it are still local-only simulation, same as the rest of this stage.
  const [showInvoiceIssuanceModal, setShowInvoiceIssuanceModal] = useState(false);
  const [showApprovedSoUploadModal, setShowApprovedSoUploadModal] = useState(false);
  const [isUploadingApprovedSo, setIsUploadingApprovedSo] = useState(false);
  const [approvedSoUploadError, setApprovedSoUploadError] = useState("");

  // api/da/da_action_email_draft/{call_id} — { status: "success", data: { recipient,
  // stage_document_id? } }. Best effort: if it fails or callId is missing, the modal just opens
  // with an empty "To" instead of blocking staff from sending the email at all. Line items'
  // Supporting Documents are NOT pre-attached — the sales order document already contains them;
  // staff adds any extra files via the modal's "+ Add".
  //
  // stage_document_id (when present) is a document the backend already generated/holds for
  // this stage — confirmed via a live response carrying it (2026-09-15) even though it isn't
  // one of the SO line items' own Supporting Documents. It used to be fetched and silently
  // dropped, so staff saw "Attachments (0)" even though the backend had a real document for
  // this stage; it's now surfaced as its own pre-loaded attachment entry and threaded through
  // to handleCreateSoApprovalEmail below so it's actually sent, not just shown.
  // document_url (added to the response 2026-09-15) is that same document's file URL — passed
  // through as this entry's `url` so SoApprovalEmailModal's handleOpenAttachment can actually
  // open/preview it instead of the name-only placeholder from before.
  const handleOpenSoApprovalEmailModal = async (actionLabel, salesOrderId) => {
    emailSalesOrderIdRef.current = salesOrderId;
    setModalActionLabel(actionLabel || daActionButtonLabel);

    const docs = [];

    if (!callId) {
      setPreLoadedDocuments(docs);
      setShowSoApprovalEmailModal(true);
      return;
    }
    try {
      const { data } = await daService.getActionEmailDraft(callId, boardCardId, salesOrderId);
      // The SRT request has no manual fallback: the backend refuses the draft until the SO Confirmation exists.
      if (isSrtFlow && data?.status === "error") {
        useAlertReducer.getState().error(data.message || "Failed to load the SRT request email draft.");
        return;
      }
      setDraftRecipientEmail(data?.data?.recipient || "");
      setDraftCcEmail(data?.data?.cc || "");
      setDraftBody(data?.data?.body || "");
      setDraftSubject(data?.data?.subject || "");
      const stageDocumentId = data?.data?.stage_document_id ?? null;
      const stageDocumentUrl = data?.data?.document_url || null;
      if (stageDocumentId != null) {
        docs.push({
          stage_document_id: stageDocumentId,
          name: stageDocumentUrl ? stageDocumentUrl.split("/").pop() : `Attached document #${stageDocumentId}`,
          url: stageDocumentUrl,
        });
      }
    } catch (err) {
      if (isSrtFlow && err?.response?.data?.message) {
        useAlertReducer.getState().error(err.response.data.message);
        return;
      }
      setDraftRecipientEmail("");
      setDraftCcEmail("");
      setDraftBody("");
      setDraftSubject("");
    }
    setPreLoadedDocuments(docs);
    setShowSoApprovalEmailModal(true);
  };

  const showPrEmailModal = useZamilMarineStore((state) => state.showPrEmailModal);
  const selectedPrEmailDraft = useZamilMarineStore((state) => state.selectedPrEmailDraft);
  const isPrEmailDraftLoading = useZamilMarineStore((state) => state.isPrEmailDraftLoading);
  const isPrEmailSending = useZamilMarineStore((state) => state.isPrEmailSending);
  const openPrEmailModal = useZamilMarineStore((state) => state.openPrEmailModal);
  const closePrEmailModal = useZamilMarineStore((state) => state.closePrEmailModal);
  const sendPrEmail = useZamilMarineStore((state) => state.sendPrEmail);
  const showUploadDocumentsModal = useZamilMarineStore((state) => state.showUploadDocumentsModal);
  const isUploadingDocuments = useZamilMarineStore((state) => state.isUploadingDocuments);
  const uploadDocumentsError = useZamilMarineStore((state) => state.uploadDocumentsError);
  const openUploadDocumentsModal = useZamilMarineStore((state) => state.openUploadDocumentsModal);
  const closeUploadDocumentsModal = useZamilMarineStore((state) => state.closeUploadDocumentsModal);
  const uploadZamilMarineDocuments = useZamilMarineStore((state) => state.uploadDocuments);

  // The email draft's stage document is passed on through the endpoint's own stage_document_id field,
  // so it is only shown as a pre-loaded attachment here.
  const prEmailPreLoadedDocuments = useMemo(() => {
    const stageDocumentId = selectedPrEmailDraft?.stage_document_id ?? null;
    if (stageDocumentId == null) return [];
    const stageDocumentUrl = selectedPrEmailDraft?.document_url || null;
    return [
      {
        stage_document_id: stageDocumentId,
        name: stageDocumentUrl ? stageDocumentUrl.split("/").pop() : `Attached document #${stageDocumentId}`,
        url: stageDocumentUrl,
      },
    ];
  }, [selectedPrEmailDraft]);

  const handleOpenPrEmailModal = () => {
    if (!callId) {
      useAlertReducer.getState().error("No call identifier available for this card.");
      return;
    }
    openPrEmailModal(callId);
  };

  const handleSendPrEmail = async (emailData) => {
    if (!callId) {
      useAlertReducer.getState().error("No call identifier available for this card.");
      return;
    }
    const rawAttachments = emailData?.attachments || [];
    const stageDocumentEntry = rawAttachments.find((file) => !(file instanceof File) && file?.stage_document_id != null);
    const libraryEntries = rawAttachments.filter(
      (file) => !(file instanceof File) && file?.stage_document_id == null && file?.url
    );
    const fetchedLibraryFiles = [];
    for (const doc of libraryEntries) {
      try {
        const res = await fetch(doc.url);
        const blob = await res.blob();
        fetchedLibraryFiles.push(new File([blob], doc.name, { type: blob.type }));
      } catch {
        useAlertReducer.getState().error(`Couldn't attach "${doc.name}" from the Document Library — sending without it.`);
      }
    }

    const formData = new FormData();
    formData.append("call_id", callId);
    formData.append("to", emailData?.to ?? "");
    formData.append("cc", emailData?.cc ?? "");
    formData.append("subject", emailData?.subject ?? "");
    formData.append("body", emailData?.message ?? "");
    if (stageDocumentEntry) formData.append("stage_document_id", stageDocumentEntry.stage_document_id);
    [...rawAttachments.filter((file) => file instanceof File), ...fetchedLibraryFiles]
      .forEach((file) => formData.append("attachments[]", file));

    const { ok, message } = await sendPrEmail(formData);
    if (!ok) {
      useAlertReducer.getState().error(message || "Failed to send the PR email.");
      return;
    }
    // Optimistic — the action_state refetch from onDaStatusRefresh confirms it.
    setSoActionState((prev) => ({ ...prev, button_state: "awaiting_approval" }));
    // Sending the PR email moves the card from the column after "Ops Completed" to "PR Received",
    // where the Upload Documents button shows.
    const prReceivedLabel = Array.isArray(stepLabels) && currentStep != null ? stepLabels[currentStep] : null;
    if (isAtColumnAfterOpsCompleted && prReceivedLabel) {
      onAdvanceDaStage?.({ label: prReceivedLabel, skipStatusUpdate: true });
    }
    if (refreshSalesOrder) refreshSalesOrder();
    onDaStatusRefresh?.();
    useAlertReducer.getState().success(message || "PR email sent.");
  };

  const handleUploadZamilMarineDocuments = async (filesByField) => {
    if (!callId) {
      useAlertReducer.getState().error("No call identifier available for this card.");
      return;
    }
    const formData = new FormData();
    formData.append("call_id", callId);
    for (const { name } of zamilMarineUploadFields) {
      const [file] = await compressPdfFiles(filesByField?.[name] ?? []);
      if (file) formData.append(name, file);
    }
    const { ok, movedToDa } = await uploadZamilMarineDocuments(formData);
    if (!ok) return;
    useAlertReducer.getState().success("Documents uploaded.");
    if (refreshSalesOrder) refreshSalesOrder();
    onDaStatusRefresh?.();
    // The backend moves the card to the DA board once everything is in.
    if (movedToDa) onCloseCard?.();
  };

  const handleAdvanceDaStatusFromHeader = () => {
    if (!effectiveNextDaStatusLabel || isTerminalClosedStage || isAwaitingDecisionStage) return;
    if (isRealInvoiceIssuanceStage) {
      setShowInvoiceIssuanceModal(true);
      return;
    }
    // isSoApprovalDaStatus is the safe default for every other stage (see its declaration
    // above) — always requires the email confirmation before advancing, never a silent direct
    // advance, since there's no longer any real stage left in the sequence that should skip it.
    handleOpenSoApprovalEmailModal();
  };

  // api/da/da_send_action_email — multipart/form-data: { call_id, to, subject, body,
  // stage_document_id?, attachments[]? } → { status: true, sticker_id, status_id, status_name }
  // on success, or { status: "error" | false, message } (call_id/to/subject/body missing,
  // stage_document_id not found, or no next status left in this call's sequence) on failure.
  // Backend rejects a JSON body outright ("call_id, to, subject and body are required" even
  // when every field is present) — it only reads multipart form fields, same as
  // da_upload_invoice. Field name "attachments[]" confirmed against the real API contract
  // 2026-09-10.
  //
  // emailData.attachments (files picked in SoApprovalEmailModal's "+ Add") used to be silently
  // dropped here — collected in the modal's local state but never appended to this FormData, so
  // nothing was ever actually sent to the backend.
  //
  // emailData.attachments can also contain the pre-loaded stage document entry (see
  // handleOpenSoApprovalEmailModal — a plain { stage_document_id, name } object, not a browser
  // File) — that one has no bytes to upload, so it goes through the endpoint's own
  // stage_document_id field instead of attachments[]; only real Files are appended there. Staff
  // can still remove it via the modal's "×" before sending, which simply leaves it out here.
  //
  // emailData.attachments can also contain documents picked via "From Document Library" (see
  // SoApprovalEmailModal's DocumentLibraryPickerModal) — plain { id, name, url } objects, not
  // Files, and with no stage_document_id either (they're not the special stage document). The
  // backend has no known "attach by URL/id" field, so these are fetched into real Files here and
  // sent through the same attachments[] the endpoint already accepts. If a fetch fails (e.g. the
  // document host doesn't allow cross-origin reads), that one document is skipped and reported —
  // send still proceeds with everything else rather than blocking the whole email.
  const handleCreateSoApprovalEmail = async (emailData) => {
    if (!callId) {
      useAlertReducer.getState().error("No call identifier available for this card.");
      return;
    }
    setIsSendingSoApprovalEmail(true);
    try {
      const rawAttachments = emailData?.attachments || [];
      const stageDocumentEntry = rawAttachments.find((file) => !(file instanceof File) && file?.stage_document_id != null);
      const libraryEntries = rawAttachments.filter(
        (file) => !(file instanceof File) && file?.stage_document_id == null && file?.url
      );
      const fetchedLibraryFiles = [];
      for (const doc of libraryEntries) {
        try {
          const res = await fetch(doc.url);
          const blob = await res.blob();
          fetchedLibraryFiles.push(new File([blob], doc.name, { type: blob.type }));
        } catch {
          useAlertReducer.getState().error(`Couldn't attach "${doc.name}" from the Document Library — sending without it.`);
        }
      }

      const formData = new FormData();
      formData.append("call_id", callId);
    if (boardCardId) formData.append("card_id", boardCardId);
      if (emailSalesOrderIdRef.current) formData.append("sales_order_id", emailSalesOrderIdRef.current);
      formData.append("to", emailData?.to ?? "");
      formData.append("cc", emailData?.cc ?? "");
      formData.append("subject", emailData?.subject ?? "");
      formData.append("body", emailData?.message ?? "");
      if (stageDocumentEntry) formData.append("stage_document_id", stageDocumentEntry.stage_document_id);
      [...rawAttachments.filter((file) => file instanceof File), ...fetchedLibraryFiles]
        .forEach((file) => formData.append("attachments[]", file));
      const { data } = await daService.sendActionEmail(formData);
      if (!data || data.status === "error" || data.status === false) {
        useAlertReducer.getState().error(data?.message || `Failed to send ${effectiveNextDaStatusLabel || "approval"} email.`);
        return;
      }
      setShowSoApprovalEmailModal(false);
      // Subsea 7 (srt_flow): sending the SRT request moves the card from "Awaiting SRT" to "SRT Received",
      // where the SRT upload shows.
      if (isSrtFlow) {
        setSoActionState((prev) => ({ ...prev, button_state: "awaiting_approval" }));
        const srtReceivedLabel =
          Array.isArray(stepLabels) && currentStep != null ? stepLabels[currentStep] : null;
        if (!isOperatorSrtApprovalFlow && !isAtSrtReceivedColumn && srtReceivedLabel) {
          onAdvanceDaStage?.({ label: srtReceivedLabel, skipStatusUpdate: true });
        }
        // Sent from "Sailed": the backend moves the card to "Approval Requested"; closing reloads the board.
        if (isAtSubseaSailedColumn) onCloseCard?.();
      } else {
        // Optimistic — the action_state refetch triggered by onDaStatusRefresh below confirms it;
        // this just avoids a flash back to "Send For SO approval" while that refetch is in flight.
        setSoActionState((prev) => ({ ...prev, button_state: "awaiting_approval" }));
        setDidApproveSoInSession(false);
        // Zamil Crew: sending the email moves the card on to "Awaiting SO/PR Approval".
        const awaitingSoPrLabel = Array.isArray(stepLabels) && currentStep != null ? stepLabels[currentStep] : null;
        if (awaitingSoPrStepIndex !== -1 && !isAtAwaitingSoPrColumn && awaitingSoPrLabel) {
          onAdvanceDaStage?.({ statusId: data.status_id, label: awaitingSoPrLabel, skipStatusUpdate: true });
        }
      }
      // Deliberately NOT moving the board column here (no onAdvanceDaStage call) — sending the
      // SO approval email keeps the card on "SO Sent for approval" (column 4) itself; the
      // Awaiting-decision UI shows right there too (see isCardAtSoApprovalColumn + soActionState
      // in the render below). Approving is what moves the column on to "AR invoice issued" (see
      // handleApproveDaClientDecision). Column 5 ("SO/PO Approval Received") is no longer used by
      // this flow at all — its own header action was removed per request, so a card must never
      // be parked there with nothing to do.
      if (refreshSalesOrder) refreshSalesOrder();
      onDaStatusRefresh?.();
      useAlertReducer.getState().success(
        `${data.status_name || effectiveNextDaStatusLabel || "Approval"} email sent.`
      );
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        `Failed to send ${effectiveNextDaStatusLabel || "approval"} email.`;
      useAlertReducer.getState().error(msg);
    } finally {
      setIsSendingSoApprovalEmail(false);
    }
  };

  // api/da/da_record_client_decision — { call_id, decision: 1|0 } → { status: true, sticker_id,
  // status_id, status_name } on success, or { status: "error" | false, message } (call_id/decision
  // missing, or no previous/next status left in this call's sequence) on failure. Shared by all
  // three Accept/Reject decision points below (SO approval, invoice, payment) since the endpoint
  // is generic per call_id — the backend tracks sequence position itself.
  const [isRecordingDaClientDecision, setIsRecordingDaClientDecision] = useState(false);

  const recordDaClientDecision = async (decision) => {
    if (!callId) {
      useAlertReducer.getState().error("No call identifier available for this card.");
      return null;
    }
    setIsRecordingDaClientDecision(true);
    try {
      const { data } = await daService.recordClientDecision({
        call_id: callId,
        card_id: boardCardId,
        decision,
        ...(openSo ? { sales_order_id: openSo.sales_order_id } : {}),
      });
      if (!data || data.status === "error" || data.status === false) {
        useAlertReducer.getState().error(data?.message || "Failed to record the client's decision.");
        return null;
      }
      if (refreshSalesOrder) refreshSalesOrder();
      // Bumps daStatusRefreshToken, which both DA.jsx's Summary-tab Status Timeline
      // (api/da/status_timeline) and the soActionState effect above react to by refetching —
      // no explicit fetchSoActionState() here, that fired the same GET twice per click.
      onDaStatusRefresh?.();
      return data;
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Failed to record the client's decision.";
      useAlertReducer.getState().error(msg);
      return null;
    } finally {
      setIsRecordingDaClientDecision(false);
    }
  };

  // Generic Approve/Reject for whichever "Awaiting X" stage is currently active (SO approval,
  // payment, etc. — see isAwaitingDecisionStage) — recordDaClientDecision already advances or
  // reverts the backend's real sequence position by one, so no per-substage handler is needed.
  // The SO-approval decision point is the one exception: recordDaClientDecision only moves the
  // granular DA sub-status, not the board column, so approving it also explicitly moves the
  // column on to "AR invoice issued" (column 6). The decision UI shows on "SO Sent for
  // approval" itself (column 4, isCardAtSoApprovalColumn — sending the email no longer moves
  // the column, see handleCreateSoApprovalEmail) — isAtSoApprovalDecisionColumn (column 5) is
  // kept only in case a card ever lands there some other way.
  const handleApproveDaClientDecision = async () => {
    // isAtSoApprovalDecisionColumn covers the legacy column-5 spot; the normal case is column 4
    // with api/da/action_state already reporting "awaiting_approval" — authoritative, so no
    // desync guesswork needed here anymore.
    const wasSoApprovalDecision =
      isAtSoApprovalDecisionColumn ||
      isAtAwaitingSoPrColumn ||
      Boolean(openSo) ||
      (isCardAtSoApprovalColumn && soActionState?.button_state === "awaiting_approval");
    const data = await recordDaClientDecision(1);
    if (data && wasSoApprovalDecision) {
      // Optimistic — fetchSoActionState() inside recordDaClientDecision above will confirm/
      // correct this shortly; this just avoids a flash back to Approve/Reject while that
      // refetch is still in flight and the column hasn't moved on yet.
      // One SO approved does not make the whole card approved; the refetch reports the card's state.
      if (!openSo) setSoActionState((prev) => ({ ...prev, button_state: "approved" }));
      setDidApproveSoInSession(true);
      useAlertReducer.getState().success("Approved successfully.");
      // Per request 2026-09-11: move exactly ONE column forward (whatever immediately follows
      // the card's current column), not straight to a hardcoded "AR invoice issued" match —
      // that used to skip over "SO/PO Approval Received" entirely, jumping the card 2 steps
      // ahead in one Approve click.
      // Operator Subsea 7: the card stays open so the SRT can be uploaded, unless the backend moved it.
      if (isOperatorSrtApprovalFlow) {
        // A split returns several cards and the first can be the one that did not move.
        const hasMoved = (data.card_positions ?? []).some(
          (position) => position.column_name && !isApprovalRequestedColumnTitle(position.column_name)
        );
        if (hasMoved) onCloseCard?.();
        return;
      }
      // Other operator swimlanes: the backend moves the card itself; closing refetches the board to show it.
      if (isOperatorSoApprovalFlow) {
        onCloseCard?.();
        return;
      }
      const nextColumnLabel =
        Array.isArray(stepLabels) && currentStep != null ? stepLabels[currentStep] : null;
      if (nextColumnLabel) {
        // skipStatusUpdate: recordDaClientDecision above (api/da/da_record_client_decision)
        // already advanced the granular DA status server-side — re-sending that same status_id
        // through api/da/update_status here was a no-op the backend rejected, which used to
        // stop onAdvanceDaStage before it ever reached the actual column move.
        onAdvanceDaStage?.({ statusId: data.status_id, label: nextColumnLabel, skipStatusUpdate: true });
      }
    }
  };

  // Rejecting from "Invoice dispatched" reverts the real stage back to "Invoice Issuance" (one
  // step back in the backend's sequence) so a corrected invoice can be re-sent — reopen the
  // upload modal immediately instead of making staff click the header button again themselves.
  // Scoped to isAtArInvoiceColumn (column 6) on purpose — effectiveNextDaStatusLabel alone
  // isn't safe here, since it can still read a leftover "Invoice dispatched" from a desynced
  // sticker while actually rejecting the SO-approval decision on column 4, which used to
  // wrongly reopen the invoice upload modal instead of going back to "Send For SO approval".
  // Rejecting the SO-approval decision only needs a column move when it was shown on the legacy
  // column-5 spot — from column 4 the card never left that column, so there's nothing to
  // revert; the granular status alone reverting (to "To be sent for SO approval") is what
  // switches the UI back to the plain "Send For SO approval" button.
  const handleRejectDaClientDecision = async () => {
    const wasInvoiceDispatchedStage = isAtArInvoiceColumn && /invoice dispatched/i.test(effectiveNextDaStatusLabel || "");
    const wasSoApprovalDecisionColumn = isAtSoApprovalDecisionColumn;
    // Column 4 only ever represents the SO-approval sub-flow by design (see
    // isCardAtSoApprovalColumn's own comment) — api/da/action_state's button_state is
    // authoritative here, no more guessing from the granular status-timeline (see
    // open_issue_da_record_client_decision_noop_for_desynced_call for why that used to be
    // unreliable).
    const wasSoApprovalPendingAtColumn4 =
      isCardAtSoApprovalColumn && soActionState?.button_state === "awaiting_approval";
    const wasAwaitingSoPrColumn = isAtAwaitingSoPrColumn;
    const data = await recordDaClientDecision(0);
    // Operator Subsea 7: the backend moves the rejected card back to "Sailed"; closing reloads the board.
    if (data && isOperatorSrtApprovalFlow) {
      onCloseCard?.();
      return;
    }
    if (data && wasSoApprovalPendingAtColumn4) {
      // Optimistic — fetchSoActionState() inside recordDaClientDecision above will confirm/
      // correct this shortly.
      setSoActionState((prev) => ({ ...prev, button_state: "send" }));
      setDidApproveSoInSession(false);
    }
    if (data && wasInvoiceDispatchedStage) setShowInvoiceIssuanceModal(true);
    if (data && wasAwaitingSoPrColumn) {
      // Rejected: back to the column the SO approval email is sent from.
      const sendForSoApprovalLabel = findBoardColumnLabel(SEND_FOR_SO_APPROVAL_COLUMN_PATTERN);
      if (sendForSoApprovalLabel) {
        onAdvanceDaStage?.({ statusId: data.status_id, label: sendForSoApprovalLabel, skipStatusUpdate: true });
      }
    }
    if (data && wasSoApprovalDecisionColumn) {
      const soSentForApprovalLabel = findBoardColumnLabel(SO_SENT_FOR_APPROVAL_COLUMN_PATTERN);
      if (soSentForApprovalLabel) {
        // See the matching comment in handleApproveDaClientDecision above — decision is already
        // recorded server-side by recordDaClientDecision, so skip the redundant update_status call.
        onAdvanceDaStage?.({ statusId: data.status_id, label: soSentForApprovalLabel, skipStatusUpdate: true });
      }
    }
  };

  const handleCloseInvoiceIssuanceModal = () => {
    setShowInvoiceIssuanceModal(false);
  };

  const handleCloseApprovedSoUploadModal = () => {
    setShowApprovedSoUploadModal(false);
    setApprovedSoUploadError("");
  };

  // Persists via da/da_upload_invoice (call_id + invoice file(s), multipart/form-data) →
  // { status: "success", stage_document_id } — unlike da_send_action_email /
  // da_record_client_decision, this response carries no status_id/sticker_id, so the upload
  // itself does NOT advance the DA's real stage (confirmed against the endpoint's own
  // contract). api/da/status_timeline (previously used to look up the next real step's
  // statusId/label so this could advance it locally) is no longer fetched (removed per
  // request 2026-09-11) — the real stage now only advances however the card's own sticker
  // gets updated server-side; this no longer nudges it locally.
  const handleUploadInvoiceIssuance = async (files) => {
    if (!callId) {
      useAlertReducer.getState().error("No call identifier available for this card.");
      return;
    }
    const formData = new FormData();
    formData.append("call_id", callId);
    (files || []).forEach((file) => formData.append("invoice", file));

    const { data } = await daService.uploadInvoice(formData);
    if (data?.status !== "success") {
      throw new Error(data?.message || "Failed to upload the invoice.");
    }
    if (refreshSalesOrder) refreshSalesOrder();
    onDaStatusRefresh?.();
  };

  // Persists via da/da_upload_so_approval_proof (call_id, proof, approval_email; multipart/form-data).
  // The backend moves the card to the DA board and lists it in moved_to_da. The card is closed after a
  // successful upload, and the board refetch that follows shows it gone from this board.
  const handleUploadApprovedSo = async (filesByField) => {
    if (!callId) {
      setApprovedSoUploadError("No call identifier available for this card.");
      return;
    }
    const formData = new FormData();
    formData.append("call_id", callId);
    if (boardCardId) formData.append("card_id", boardCardId);
    setIsUploadingApprovedSo(true);
    setApprovedSoUploadError("");
    try {
      for (const { name } of isSrtFlow ? srtActiveUploadFields : approvedSoUploadFields) {
        const [file] = await compressPdfFiles(filesByField?.[name] ?? []);
        if (file) formData.append(name, file);
      }
      const { data } = await daService.uploadSoApprovalProof(formData);
      if (data?.status !== "success") {
        throw new Error(data?.message || (isSrtFlow ? "Failed to upload the SRT." : "Failed to upload the approved SO."));
      }
      handleCloseApprovedSoUploadModal();
      // card_positions names the column the card sits in after the upload: a different one means it moved on.
      const currentColumnLabel = Array.isArray(stepLabels) && currentStep != null ? stepLabels[currentStep - 1] : null;
      const positionColumnName = data?.card_positions?.[0]?.column_name;
      const wasMovedToDa =
        (Array.isArray(data?.moved_to_da) && data.moved_to_da.length > 0) ||
        Boolean(data?.moved_to_column) ||
        Boolean(positionColumnName && positionColumnName !== currentColumnLabel);
      if (isSrtFlow && !wasMovedToDa) {
        useAlertReducer.getState().error(SRT_SIGNATURE_MISSING_MESSAGE);
      } else {
        useAlertReducer.getState().success(isSrtFlow ? "SRT uploaded." : "Approved SO uploaded.");
      }
      if (refreshSalesOrder) refreshSalesOrder();
      onDaStatusRefresh?.();
      // Subsea 7: the upload itself checks the SRT for a signature. A signed SRT moves the card to DA; an
      // unsigned one is rejected (handled in the catch below). The card closes either way so the board reloads.
      if (isSrtFlow) {
        // The backend moves a signed SRT on; a card left in "SRT Recieved" is shown red as missing its signature.
        const signatureStore = useSignatureCheckStore.getState();
        if (wasMovedToDa) signatureStore.clearSrtSignatureMissing(callId);
        else signatureStore.markSrtSignatureMissing(callId);
      }
      if (isSrtFlow || wasMovedToDa) {
        onCloseCard?.();
      }
    } catch (err) {
      const errorMessage = err?.response?.data?.message || err?.message || "Upload failed. Please try again.";
      if (isSrtFlow) {
        /* An SRT without the signature is rejected and the card stays in its column; closing the card reloads
           the board so it turns red (signature_status "missing") and the SRT can be uploaded again. */
        handleCloseApprovedSoUploadModal();
        if (SIGNATURE_ERROR_PATTERN.test(errorMessage)) useSignatureCheckStore.getState().markSrtSignatureMissing(callId);
        useAlertReducer.getState().error(errorMessage);
        onCloseCard?.();
      } else {
        setApprovedSoUploadError(errorMessage);
      }
    } finally {
      setIsUploadingApprovedSo(false);
    }
  };

  const displayOrderList = Array.isArray(salesOrderList) ? salesOrderList : [];

  const totalOrderCount = displayOrderList.length;
  const totalOrderPages = Math.max(1, Math.ceil(totalOrderCount / SALES_ORDER_PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalOrderPages) setCurrentPage(totalOrderPages);
  }, [currentPage, totalOrderPages]);

  const paginationStart = (currentPage - 1) * SALES_ORDER_PAGE_SIZE;
  const paginatedOrderList = displayOrderList.slice(paginationStart, paginationStart + SALES_ORDER_PAGE_SIZE);

  // Group items by callFile
  const groupByCallFile = (orders) => {
    const grouped = {};
    const ungrouped = [];

    orders.forEach((order) => {
      const callFile = order.callFile;
      if (callFile) {
        if (!grouped[callFile]) {
          grouped[callFile] = [];
        }
        grouped[callFile].push(order);
      } else {
        ungrouped.push(order);
      }
    });

    return { grouped, ungrouped };
  };

  const { grouped, ungrouped } = groupByCallFile(paginatedOrderList);

  // Fetches sales_order/get_item_codes/{portId} — shared by the auto-load effect below and by
  // a post-generate_po refresh (a generated PO can change which items are still available for
  // the port).
  const fetchItemCodes = useCallback((cancelledRef) => {
    if (!portId) {
      setItemCodeOptions([]);
      return Promise.resolve();
    }
    setIsLoadingItemCodes(true);
    return salesOrderService
      .getItemCodes(portId)
      .then((response) => {
        if (cancelledRef?.current) return;
        const body = response?.data;
        setItemCodeOptions(body?.status === "success" && Array.isArray(body?.data) ? body.data : []);
      })
      .catch(() => {
        if (cancelledRef?.current) return;
        setItemCodeOptions([]);
        useAlertReducer.getState().error("Failed to load item codes for the selected port.");
      })
      .finally(() => {
        if (!cancelledRef?.current) setIsLoadingItemCodes(false);
      });
  }, [portId]);

  // Item codes only feed the Add Item form, so load them the first time it's opened for this port
  // (fetchItemCodes changes identity with portId, so a port change reloads on next open).
  const loadedItemCodesForRef = useRef(null);
  useEffect(() => {
    if (!isAccordionOpen || loadedItemCodesForRef.current === fetchItemCodes) return undefined;
    loadedItemCodesForRef.current = fetchItemCodes;
    const cancelledRef = { current: false };
    let settled = false;
    fetchItemCodes(cancelledRef).finally(() => {
      settled = true;
    });
    return () => {
      cancelledRef.current = true;
      // Closed (or port changed) mid-request: forget it so the next open fetches again.
      if (!settled) {
        loadedItemCodesForRef.current = null;
        setIsLoadingItemCodes(false);
      }
    };
  }, [isAccordionOpen, fetchItemCodes]);

  // Toggle accordion for callFile
  const toggleCallFileAccordion = (callFile) => {
    setExpandedCallFiles((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(callFile)) {
        newSet.delete(callFile);
      } else {
        newSet.add(callFile);
      }
      return newSet;
    });
  };

  const calcRowTotal = (order, overrides = {}) => {
    const qty = parseFloat(overrides.qty ?? order.qty) || 0;
    const unitPrice = parseFloat(overrides.unitPrice ?? order.unitPrice) || 0;
    const discount = parseFloat(overrides.discount ?? order.discount) || 0;
    const taxCode = overrides.taxCode ?? order.taxCode ?? "15%";
    const taxRate = (parseFloat(String(taxCode).replace(/%/g, "")) || 0) / 100;
    const discountedPrice = unitPrice * (1 - discount / 100);
    const totalBeforeTax = qty * discountedPrice;
    return Math.round((totalBeforeTax + totalBeforeTax * taxRate) * 100) / 100;
  };

  const formatCurrencySAR = (amount) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: toApiCurrency(soBpCurrency) || "SAR",
      minimumFractionDigits: 2,
    }).format(amount);
  };

  const handleFieldChange = (orderId, field, value) => {
    const updatedList = salesOrderList.map((order) => {
      if (order.id !== orderId) return order;
      // priceEditable keeps the price input open once typing makes a 0 price non-zero.
      const overrides = { [field]: value, ...(field === "unitPrice" ? { priceEditable: true } : {}) };
      return { ...order, ...overrides, totalAmount: calcRowTotal(order, overrides) };
    });
    handleChange("salesOrderList")({ target: { value: updatedList } });
  };

  // Persists Quantity / Discount % / Tax Code / Remarks edits to sales_order/update_sales_order_item_amount.
  // Fired on blur (qty/discount/remarks inputs) or immediately after a select change (tax code) —
  // not on every keystroke, to avoid spamming the API while the user is still typing.
  const handleUpdateItemAmount = async (order) => {
    if (!order?.id) return;
    const payload = {
      so_item_id: order.id,
      quantity: parseFloat(order.qty) || 0,
      discount_percentage: parseFloat(order.discount) || 0,
      tax_percentage: parseFloat(String(order.taxCode ?? "0").replace(/%/g, "")) || 0,
      vendor_id: order.supplierCode || "",
      remarks: (order.remarks || "").trim(),
      ...(order.priceEditable ? { unit_price: Math.max(0, parseFloat(order.unitPrice) || 0) } : {}),
    };
    try {
      await updateSalesOrderItemAmount(payload);
      if (refreshSalesOrder) await refreshSalesOrder({ silent: true });
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Failed to update the item.";
      useAlertReducer.getState().error(msg);
    }
  };

  // SAR has no separate rate field (implicitly 1); USD is fixed; EURO is user-entered.
  const getConversionRate = (currency) => {
    if (currency === "USD") return USD_TO_SAR_RATE;
    if (currency === "EURO") return parseFloat(soEuroRate) || 0;
    return 1;
  };

  // UI/internal value is "EURO"; the API expects the ISO code "EUR".
  const toApiCurrency = (currency) => (currency === "EURO" ? "EUR" : currency);

  // Keeps the discount % input within 0–100 while typing.
  const clampDiscountPercentage = (value) => {
    if (value === "" || value == null) return "";
    const num = parseFloat(value);
    if (!Number.isFinite(num)) return "";
    return String(Math.min(100, Math.max(0, num)));
  };

  // Persists SO header field edits to sales_order/update_sales_order. Fired on blur or Enter
  // (no submit button) — sends only the sales_order_id plus the single field that changed.
  // Known columns (delivery_date, document_date, discount_percentage, total_discount) go
  // top-level; everything else goes under `fields`.
  const handleUpdateSalesOrder = async (payloadFields) => {
    if (!formValues.salesOrderId) return;
    try {
      await updateSalesOrderReducer({ sales_order_id: formValues.salesOrderId, ...payloadFields });
      if (refreshSalesOrder) await refreshSalesOrder({ silent: true });
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Failed to update the sales order.";
      useAlertReducer.getState().error(msg);
    }
  };

  // "Assign DA team" (DA board only; operations cards get their lane's team from the backend): one button for the
  // whole card opens a popup. Save sends one da/assign_da_team call, which replaces the whole team.
  const daCardId = formValues.soDaCardId || card?.card_id || card?.cardId || "";
  // Not isDaCardContext (it also covers Port Operator/Manager on operations cards) nor the card's da_board flag.
  const isDaBoardCard = String(boardId ?? "") === DA_BOARD_ID;
  const daUserNames = (members, options) =>
    (Array.isArray(members) ? members : [])
      .map((m) => m.name || options.find((o) => o.value === m.id)?.label)
      .filter(Boolean)
      .join(", ");
  const laneTeamNames = daUserNames(formValues.soDaLaneTeam?.members, [...daSupervisorOptions, ...daCoordinatorOptions]);
  const toApiUserId = (id) => (/^\d+$/.test(String(id)) ? Number(id) : id);
  const [showDaTeamModal, setShowDaTeamModal] = useState(false);
  const [selectedDaSupervisorIds, setSelectedDaSupervisorIds] = useState([]);
  const [selectedDaCoordinatorIds, setSelectedDaCoordinatorIds] = useState([]);
  const [isSavingDaTeam, setIsSavingDaTeam] = useState(false);
  const openDaTeamModal = () => {
    setSelectedDaSupervisorIds(soDaSupervisorIds);
    setSelectedDaCoordinatorIds(soDaCoordinatorIds);
    setShowDaTeamModal(true);
  };
  const closeDaTeamModal = () => {
    if (!isSavingDaTeam) setShowDaTeamModal(false);
  };
  const canSaveDaTeam = selectedDaSupervisorIds.length > 0 && selectedDaCoordinatorIds.length > 0;
  const handleSaveDaTeam = async () => {
    if (!canSaveDaTeam || isSavingDaTeam) return;
    if (!daCardId) {
      useAlertReducer.getState().error("Unable to save the DA team: card id is missing.");
      return;
    }
    setIsSavingDaTeam(true);
    try {
      const { data } = await daService.assignDaTeam({
        card_id: toApiUserId(daCardId),
        supervisor_ids: selectedDaSupervisorIds.map(toApiUserId),
        coordinator_ids: selectedDaCoordinatorIds.map(toApiUserId),
      });
      if (data?.status && data.status !== "success") {
        useAlertReducer.getState().error(data?.message || "Failed to assign the DA team.");
        return;
      }
      useAlertReducer.getState().success(data?.message || "DA team assigned.");
      setShowDaTeamModal(false);
      if (refreshSalesOrder) {
        await refreshSalesOrder({ silent: true });
      }
    } catch (err) {
      useAlertReducer
        .getState()
        .error(err?.response?.data?.message || err?.response?.data?.error || err?.message || "Failed to assign the DA team.");
    } finally {
      setIsSavingDaTeam(false);
    }
  };

  // "Move Back to Operations": da/return_to_operations needs a reason and puts the card on "Rejected by DA"
  // in its operations lane, so the card closes on success.
  const [showMoveBackModal, setShowMoveBackModal] = useState(false);
  const [moveBackReason, setMoveBackReason] = useState("");
  const [isMovingBack, setIsMovingBack] = useState(false);
  const closeMoveBackModal = () => {
    if (isMovingBack) return;
    setShowMoveBackModal(false);
    setMoveBackReason("");
  };
  const handleMoveBackToOperations = async () => {
    const reason = moveBackReason.trim();
    if (!reason || isMovingBack) return;
    const moveCardId = card?.id ?? card?.card_id ?? card?.cardId ?? daCardId;
    if (!callId || !moveCardId) {
      useAlertReducer.getState().error("Unable to move back to operations: call or card id is missing.");
      return;
    }
    setIsMovingBack(true);
    try {
      const { data } = await daService.returnToOperations({
        call_id: Number(callId),
        card_id: Number(moveCardId),
        reason,
        // Only this panel's SO goes back; the back end splits the card when other SOs stay.
        ...(formValues.salesOrderId ? { sales_order_ids: [Number(formValues.salesOrderId)] } : {}),
      });
      if (data?.status !== "success") {
        useAlertReducer.getState().error(data?.message || "Failed to move the card back to operations.");
        return;
      }
      useAlertReducer.getState().success(data.data?.message || "Card moved back to operations.");
      setShowMoveBackModal(false);
      setMoveBackReason("");
      onCloseCard?.();
    } catch (err) {
      useAlertReducer
        .getState()
        .error(err?.response?.data?.message || err?.message || "Failed to move the card back to operations.");
    } finally {
      setIsMovingBack(false);
    }
  };

  // "Send to DA" on "Rejected by DA": da/send_back_to_da moves a ready card to the DA board (moved true); a card
  // still missing something stays (moved false) and the response's reasons are listed in the banner.
  const [isSendingToDa, setIsSendingToDa] = useState(false);
  const handleSendToDa = async () => {
    if (isSendingToDa) return;
    // The board card's own id, as the other board actions send it as card_id.
    const sendCardId = card?.id ?? card?.card_id ?? card?.cardId ?? daCardId;
    if (!callId || !sendCardId) {
      useAlertReducer.getState().error("Unable to send to DA: call or card id is missing.");
      return;
    }
    setIsSendingToDa(true);
    try {
      const { data } = await daService.sendBackToDa({
        call_id: Number(callId),
        card_id: Number(sendCardId),
      });
      if (data?.status !== "success") {
        useAlertReducer.getState().error(data?.message || "Failed to send the card to DA.");
        return;
      }
      if (data.data?.moved) {
        setSendToDaReasons([]);
        useAlertReducer.getState().success(data.data.message || "Card sent to DA.");
        onCloseCard?.();
        return;
      }
      setSendToDaReasons(Array.isArray(data.data?.reasons) ? data.data.reasons : []);
      useAlertReducer.getState().error(data.data?.message || "The card stays in Rejected by DA.");
      if (refreshSalesOrder) await refreshSalesOrder({ silent: true });
      onDaStatusRefresh?.();
    } catch (err) {
      useAlertReducer
        .getState()
        .error(err?.response?.data?.message || err?.message || "Failed to send the card to DA.");
    } finally {
      setIsSendingToDa(false);
    }
  };

  // Attach to onKeyDown alongside an onBlur handler so Enter commits immediately (blurring
  // triggers the actual save, avoiding a duplicate call for the same value).
  const handleEnterBlur = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.target.blur();
    }
  };

  // Billing-entity fields (billing_entity_fields in the SO response): edit locally, save on blur
  // (or on pick, for dates) under `fields` keyed by the field's field_key.
  const setBillingEntityFieldValue = (key, value) => {
    const next = soBillingEntityFields.map((f) => (f.key === key ? { ...f, value } : f));
    handleChange("soBillingEntityFields")({ target: { value: next } });
  };

  const saveBillingEntityField = (key, value) =>
    handleUpdateSalesOrder({ fields: { [key]: value } });

  const handleSoDeliveryDateChange = (e) => {
    handleChange("soDeliveryDate")(e);
    handleUpdateSalesOrder({ delivery_date: e.target.value });
  };

  const handleSoDocumentDateChange = (e) => {
    handleChange("soDocumentDate")(e);
    handleUpdateSalesOrder({ document_date: e.target.value });
  };

  // Verifying a line item is the trigger that moves the whole DA/SO record into the
  // approval flow — ticking the checkbox calls da/da_verify_sales_line_item, which FLIPS the
  // item's status server-side (Completed <-> Verified) and returns the resulting item_status.
  // One click therefore sends exactly ONE request and nothing else: tick →
  // { status: "success", so_item_id, item_status: "Verified" }, untick → the same with
  // "Completed". No retry and no corrective second call — the checkbox is kept in step with
  // the backend by apiItemStatusFlags (each item's own item_status, synced both ways), so the
  // flip this one call performs is already the intended one. If a row is somehow still out of
  // step, the checkbox follows the returned item_status and a message asks for another click
  // rather than firing that second call silently.
  // On success this also advances the real DA status to its next stage (e.g. Ops completed →
  // Sent for SO Approval), same api/da/update_status call the header action button makes, so
  // the header button's label updates to reflect it. Un-ticking it again reverts one stage
  // back the same way (sends the last-done step's own label — same mechanism DA.jsx's own
  // Status Timeline uses for its "done" step revert). No modal/email popup here either way —
  // that's still only triggered by the header button's own click (see isSoApprovalDaStatus).
  //
  // order.status is written straight from the call's item_status here but is NOT what the
  // checkbox reads (see isItemVerified). Never fall back to the row's previous `status` when
  // item_status comes back blank — an earlier version did, which fed a locally-written
  // "Verified" back in as if it were the item's real underlying status.
  const handleToggleVerified = async (order) => {
    const orderId = order.id;
    // Synchronous guard (see verifyingItemIdsRef's declaration) — must be the very first thing
    // checked/set, before any await, so a second call landing in the same tick as the first is
    // rejected immediately rather than racing past a not-yet-rendered `disabled` checkbox.
    if (verifyingItemIdsRef.current.has(orderId)) return;
    verifyingItemIdsRef.current.add(orderId);

    // Per request 2026-09-10: each line item's tick is its own explicit client action, not a
    // reflection of the DA record's overall advancement — localVerifiedItemIds (session-only,
    // per order id) backs the checkbox's own `checked` prop below and is written from the
    // call's response.
    // Read the current tick straight from the store rather than the value this render closed
    // over: clicking again before React has re-rendered with the previous click's result would
    // otherwise compute the intent from a stale tick, aim at the status the item is already on,
    // and flip it the wrong way (which is what surfaced the "click again" message when ticking
    // and un-ticking quickly).
    const isNowVerified = !useDaLocalVerifiedItems.getState().isItemVerified(callId, orderId);
    // A tick must end on "Verified", an untick on "Completed" — the flip is symmetric.
    const targetStatus = isNowVerified ? VERIFIED_ITEM_STATUS : COMPLETED_ITEM_STATUS;
    setVerifyingItemIds((prev) => new Set(prev).add(orderId));
    try {
      // Exactly ONE request per click — no retry, no corrective second call. The checkbox and
      // the backend are kept in step by the apiVerifiedItemIds seeding above, so the flip this
      // call performs is already the one the click intends.
      const response = await salesLineItemService.verifySalesLineItem({ so_item_id: orderId });
      const body = response?.data;
      if (body?.status !== "success") {
        throw new Error(body?.message || "Failed to update the item's verification status.");
      }
      // Written unconditionally (never falling back to the row's previous `status`) so a blank
      // item_status can't leave a stale "Verified" behind on an untick.
      const nextStatus = normalizeItemStatus(body?.item_status);
      const updatedList = salesOrderListRef.current.map((item) =>
        item.id === orderId ? { ...item, status: body?.item_status || "" } : item
      );
      // Recorded before the parent re-renders so a toggle on another row that lands in the
      // meantime merges into this result instead of overwriting it.
      salesOrderListRef.current = updatedList;
      handleChange("salesOrderList")({ target: { value: updatedList } });
      // A blank item_status says nothing about where the item landed — fall back to what the
      // click intended rather than silently dropping the tick.
      setLocalItemVerified(
        callId,
        orderId,
        nextStatus ? nextStatus === VERIFIED_ITEM_STATUS : isNowVerified
      );
      // The per-SO send button reads lines_verified from action_state.
      if (isOperatorSrtApprovalFlow) fetchSoActionState();
      if (nextStatus && nextStatus !== targetStatus) {
        // The row and the backend were out of step, so this single flip landed on the opposite
        // status. The checkbox follows the backend rather than the click; say why instead of
        // leaving it looking like the click did nothing, and let the next click do the flip.
        useAlertReducer
          .getState()
          .error(
            `Item No. ${order.itemNo || orderId} was "${body?.item_status}" on the server — click again to set it to "${targetStatus}".`
          );
        return;
      }
      const allVerified =
        isNowVerified &&
        updatedList.every((item) => (item.id === orderId ? true : isItemVerified(item)));
      // The card is closed only when the backend reports it moved to DA (moved_to_da non-empty) —
      // a successful verify alone never closes it.
      const wasMovedToDa = Array.isArray(body?.moved_to_da) && body.moved_to_da.length > 0;
      // Subsea 7 (srt_flow) cards stay put after the last tick: "Send SRT request" takes over there.
      if (isLamprellUaeWorkflowCard) {
        if (allVerified && isAtSendForPoApprovalColumn) onCloseCard?.();
      } else if (allVerified && isAtLntSailedColumn) {
        // The list shows one SO type at a time; the card closes only once Marine and Husbandry are both fully verified.
        if (await areAllSosVerified(callId, boardCardId)) onCloseCard?.();
      } else if (allVerified && isBeforeSubmittedToDa && !isPoshWorkflowCard && !hasSendForSoApprovalColumn && !isSrtFlow) {
        onAdvanceDaStage?.({ label: stepLabels[submittedToDaStepIndex], skipStatusUpdate: true });
        if (wasMovedToDa) onCloseCard?.();
      } else if (
        allVerified &&
        (isAtSubmittedToDaColumn || isAtSoSentForSccColumn) &&
        (wasMovedToDa || isZakherWorkflowCard)
      ) {
        onCloseCard?.();
      }
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Failed to update the item's verification status.";
      useAlertReducer.getState().error(msg);
    } finally {
      verifyingItemIdsRef.current.delete(orderId);
      setVerifyingItemIds((prev) => {
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
    }
  };

  // Delete a line item — persisted via da/da_delete_sales_line_item (so_item_id), which
  // soft-deletes the item on the backend (item_status: "Cancelled"). Removed from the local
  // list on success the same way other row edits in this file update salesOrderList.
  const handleDeleteItem = (order) => {
    setDeletingItem(order);
    setShowDeleteItemModal(true);
  };

  const handleConfirmDeleteItem = async () => {
    if (!deletingItem || isDeletingItem) return;
    setIsDeletingItem(true);
    try {
      const response = await salesLineItemService.deleteSalesLineItem({ so_item_id: deletingItem.id });
      const body = response?.data;
      if (body?.status !== "success") {
        throw new Error(body?.message || "Failed to delete the item.");
      }

      const updatedList = salesOrderList.filter((order) => order.id !== deletingItem.id);
      handleChange("salesOrderList")({ target: { value: updatedList } });
      setSelectedPoItems((prev) => {
        const next = new Set(prev);
        next.delete(deletingItem.id);
        return next;
      });
      setSelectedWoItems((prev) => {
        const next = new Set(prev);
        next.delete(deletingItem.id);
        return next;
      });
      setSelectedGrnItems((prev) => {
        const next = new Set(prev);
        next.delete(deletingItem.id);
        return next;
      });
      setVerifyingItemIds((prev) => {
        const next = new Set(prev);
        next.delete(deletingItem.id);
        return next;
      });
      setLocalItemVerified(callId, deletingItem.id, false);
      setShowDeleteItemModal(false);
      setDeletingItem(null);
      useAlertReducer.getState().success("Line item deleted successfully.");
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Failed to delete the item.";
      useAlertReducer.getState().error(msg);
    } finally {
      setIsDeletingItem(false);
    }
  };

  const handleCancelDeleteItem = () => {
    if (isDeletingItem) return;
    setShowDeleteItemModal(false);
    setDeletingItem(null);
  };

  const handleVendorSelect = (vendor) => {
    if (vendorModalTarget === "new") {
      setNewItemForm((prev) => ({ ...prev, supplierCode: vendor.code, supplierName: vendor.name }));
    } else if (vendorModalTarget !== null) {
      const updatedList = salesOrderList.map((order) =>
        order.id === vendorModalTarget ? { ...order, supplierCode: vendor.code, supplierName: vendor.name } : order
      );
      handleChange("salesOrderList")({ target: { value: updatedList } });
    }
    setVendorModalTarget(null);
  };

  // Uploads file(s) to sales_order/add_so_item_document for an existing line item, then
  // refreshes so the item's server-side `documents` list stays in sync. Returns the newly
  // uploaded docs so the modal can reflect them immediately without waiting on the refresh.
  const handleUploadItemDocuments = async (soItemId, files) => {
    const formData = new FormData();
    formData.append("so_item_id", soItemId);
    files.forEach((file) => formData.append("documents[]", file));

    const response = await salesOrderService.addSoItemDocument(formData);
    const body = response?.data;
    if (body?.status !== "success") {
      throw new Error(body?.message || "Failed to upload document(s).");
    }
    if (refreshSalesOrder) await refreshSalesOrder();

    const returnedDocs = Array.isArray(body?.data) ? body.data : [];
    return files.map((file, idx) => {
      const ext = (file.name.split(".").pop() || "").toUpperCase();
      const returned = returnedDocs[idx];
      return {
        id: returned?.id ?? returned?.document_id ?? `uploaded-${Date.now()}-${idx}`,
        name: returned?.name ?? returned?.file_name ?? file.name,
        type: ext || "FILE",
      };
    });
  };

  const handleDocumentSave = (documents) => {
    if (documentModalTarget === "new") {
      setNewItemForm((prev) => ({ ...prev, documents }));
    } else if (documentModalTarget !== null) {
      const updatedList = salesOrderList.map((order) =>
        order.id === documentModalTarget ? { ...order, documents } : order
      );
      handleChange("salesOrderList")({ target: { value: updatedList } });
    }
    setDocumentModalTarget(null);
  };

  const getDocumentModalInitialSelected = () => {
    if (documentModalTarget === "new") return newItemForm.documents || [];
    if (documentModalTarget !== null) {
      const order = salesOrderList.find((o) => o.id === documentModalTarget);
      return order?.documents || [];
    }
    return [];
  };

  // Supporting Documents chip/button control (shared by table rows and add-item form)
  const renderSupportingDocsControl = (documents, onOpen, disabled = false) => {
    const count = documents?.length || 0;

    if (count > 0) {
      const chipContent = (
        <>
          <FiFileText className="so-docs-chip-icon" />
          <span className="so-docs-chip-count">
            {count} file{count > 1 ? "s" : ""}
          </span>
        </>
      );
      return (
        <div className="so-docs-control">
          {readOnly ? (
            <span className="so-docs-chip">{chipContent}</span>
          ) : (
            <button
              type="button"
              className="so-docs-chip so-docs-chip--clickable"
              onClick={onOpen}
              disabled={disabled}
            >
              {chipContent}
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              className="so-docs-action-btn so-docs-action-btn--icon"
              onClick={onOpen}
              disabled={disabled}
              title="Upload documents"
              aria-label="Upload documents"
            >
              <FiUpload />
            </button>
          )}
        </div>
      );
    }

    if (readOnly) {
      return <span className="so-docs-empty">—</span>;
    }

    return (
      <button type="button" className="so-docs-add-btn" onClick={onOpen} disabled={disabled}>
        <FiFilePlus className="so-docs-add-icon" />
        Add Docs
      </button>
    );
  };

  const handleAddNewItem = () => {
    setNewItemForm(EMPTY_NEW_ITEM_FORM);
    setItemNoError("");
    setIsAccordionOpen(true);
  };

  // Add Item popover is portaled out of the panel's scroll containers — into the card overlay
  // (.cardform-overlay, z-index 1200) so it shares the card's stacking context: above the card
  // content, below the document picker / select menus it opens. <body> would put it behind the
  // card. Positioned (fixed) against the "+ Add Item" button, so the panel list / modal body
  // scroll containers and the stepper footer can never clip it.
  // Opens below the button, or above it when there's clearly more room there; its height is capped
  // to the free space (the form body scrolls, header and Save/Cancel stay visible). Follows the
  // button on scroll / resize.
  const addItemButtonRef = useRef(null);
  const [addItemPopoverStyle, setAddItemPopoverStyle] = useState(null);
  const [addItemPopoverHost, setAddItemPopoverHost] = useState(null);
  useLayoutEffect(() => {
    if (!isAccordionOpen) {
      setAddItemPopoverStyle(null);
      return undefined;
    }
    const GAP = 8;
    const EDGE = 16;
    let frame = 0;
    const place = () => {
      frame = 0;
      const button = addItemButtonRef.current;
      if (!button) return;
      const host = button.closest(".cardform-overlay") || document.body;
      setAddItemPopoverHost((prev) => (prev === host ? prev : host));
      const rect = button.getBoundingClientRect();
      const viewportH = window.innerHeight;
      const spaceBelow = viewportH - rect.bottom - GAP - EDGE;
      const spaceAbove = rect.top - GAP - EDGE;
      const openAbove = spaceBelow < 360 && spaceAbove > spaceBelow;
      setAddItemPopoverStyle({
        position: "fixed",
        right: Math.max(EDGE, window.innerWidth - rect.right),
        ...(openAbove ? { bottom: viewportH - rect.top + GAP } : { top: rect.bottom + GAP }),
        maxHeight: Math.max(240, openAbove ? spaceAbove : spaceBelow),
      });
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(place);
    };
    place();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [isAccordionOpen]);

  // No backend endpoint yet — button placeholder, API wiring to follow separately.
  const handleSyncSap = () => {
    useAlertReducer.getState().error("Sync SAP is not available yet.");
  };

  const handleFormChange = (field, value) => {
    setNewItemForm(prev => ({
      ...prev,
      [field]: value,
    }));
  };

  // Item code selected from the port's tariff list — autofill description/price via get_item_details
  const handleItemCodeSelect = async (itemCode) => {
    const option = itemCodeOptions.find((o) => o.item_code === itemCode);
    setNewItemForm((prev) => ({ ...prev, itemNo: itemCode, tariffId: option?.tariff_id ?? "" }));
    setItemNoError("");

    if (!option?.tariff_id) return;

    setIsLoadingItemDetails(true);
    try {
      const response = await salesOrderService.getItemDetails(option.tariff_id, entityId);
      const body = response?.data;
      if (body?.status === "success" && body?.data) {
        const details = body.data;
        setNewItemForm((prev) => ({
          ...prev,
          itemDescription: details.item_name || prev.itemDescription,
          unitPrice: details.price ?? details.default_price ?? prev.unitPrice,
        }));
      }
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Failed to load item details.";
      useAlertReducer.getState().error(msg);
    } finally {
      setIsLoadingItemDetails(false);
    }
  };

  const handleSaveNewItem = async () => {
    if (!newItemForm.tariffId || !newItemForm.itemDescription) {
      setItemNoError("Please select an Item Code");
      return;
    }
    setItemNoError("");
    if (!callId) {
      useAlertReducer.getState().error("No call identifier available for this card.");
      return;
    }
    if (isSavingItem) return;

    setIsSavingItem(true);
    try {
      // sales_order/save_sales_order_item — multipart/form-data: { call_id, tariff_id, quantity,
      // documents[], vendor_id, discount_percentage, remarks }. Files picked from the device are staged
      // with their File (DocumentListModal); library docs only carry a url, so they're fetched
      // into Files here, same as handleCreateSoApprovalEmail does for its library attachments.
      const documentFiles = [];
      for (const doc of newItemForm.documents || []) {
        if (doc.file instanceof File) {
          documentFiles.push(doc.file);
        } else if (doc.url) {
          try {
            const res = await fetch(doc.url);
            const blob = await res.blob();
            documentFiles.push(new File([blob], doc.name, { type: blob.type }));
          } catch {
            useAlertReducer.getState().error(`Couldn't attach "${doc.name}" — saving without it.`);
          }
        }
      }

      const formData = new FormData();
      formData.append("call_id", callId);
      formData.append("tariff_id", newItemForm.tariffId);
      formData.append("quantity", parseFloat(newItemForm.qty) || 1);
      documentFiles.forEach((file) => formData.append("documents[]", file));
      formData.append("vendor_id", newItemForm.supplierCode || "");
      formData.append("discount_percentage", parseFloat(newItemForm.discount) || 0);
      formData.append("remarks", (newItemForm.remarks || "").trim());

      const response = await salesOrderService.saveSalesOrderItem(formData);
      const body = response?.data;
      if (body?.status !== "success") {
        throw new Error(body?.message || "Failed to save sales order item.");
      }

      useAlertReducer.getState().success("Sales order item saved successfully.");
      setIsAccordionOpen(false);
      setNewItemForm(EMPTY_NEW_ITEM_FORM);

      // Re-fetch sales_order/get_so_items_by_call/{call_id} so the new row (its real so_item_id,
      // uploaded documents, totals and SO header totals) comes from the server rather than a
      // locally-built copy.
      if (refreshSalesOrder) await refreshSalesOrder();
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Failed to save sales order item.";
      useAlertReducer.getState().error(msg);
    } finally {
      setIsSavingItem(false);
    }
  };

  const handleCancel = () => {
    setIsAccordionOpen(false);
    setNewItemForm(EMPTY_NEW_ITEM_FORM);
    setItemNoError("");
  };

  // Checkbox selection handlers (only for non-DA module).
  // PO and Work Order have their own selection column/state — a row already carrying one
  // is not selectable for that action, so eligibility is enforced at the checkbox itself
  // rather than by disabling the whole bulk action after the fact.
  const isEligibleForPo = (order) => !order.poNo;
  const isEligibleForWo = (order) => !order.workOrder && Number(order.woStatus) !== 1;
  // GRN is generated against a submitted PO, so only rows with a PO and no GRN yet are selectable.
  const isEligibleForGrn = (order) => Boolean(order.poId) && !order.grnNo;
  // GRN checkbox is selectable on every row without a GRN; PO presence is validated on Generate GRN.
  const isSelectableForGrn = (order) => !order.grnNo;

  const handleItemCheckboxToggle = (itemId, checked, setSelected) => {
    if (isDAModule) return; // Exclude DA module

    setSelected((prev) => {
      const newSet = new Set(prev);
      if (checked) {
        newSet.add(itemId);
      } else {
        newSet.delete(itemId);
      }
      return newSet;
    });
  };

  const handleGroupSelectAll = (orders, checked, isEligible, setSelected) => {
    if (isDAModule) return; // Exclude DA module

    setSelected((prev) => {
      const newSet = new Set(prev);
      orders.filter(isEligible).forEach((order) => {
        if (checked) {
          newSet.add(order.id);
        } else {
          newSet.delete(order.id);
        }
      });
      return newSet;
    });
  };

  const isGroupAllSelected = (orders, selectedSet, isEligible) => {
    if (isDAModule) return false;
    const eligible = orders.filter(isEligible);
    if (eligible.length === 0) return false;
    return eligible.every((order) => selectedSet.has(order.id));
  };

  const isGroupSomeSelected = (orders, selectedSet, isEligible) => {
    if (isDAModule) return false;
    const eligible = orders.filter(isEligible);
    if (eligible.length === 0) return false;
    return eligible.some((order) => selectedSet.has(order.id)) && !isGroupAllSelected(orders, selectedSet, isEligible);
  };

  const canGeneratePO = selectedPoItems.size > 0;
  const canGenerateWorkOrder = selectedWoItems.size > 0;
  const canGenerateGRN = selectedGrnItems.size > 0;

  const handleGenerateWorkOrder = () => {
    if (!canGenerateWorkOrder) return;
    setShowWorkOrderModal(true);
  };

  const handleCloseWorkOrderModal = () => {
    setShowWorkOrderModal(false);
  };

  // Opens the Work Order Details modal for a table row and fetches sales_order/get_work_order/{wo_id}.
  const handleOpenWorkOrderDetails = (order) => {
    if (!order.woId) {
      useAlertReducer.getState().error("No work order identifier available for this item.");
      return;
    }
    setWorkOrderDetailsTarget(order.id);
    setWorkOrderDetails(null);
    setWorkOrderDetailsError(null);
    setIsLoadingWorkOrderDetails(true);
    salesOrderService
      .getWorkOrder(order.woId)
      .then((response) => {
        const body = response?.data;
        if (body?.status !== "success" || !body?.data) {
          setWorkOrderDetailsError(
            typeof body?.message === "string" && body.message.trim()
              ? body.message
              : "Unable to load work order details."
          );
          return;
        }
        setWorkOrderDetails(body.data);
      })
      .catch((err) => {
        const msg =
          err?.response?.data?.message ||
          err?.response?.data?.error ||
          err?.message ||
          "Failed to load work order details.";
        setWorkOrderDetailsError(typeof msg === "string" ? msg : "Failed to load work order details.");
      })
      .finally(() => setIsLoadingWorkOrderDetails(false));
  };

  const handleCloseWorkOrderDetails = () => {
    setWorkOrderDetailsTarget(null);
    setWorkOrderDetails(null);
    setWorkOrderDetailsError(null);
  };

  const handleCreateWorkOrder = async () => {
    if (isGeneratingWorkOrder) return;

    // Re-validate against the latest item state right before calling the API —
    // an item may have already had a Work Order generated since it was selected.
    const validItemIds = Array.from(selectedWoItems).filter((id) => {
      const order = displayOrderList.find((o) => o.id === id);
      return order ? isEligibleForWo(order) : false;
    });
    if (validItemIds.length === 0) {
      useAlertReducer.getState().error("Selected items already have a Work Order No. Please refresh and try again.");
      setShowWorkOrderModal(false);
      return;
    }

    const payload = { so_item_ids: validItemIds };
    setIsGeneratingWorkOrder(true);
    try {
      await salesOrderService.generateWorkOrder(payload.so_item_ids);
      useAlertReducer.getState().success("Work order generated successfully.");
      setShowWorkOrderModal(false);
      setSelectedWoItems(new Set());
      if (refreshSalesOrder) await refreshSalesOrder();
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Failed to generate work order.";
      useAlertReducer.getState().error(msg);
    } finally {
      setIsGeneratingWorkOrder(false);
    }
  };

  const handleGeneratePO = () => {
    if (!canGeneratePO) return;
    // Re-validate against the latest item state — a selected item may have had a PO
    // generated elsewhere since it was checked.
    const validItemIds = Array.from(selectedPoItems).filter((id) => {
      const order = displayOrderList.find((o) => o.id === id);
      return order ? isEligibleForPo(order) : false;
    });
    if (validItemIds.length === 0) {
      useAlertReducer.getState().error("Selected items already have a PO No. Please refresh and try again.");
      return;
    }
    setGeneratePOItemIds(validItemIds);
    setGeneratePOError(null);
    setLastGeneratedPurchaseOrderId(null);
    setOpenGrnOnPoLoad(false);
    setShowGeneratePOPopup(true);
  };

  const handleCloseGeneratePOPopup = () => {
    if (isGeneratingPO) return;
    setShowGeneratePOPopup(false);
    setOpenGrnOnPoLoad(false);
    setViewGrn(null);
  };

  const handleCopyToGoodsReceipt = (poDetails) => {
    setGrnDetails({ ...poDetails, purchaseOrderId: lastGeneratedPurchaseOrderId });
    setShowGRNModal(true);
    setShowGeneratePOPopup(false);
    setOpenGrnOnPoLoad(false);
  };

  const handleCloseGRNModal = () => {
    setShowGRNModal(false);
    setGrnDetails(null);
    setViewGrn(null);
  };

  // Opens the Generate PO modal for a row that already has a PO No. — GeneratePOModal fetches
  // sales_order/get_po itself from selectedItems, so this just seeds it with the PO's item ids
  // and its known purchaseOrderId (which also disables re-submitting).
  const handleOpenExistingPO = (order) => {
    if (!order.poId) {
      useAlertReducer.getState().error("No purchase order identifier available for this item.");
      return;
    }
    const poItems = salesOrderList.filter((o) => o.poNo === order.poNo);
    const itemIds = poItems.length > 0 ? poItems.map((o) => o.id) : [order.id];
    setGeneratePOItemIds(itemIds);
    setGeneratePOError(null);
    setLastGeneratedPurchaseOrderId(order.poId);
    setOpenGrnOnPoLoad(false);
    setShowGeneratePOPopup(true);
  };

  // A GRN belongs to a PO, so its details open through that PO's load.
  const handleOpenExistingGRN = (order) => {
    handleOpenExistingPO(order);
    if (!order.poId) return;
    setViewGrn(order.grn || { grn_number: order.grnNo });
    setOpenGrnOnPoLoad(true);
  };

  // sales_order/generate_grn takes a single purchase_order_id, so the selected rows must all
  // belong to one PO. The PO modal loads that PO and hands off to the Goods Receipt preview.
  const handleGenerateGRN = () => {
    if (!canGenerateGRN) return;
    const validOrders = Array.from(selectedGrnItems)
      .map((id) => displayOrderList.find((o) => o.id === id))
      .filter((o) => o && isEligibleForGrn(o));
    if (validOrders.length === 0) {
      useAlertReducer.getState().error("Generate a PO for the selected items before generating a GRN.");
      return;
    }
    if (validOrders.length < selectedGrnItems.size) {
      useAlertReducer.getState().error("Some selected items have no PO. Generate a PO for them first.");
      return;
    }
    const poIds = new Set(validOrders.map((o) => o.poId));
    if (poIds.size > 1) {
      useAlertReducer.getState().error("Select items from a single PO to generate a GRN.");
      return;
    }
    handleOpenExistingPO(validOrders[0]);
    setOpenGrnOnPoLoad(true);
  };

  const handleCreateGRN = async (details) => {
    if (isGeneratingGRN) return;

    const purchaseOrderId = details?.purchaseOrderId;
    if (!purchaseOrderId) {
      useAlertReducer.getState().error("Please submit the purchase order before generating a Goods Receipt.");
      return;
    }

    const discountPercentage =
      formValues.soDiscountPercentage != null && String(formValues.soDiscountPercentage).trim() !== ""
        ? Number(formValues.soDiscountPercentage)
        : 0;

    // Total Payment Due is editable in the GRN preview — the amount the user dialed in
    // is sent through as-is (e.g. for a partial delivery).
    const amount = Number.isFinite(details?.amount) ? details.amount : 0;

    const payload = {
      purchase_order_id: purchaseOrderId,
      amount,
      document_date: soDocumentDate,
      due_date: soDeliveryDate,
      discount_percentage: discountPercentage,
      rounding: 0,
      remarks: soRemarks,
    };

    setIsGeneratingGRN(true);
    try {
      const response = await salesOrderService.generateGRN(payload);
      const body = response?.data;
      if (body?.status !== "success") {
        throw new Error(body?.message || "Failed to generate goods receipt.");
      }
      useAlertReducer.getState().success("Goods receipt generated successfully.");
      handleCloseGRNModal();
      setSelectedGrnItems(new Set());
      if (refreshSalesOrder) await refreshSalesOrder();
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Failed to generate goods receipt.";
      useAlertReducer.getState().error(msg);
    } finally {
      setIsGeneratingGRN(false);
    }
  };

  const handleConfirmGeneratePO = async ({
    vendorId,
    vendorRefNo,
    deliveryDate,
    documentDate,
    remarks,
    discountPercentage = 0,
    rounding = 0,
  } = {}) => {
    if (isGeneratingPO) return;

    // Re-validate against the latest known item state right before calling the API —
    // an item may have already had a PO generated since this selection was made.
    const validItemIds = generatePOItemIds.filter((id) => {
      const order = displayOrderList.find((o) => o.id === id);
      return order ? isEligibleForPo(order) : false;
    });
    if (validItemIds.length === 0) {
      useAlertReducer.getState().error("Selected items already have a PO No. Please refresh and try again.");
      setShowGeneratePOPopup(false);
      return;
    }

    const payload = {
      so_item_ids: validItemIds,
      vendor_id: vendorId || "",
      vendor_ref_no: vendorRefNo || "",
      contact_person: soContactPerson,
      branch,
      currency: soBpCurrency,
      delivery_date: deliveryDate || soDeliveryDate,
      document_date: documentDate || soDocumentDate,
      discount_percentage: discountPercentage,
      rounding,
      remarks: remarks || soRemarks,
    };

    setIsGeneratingPO(true);
    setGeneratePOError(null);
    try {
      const response = await salesOrderService.generatePO(payload);
      const body = response?.data;
      if (body?.status !== "success") {
        throw new Error(body?.message || "Failed to generate purchase order.");
      }

      useAlertReducer.getState().success("Purchase order generated successfully.");

      const newPurchaseOrderId = body?.data?.purchase_order_id ?? body?.purchase_order_id ?? null;
      setLastGeneratedPurchaseOrderId(newPurchaseOrderId);

      // Leave the modal open (rather than closing it) so "Copy To > Goods Receipt PO" can use
      // the purchase_order_id just captured above.
      setSelectedPoItems(new Set());
      if (refreshSalesOrder) await refreshSalesOrder();
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Failed to generate purchase order.";
      setGeneratePOError(msg);
      useAlertReducer.getState().error(msg);
    } finally {
      setIsGeneratingPO(false);
    }
  };

  const handleOpenMwpEmail = async () => {
    const { ok, message } = await openMwpEmail(callId);
    if (!ok) useAlertReducer.getState().error(message);
  };

  const handleSendMwpEmail = async (emailData) => {
    const { ok, message } = await sendMwpEmail(emailData);
    if (!ok) {
      useAlertReducer.getState().error(message);
      return;
    }
    useAlertReducer.getState().success(message || "Email sent successfully");
    if (refreshSalesOrder) refreshSalesOrder({ silent: true });
  };

  // Helper function to render table header with tooltip if label > 10 chars (DAModule only)
  const renderTableHeader = (label, className = "") => {
    const thProps = { className: className || undefined };
    if (isDAModule && label.length > 10) {
      const tooltipId = `header-tooltip-${label.replace(/\s+/g, '-').toLowerCase()}`;
      const truncatedLabel = label.substring(0, 10) + "...";
      return <th {...thProps} data-tooltip-id={tooltipId}>{truncatedLabel}</th>;
    }
    return <th {...thProps}>{label}</th>;
  };

  const cellStyle = {
    width: "100%",
    border: "1px solid var(--border-primary)",
    borderRadius: "4px",
    padding: "4px 8px",
    textAlign: "center",
    fontSize: "14px",
    fontFamily: "inherit",
    background: "var(--surface-primary)",
    color: "var(--text-primary)",
  };

  // Render a single order row
  const renderOrderRow = (order) => {
    const hasWorkOrder = Boolean(order.workOrder) || Number(order.woStatus) === 1;
    const defaultTypeOfPo = !isThirdParty(order.is_third_party) ? "Inhouse" : "";

    const eligibleForPo = isEligibleForPo(order);
    const eligibleForWo = isEligibleForWo(order);

    return (
    <tr key={order.id}>
      {/* Item No */}
      <td>
        <div className="sales-order-table-cell">
          <span>{order.itemNo || ""}</span>
        </div>
      </td>

      {/* Item Description */}
      <td>
        <div className="sales-order-table-cell">{order.itemDescription || ""}</div>
      </td>

      {/* Qty */}
      <td>
        <div className="sales-order-table-cell">
          {readOnly ? (order.qty ?? 0) : (
            <input
              type="number"
              min="0"
              step="1"
              value={order.qty ?? 0}
              onChange={(e) => handleFieldChange(order.id, "qty", e.target.value)}
              onBlur={() => handleUpdateItemAmount(order)}
              className="sales-order-qty-input"
              style={cellStyle}
            />
          )}
        </div>
      </td>

      {/* Unit Price */}
      <td>
        <div className="sales-order-table-cell">
          {!readOnly && (order.priceEditable || !Number(order.unitPrice)) ? (
            <input
              type="number"
              min="0"
              step="0.01"
              value={order.unitPrice ?? 0}
              onChange={(e) => handleFieldChange(order.id, "unitPrice", e.target.value)}
              onBlur={() => order.priceEditable && handleUpdateItemAmount(order)}
              className="sales-order-qty-input"
              style={cellStyle}
              aria-label="Unit price"
            />
          ) : (
            formatCurrencySAR(order.unitPrice || 0)
          )}
        </div>
      </td>

      {/* Discount % */}
      <td>
        <div className="sales-order-table-cell">
          {readOnly ? `${order.discount ?? 0}%` : (
            <div className="sales-order-percent-input-wrapper">
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={order.discount ?? 0}
                onChange={(e) => handleFieldChange(order.id, "discount", e.target.value)}
                onBlur={() => handleUpdateItemAmount(order)}
                className="sales-order-qty-input"
                style={{ ...cellStyle, boxSizing: "border-box", paddingRight: "20px" }}
              />
              <span className="sales-order-percent-input-suffix">%</span>
            </div>
          )}
        </div>
      </td>

      {/* Tax Code */}
      <td>
        <div className="sales-order-table-cell">
          {readOnly ? (order.taxCode || "15%") : (
            <select
              value={order.taxCode || "15%"}
              onChange={(e) => {
                const value = e.target.value;
                handleFieldChange(order.id, "taxCode", value);
                handleUpdateItemAmount({ ...order, taxCode: value });
              }}
              className="sales-order-type-po-select"
            >
              {TAX_CODE_OPTIONS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          )}
        </div>
      </td>

      {/* Total Amount */}
      <td>
        <div className="sales-order-table-cell sales-order-table-cell-total">
          {formatCurrencySAR(order.totalAmount || 0)}
        </div>
      </td>

      {/* Work Order No. — checkbox to select for Generate Work Order, or the existing WO number */}
      <td>
        <div className="sales-order-table-cell" style={{ textAlign: "center" }}>
          {isDAModule ? (
            order.workOrder ? (
              <button type="button" className="so-wo-number-link" onClick={() => handleOpenWorkOrderDetails(order)}>
                {order.workOrder}
              </button>
            ) : (
              "—"
            )
          ) : eligibleForWo ? (
            <input
              type="checkbox"
              checked={selectedWoItems.has(order.id)}
              onChange={(e) => handleItemCheckboxToggle(order.id, e.target.checked, setSelectedWoItems)}
              aria-label="Select for Generate Work Order"
              style={{ width: "18px", height: "18px", cursor: "pointer" }}
            />
          ) : order.workOrder ? (
            <button type="button" className="so-wo-number-link" onClick={() => handleOpenWorkOrderDetails(order)}>
              {order.workOrder}
            </button>
          ) : (
            "—"
          )}
        </div>
      </td>

      {/* PO No. — checkbox to select for Generate PO, or the existing PO number */}
      <td>
        <div className="sales-order-table-cell" style={{ textAlign: "center" }}>
          {isDAModule ? (
            order.poNo ? (
              <button type="button" className="so-wo-number-link" onClick={() => handleOpenExistingPO(order)}>
                {order.poNo}
              </button>
            ) : (
              "—"
            )
          ) : eligibleForPo ? (
            <input
              type="checkbox"
              checked={selectedPoItems.has(order.id)}
              onChange={(e) => handleItemCheckboxToggle(order.id, e.target.checked, setSelectedPoItems)}
              aria-label="Select for Generate PO"
              style={{ width: "18px", height: "18px", cursor: "pointer" }}
            />
          ) : order.poNo ? (
            <button type="button" className="so-wo-number-link" onClick={() => handleOpenExistingPO(order)}>
              {order.poNo}
            </button>
          ) : (
            "—"
          )}
          {order.emailSend && order.poNo && (
            <button
              type="button"
              className="btn btn-link p-0 ms-2 align-middle"
              title="MWP payment email"
              aria-label={`MWP payment email for PO ${order.poNo}`}
              onClick={handleOpenMwpEmail}
              disabled={isMwpEmailLoading}
            >
              <FiMail />
            </button>
          )}
        </div>
      </td>

      {/* GRN — existing GRN number, else a checkbox for Generate GRN */}
      <td>
        <div className="sales-order-table-cell" style={{ textAlign: "center" }}>
          {order.grnNo ? (
            <button type="button" className="so-wo-number-link" onClick={() => handleOpenExistingGRN(order)}>
              {order.grnNo}
            </button>
          ) : !isDAModule ? (
            <input
              type="checkbox"
              checked={selectedGrnItems.has(order.id)}
              onChange={(e) => handleItemCheckboxToggle(order.id, e.target.checked, setSelectedGrnItems)}
              aria-label="Select for Generate GRN"
              style={{ width: "18px", height: "18px", cursor: "pointer" }}
            />
          ) : (
            "—"
          )}
        </div>
      </td>

      {/* Type of PO */}
      <td>
        <div className="sales-order-table-cell">
          {readOnly ? (order.typeOfPo || defaultTypeOfPo || "—") : (
            <select
              value={order.typeOfPo || defaultTypeOfPo}
              onChange={(e) => handleFieldChange(order.id, "typeOfPo", e.target.value)}
              className="sales-order-type-po-select"
            >
              <option value="">— Select —</option>
              {TYPE_OF_PO_OPTIONS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          )}
        </div>
      </td>

      {/* Third Party */}
      <td>
        <div className="sales-order-table-cell">
          {isThirdParty(order.is_third_party) ? (
            <FiCheck className="so-third-party-tick" aria-label="Third party" />
          ) : (
            <span className="so-docs-empty">—</span>
          )}
        </div>
      </td>

      {/* Supporting Documents */}
      <td>
        <div className="sales-order-table-cell">
          {renderSupportingDocsControl(order.documents, () => setDocumentModalTarget(order.id))}
        </div>
      </td>

      {/* Supplier Code */}
      <td>
        <div className="sales-order-table-cell sales-order-supplier-cell">
          {readOnly ? (
            <span title={order.supplierName || ""}>{order.supplierCode || "—"}</span>
          ) : (
            <>
              <span
                title={order.supplierName || ""}
                className={`sales-order-supplier-code-text${order.supplierCode ? "" : " is-empty"}`}
              >
                {order.supplierCode ? `${order.supplierCode}` : "—"}
              </span>
              {isThirdParty(order.is_third_party) && (
                <button
                  type="button"
                  onClick={() => setVendorModalTarget(order.id)}
                  title={order.supplierName || "Select Vendor"}
                  className="sales-order-supplier-select-btn"
                  disabled={!hasWorkOrder}
                >
                  {order.supplierCode ? "Change" : "Select"}
                </button>
              )}
            </>
          )}
        </div>
      </td>

      {/* Remarks — per-item remarks, saved on blur via sales_order/update_sales_order_item_amount */}
      <td>
        <div className="sales-order-table-cell">
          {readOnly ? (
            <span title={order.remarks || ""}>{order.remarks || "—"}</span>
          ) : (
            <textarea
              className="sales-order-remarks-textarea"
              rows={1}
              placeholder="Add remarks..."
              title={order.remarks || ""}
              value={order.remarks || ""}
              onChange={(e) => handleFieldChange(order.id, "remarks", e.target.value)}
              onBlur={() => handleUpdateItemAmount(order)}
              aria-label="Item remarks"
            />
          )}
        </div>
      </td>

      {/* Action — DA-only: Verify checkbox (persisted via da/da_verify_sales_line_item) +
          Delete (no backend endpoint yet, removes the item locally). Column itself only
          renders once the card's board column (footer stepper) actually reaches the column
          right after "Ops Completed" in this workflow — position-driven via
          isAtColumnAfterOpsCompleted, NOT isCardAtSoApprovalColumn, since different
          workflows/swimlanes name that column differently (see its declaration above). Not
          shown at all before that (no disabled placeholder cell).
          Per request 2026-09-10: the tick itself must NOT auto-show checked just because the
          column renders (isAtColumnAfterOpsCompleted — always true here, since that's the
          render gate itself, so it used to tick every row unconditionally). Each row's tick
          reflects only whether the client themselves clicked THAT line (localVerifiedItemIds,
          keyed per order id). */}
      {showActionColumn && (
        <td>
          <div className="sales-order-table-cell sales-order-action-cell">
            <input
              type="checkbox"
              className="sales-order-verify-checkbox"
              checked={isItemVerified(order)}
              onChange={() => handleToggleVerified(order)}
              disabled={verifyingItemIds.has(order.id) || !canUseActionColumn}
              aria-label="Verify line item"
            />
            {!readOnly && canUseActionColumn && (
              <button
                type="button"
                className="sales-order-delete-item-btn"
                onClick={() => handleDeleteItem(order)}
                title={`Delete Item No. ${order.itemNo || ""}`}
                aria-label={`Delete Item No. ${order.itemNo || ""}`}
              >
                <FiTrash2 />
              </button>
            )}
          </div>
        </td>
      )}
    </tr>
    );
  };

  return (
    <div
      className={`cardform-left-full sales-order-content-wrapper${embedded ? " is-embedded" : ""}`}
      style={{ "--card-color": cardColor }}
    >
      {isAtRejectedByDa && (soDaReturned || missingReasons.length > 0) && (
        <div className="so-summary-section">
          {soDaReturned && (
            <div className="alert alert-danger py-2 mb-2 small" role="alert">
              <strong>Rejected from DA: {soDaReturned.reason}</strong>
              <div className="small">
                {[soDaReturned.returned_by, soDaReturned.returned_date, soDaReturned.from_column]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
          )}
          {missingReasons.length > 0 && (
            <div className="alert alert-warning py-2 mb-2 small" role="alert">
              <strong>Details missing</strong>
              <ul className="mb-0">
                {missingReasons.map((reason, index) => (
                  <li key={index}>{typeof reason === "string" ? reason : reason?.reason ?? reason?.message}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {!isDaBoardCard && laneTeamNames && (
        <div className="small mb-2">
          DA team from the {formValues.soDaLaneTeam.swimlaneName} lane: {laneTeamNames}
        </div>
      )}

      <div className="sales-order-list-header">
        {!embedded && (
        <div className="sales-order-list-header-left">
          <h3 className="sales-order-list-title" style={{ textTransform: "none", letterSpacing: "0.01em" }}>
            <span className="sales-order-list-title-bar"></span>
            Sales Order List
          </h3>
          {isPortManagerOrOperator && (
            <div className="sales-order-so-type-toggle" role="group" aria-label="Sales order type">
              {SO_TYPE_OPTIONS.map((type) => {
                const isActive = (formValues?.soType || "Marine") === type;
                return (
                  <button
                    key={type}
                    type="button"
                    className={`sales-order-so-type-btn${isActive ? " is-active" : ""}`}
                    aria-pressed={isActive}
                    disabled={isLoadingSalesOrder}
                    onClick={() => {
                      if (isActive) return;
                      setCurrentPage(1);
                      handleChange?.("soType")(type);
                    }}
                  >
                    {type}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        )}
        {embedded && soTypeLabel && (
          <div className="sales-order-list-header-left">
            <h3 className="sales-order-list-title" style={{ textTransform: "none", letterSpacing: "0.01em" }}>
              <span className="sales-order-list-title-bar"></span>
              {soTypeLabel}
            </h3>
          </div>
        )}
        <div className="sales-order-list-header-actions">
          {isSrtApprovalContext &&
            // Hard floor: the DA header action button must never appear before the card has
            // physically reached column 4 ("SO Sent for approval") — steps 1-3 show nothing at
            // all, regardless of what the granular DA status-timeline fetch reports (that data
            // is independent of the board column and can otherwise race ahead). Per request.
            Number(currentStep) >= 4 &&
            !isAtApprovedSoUploadColumn &&
            // isCardAtSoApprovalColumn is footer/column-driven on purpose (see its own
            // declaration above) — column 4 must show its own fixed button state purely from
            // currentStep/stepLabels, never from the sticker-derived effectiveNextDaStatusLabel
            // — that data can race ahead of the real board column (e.g. an earlier
            // da/advance_stage failure), which used to leak a far-future label like "Send for
            // Invoice dispatched" onto column 4. Every other button state still requires that
            // sticker data as before. Column 6's "Invoice Issuance" sub-stage ("Send for Invoice
            // Dispatch" button, opening the upload modal) was removed per request —
            // isAwaitingDecisionStage further below (Invoice dispatched / Awaiting payment)
            // still shows normally once the real stage moves past Invoice Issuance some other
            // way. Column 5 ("SO/PO Approval Received") — per request 2026-09-11 now shows a
            // plain "Approved" label (Approve moves the card here from column 4, see
            // handleApproveDaClientDecision) instead of nothing at all.
            !isAtOpsCompletedColumn &&
            // Subsea 7 operator "Approval Received": the SRT is already in, only the DA team is assigned there.
            !isOperatorSrtReceivedFlow &&
            !isAtSoApprovalDecisionColumn &&
            !isAtSccReceivedColumn &&
            !isAtSoSentForSccColumn &&
            !isAtSubmittedToFdaColumn &&
            !(isAtArInvoiceColumn && isRealInvoiceIssuanceStage) &&
            (isCardAtSoApprovalColumn ||
              (effectiveNextDaStatusLabel && shouldShowDaActionButton)) && (
            // Column 4's button state is driven by api/da/action_state's button_state now, via
            // effectiveSoButtonState (see its declaration above, which is where a stale persisted
            // "approved" is discounted at this column) — replacing the old
            // justApproved/justRejected/isSoApprovalEmailPendingDecision local guesswork. Every
            // other column still uses the granular DA status-timeline (isAwaitingDecisionStage /
            // daActionButtonLabel) as before.
            isCardAtSoApprovalColumn ? (
              isZamilMarineWorkflowCard ? (
                isAtPrReceivedColumn && hasVerifiedAllItems ? (
                  <button
                    type="button"
                    className="sales-order-da-status-button"
                    title="Upload the signed SO, the PR and the approval email"
                    onClick={openUploadDocumentsModal}
                  >
                    <FiUpload />
                    Upload Documents
                  </button>
                ) : !isAtPrReceivedColumn && hasVerifiedAllItems ? (
                  <button
                    type="button"
                    className="sales-order-da-status-button"
                    disabled={isPrEmailDraftLoading}
                    title='Open "PR" email'
                    onClick={handleOpenPrEmailModal}
                  >
                    <FiClipboard />
                    Send For PR
                  </button>
                ) : null
              ) : isSrtFlow ? (
                // DA board: no Approve / Reject. The signed SRT upload belongs to "SRT Received"
                // only; "Awaiting SRT" with every item verified offers the request.
                isOperatorSrtApprovalFlow &&
                (openSo ? openSo.sent && !openSo.decision : effectiveSoButtonState === "awaiting_approval") ? (
                  <div className="sales-order-da-status-group">
                    <span className="sales-order-da-status-button sales-order-da-status-button--label">
                      <FiClipboard />
                      Awaiting Approval
                    </span>
                    <button
                      type="button"
                      className="sales-order-da-decision-btn sales-order-da-decision-btn--approve"
                      title="Record the client's approval"
                      disabled={isRecordingDaClientDecision}
                      onClick={handleApproveDaClientDecision}
                    >
                      <FiCheck /> Approved
                    </button>
                    <button
                      type="button"
                      className="sales-order-da-decision-btn sales-order-da-decision-btn--reject"
                      title="Record the client's rejection"
                      disabled={isRecordingDaClientDecision}
                      onClick={handleRejectDaClientDecision}
                    >
                      <FiX /> Rejected
                    </button>
                  </div>
                ) : (isAtSrtReceivedColumn && hasVerifiedAllItems) ||
                  (isOperatorSrtApprovalFlow &&
                    !(openSo && canSendSrt) &&
                    (effectiveSoButtonState === "approved" || isSrtResubmit)) ? (
                  <button
                    type="button"
                    className="sales-order-da-status-button"
                    title="Upload the SRT, the SRT approval eml and the signed SO"
                    onClick={() => setShowApprovedSoUploadModal(true)}
                  >
                    <FiUpload />
                    {isOperatorSrtFlow ? "Upload SRT / Documents" : "Upload SRT"}
                  </button>
                ) : !isAtSrtReceivedColumn && canSendSrt ? (
                  <div className="sales-order-da-status-group">
                    <button
                      type="button"
                      className="sales-order-da-status-button"
                      disabled={isAdvancingDaStage}
                      title='Open "SRT request" email'
                      onClick={() => handleOpenSoApprovalEmailModal("Send SRT request", openSo?.sales_order_id)}
                    >
                      <FiClipboard />
                      Send SRT request
                    </button>
                    {canSendAllSrt && (
                      <button
                        type="button"
                        className="sales-order-da-status-button"
                        disabled={isAdvancingDaStage}
                        title='Open "SRT request" email for every sales order of this card'
                        onClick={() => handleOpenSoApprovalEmailModal("Send SRT request")}
                      >
                        <FiClipboard />
                        Send all
                      </button>
                    )}
                  </div>
                ) : null
              ) : effectiveSoButtonState === "awaiting_approval" || isAtAwaitingSoPrColumn ? (
                <div className="sales-order-da-status-group">
                  <span className="sales-order-da-status-button sales-order-da-status-button--label">
                    <FiClipboard />
                    Awaiting SO Approval
                  </span>
                  <button
                    type="button"
                    className="sales-order-da-decision-btn sales-order-da-decision-btn--approve"
                    title="Record the client's approval"
                    disabled={isRecordingDaClientDecision}
                    onClick={handleApproveDaClientDecision}
                  >
                    <FiCheck /> Approved
                  </button>
                  <button
                    type="button"
                    className="sales-order-da-decision-btn sales-order-da-decision-btn--reject"
                    title="Record the client's rejection and move this stage back"
                    disabled={isRecordingDaClientDecision}
                    onClick={handleRejectDaClientDecision}
                  >
                    <FiX /> Rejected
                  </button>
                </div>
              ) : effectiveSoButtonState === "send" && hasVerifiedAllItems ? (
                <button
                  type="button"
                  className="sales-order-da-status-button"
                  disabled={isAdvancingDaStage}
                  title='Open "SO approval" email'
                  onClick={() => handleOpenSoApprovalEmailModal(stepLabels?.[currentStep - 1])}
                >
                  <FiClipboard />
                  Send For SO approval
                </button>
              ) : null
            ) : isAwaitingDecisionStage ? (
              <div className="sales-order-da-status-group">
                <span className="sales-order-da-status-button sales-order-da-status-button--label">
                  <FiClipboard />
                  {effectiveNextDaStatusLabel}
                </span>
                <button
                  type="button"
                  className="sales-order-da-decision-btn sales-order-da-decision-btn--approve"
                  title="Record the client's approval"
                  disabled={isRecordingDaClientDecision}
                  onClick={handleApproveDaClientDecision}
                >
                  <FiCheck /> Approved
                </button>
                <button
                  type="button"
                  className="sales-order-da-decision-btn sales-order-da-decision-btn--reject"
                  title="Record the client's rejection and move this stage back"
                  disabled={isRecordingDaClientDecision}
                  onClick={handleRejectDaClientDecision}
                >
                  <FiX /> Rejected
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="sales-order-da-status-button"
                disabled={isAdvancingDaStage || isTerminalClosedStage}
                title={
                  isTerminalClosedStage
                    ? "Payment received — closed"
                    : isRealInvoiceIssuanceStage
                    ? "Open Invoice Issuance upload"
                    : `Open "${displayStageLabel}" email`
                }
                onClick={handleAdvanceDaStatusFromHeader}
              >
                <FiClipboard />
                {daActionButtonLabel}
              </button>
            )
          )}

          {isDaVerifyContext && isAtApprovedSoUploadColumn && (
            <button
              type="button"
              className="sales-order-da-status-button"
              title="Upload the approved SO and the SO email"
              onClick={() => setShowApprovedSoUploadModal(true)}
            >
              <FiUpload />
              Upload Approved SO
            </button>
          )}

          {isOperatorSoReceivedFlow && (
            <button
              type="button"
              className="sales-order-da-status-button"
              title="Upload the approved SO and the client's approval email"
              onClick={() => setShowApprovedSoUploadModal(true)}
            >
              <FiUpload />
              Upload Approved SO
            </button>
          )}

          {/* DA board only: an open operations card can already report can_move_back once the DA team is saved. */}
          {canMoveBackToOperations && !isAtDaAssignApprovalReceived && !readOnly && (
            <button
              type="button"
              className="sales-order-da-status-button"
              title="Send this card back to operations"
              onClick={() => setShowMoveBackModal(true)}
            >
              <FiCornerUpLeft />
              Move Back to Operations
            </button>
          )}

          {isDaBoardCard && !readOnly && (
            <button type="button" className="sales-order-da-status-button" onClick={openDaTeamModal}>
              <FiUsers />
              Assign DA team
            </button>
          )}

          {isAtRejectedByDa && !readOnly && (
            <button
              type="button"
              className="sales-order-da-status-button"
              title="Send this card back to the DA board"
              disabled={isSendingToDa}
              onClick={handleSendToDa}
            >
              <FiSend />
              Send to DA
            </button>
          )}

          {!readOnly && (
            <button
              type="button"
              className="sales-order-sync-sap-button"
              onClick={handleSyncSap}
            >
              <FiRefreshCw />
              Sync SAP
            </button>
          )}

          {!readOnly && (
            <div className="sales-order-add-button-wrap">
              <button
                ref={addItemButtonRef}
                type="button"
                className="sales-order-add-button"
                onClick={handleAddNewItem}
                aria-expanded={isAccordionOpen}
              >
                + Add Item
              </button>

              {/* Add Item Popover — anchored directly below the button */}
              {isAccordionOpen && addItemPopoverStyle && addItemPopoverHost && createPortal(
                <>
                  <div className="sales-order-add-popover-backdrop" onClick={handleCancel} />
                  <div
                    className="sales-order-add-accordion sales-order-add-popover"
                    role="dialog"
                    aria-label="Add New Sales Order Item"
                    style={{ "--card-color": cardColor, ...addItemPopoverStyle }}
                  >
                  <div className="sales-order-add-accordion-header">
                    <h4 className="sales-order-add-accordion-title">Add New Sales Order Item</h4>
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="sales-order-add-accordion-close"
                    >
                      ×
                    </button>
                  </div>
                  <div className="sales-order-add-accordion-body">
                    <div className="sales-order-add-form-grid">
                      <div className="sales-order-add-form-field">
                        <label>Item Code <span style={{ color: "#e53935" }}>*</span></label>
                        <PremiumSelect
                          value={newItemForm.itemNo}
                          onChange={(e) => handleItemCodeSelect(e.target.value)}
                          options={itemCodeSelectOptions}
                          placeholder={
                            !portId
                              ? "Select Port first..."
                              : isLoadingItemCodes
                              ? "Loading item codes..."
                              : "Select Item Code..."
                          }
                          searchPlaceholder="Search item code..."
                          disabled={!portId || isLoadingItemCodes || isLoadingItemDetails}
                          hasError={Boolean(itemNoError)}
                          className="so-add-form-select"
                          menuClassName="so-add-form-select-menu"
                        />
                        {itemNoError && (
                          <span className="sales-order-add-form-error">{itemNoError}</span>
                        )}
                      </div>
                      <div className="sales-order-add-form-field">
                        <label>Item Description <span style={{ color: "#e53935" }}>*</span></label>
                        <input
                          type="text"
                          value={newItemForm.itemDescription}
                          onChange={(e) => handleFormChange("itemDescription", e.target.value)}
                          placeholder="e.g., Container Handling Service"
                          className="sales-order-add-form-input"
                          required
                        />
                      </div>
                      <div className="sales-order-add-form-field">
                        <label>Quantity</label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={newItemForm.qty}
                          onChange={(e) => handleFormChange("qty", e.target.value)}
                          placeholder="1"
                          className="sales-order-add-form-input"
                        />
                      </div>
                      <div className="sales-order-add-form-field">
                        <label>Unit Price</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={newItemForm.unitPrice}
                          onChange={(e) => handleFormChange("unitPrice", e.target.value)}
                          placeholder="0.00"
                          className="sales-order-add-form-input"
                        />
                      </div>
                      <div className="sales-order-add-form-field">
                        <label>Discount %</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={newItemForm.discount}
                          onChange={(e) => handleFormChange("discount", e.target.value)}
                          placeholder="0"
                          className="sales-order-add-form-input"
                        />
                      </div>
                      <div className="sales-order-add-form-field">
                        <label>Tax Code</label>
                        <PremiumSelect
                          value={newItemForm.taxCode}
                          onChange={(e) => handleFormChange("taxCode", e.target.value)}
                          options={TAX_CODE_SELECT_OPTIONS}
                          placeholder="Select tax code..."
                          className="so-add-form-select"
                          menuClassName="so-add-form-select-menu"
                        />
                      </div>
                      <div className="sales-order-add-form-field">
                        <label>Type of PO</label>
                        <PremiumSelect
                          value={newItemForm.typeOfPo}
                          onChange={(e) => handleFormChange("typeOfPo", e.target.value)}
                          options={TYPE_OF_PO_SELECT_OPTIONS}
                          placeholder="— Select —"
                          className="so-add-form-select"
                          menuClassName="so-add-form-select-menu"
                        />
                      </div>
                      <div className="sales-order-add-form-field">
                        <label>Supporting Documents</label>
                        <div className="sales-order-add-form-docs">
                          {renderSupportingDocsControl(newItemForm.documents, () => setDocumentModalTarget("new"))}
                        </div>
                      </div>
                      <div className="sales-order-add-form-field">
                        <label>Supplier Code</label>
                        <PremiumSelect
                          value={newItemForm.supplierCode}
                          onChange={(e) => {
                            const code = e.target.value;
                            const vendor = vendors.find((v) => v.code === code);
                            setNewItemForm((prev) => ({
                              ...prev,
                              supplierCode: code,
                              supplierName: vendor?.name || "",
                            }));
                          }}
                          options={vendorSelectOptions}
                          placeholder="— Select vendor —"
                          searchPlaceholder="Search by code or name..."
                          className="so-add-form-select"
                          menuClassName="so-add-form-select-menu"
                        />
                      </div>
                      <div className="sales-order-add-form-field">
                        <label>Remarks</label>
                        <input
                          type="text"
                          value={newItemForm.remarks}
                          onChange={(e) => handleFormChange("remarks", e.target.value)}
                          placeholder="Add remarks..."
                          className="sales-order-add-form-input"
                        />
                      </div>
                    </div>
                    <div className="sales-order-add-form-actions">
                      <button
                        type="button"
                        onClick={handleCancel}
                        className="sales-order-add-form-cancel"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveNewItem}
                        className="sales-order-add-form-save"
                        disabled={isSavingItem}
                      >
                        {isSavingItem ? "Saving..." : "Save"}
                      </button>
                    </div>
                  </div>
                  </div>
                </>,
                addItemPopoverHost
              )}
            </div>
          )}
        </div>
      </div>

      {salesOrderError && (
        <div
          role="alert"
          style={{
            margin: "0 16px 12px",
            padding: "12px 14px",
            borderRadius: "8px",
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#991b1b",
            fontSize: "14px",
          }}
        >
          {salesOrderError}
        </div>
      )}

      <div className="so-main-layout">
        {/* Left: SO Header Fields Panel — scrollable field list */}
        <div className="so-left-panel">
          <div className="so-left-panel-title">Order Details</div>
          <div className="so-left-field-list">
            <div className="so-header-field">
              <label className="so-header-label">Customer Code</label>
              <input
                type="text"
                className="so-header-input so-header-input-readonly"
                value={soCustomerCode}
                readOnly
              />
            </div>
            <div className="so-header-field">
              <label className="so-header-label">Customer Name</label>
              <input
                type="text"
                className="so-header-input so-header-input-readonly"
                value={soCustomerName}
                readOnly
              />
            </div>
            <div className="so-header-field">
              <label className="so-header-label">Contact Person</label>
              <input
                type="text"
                className="so-header-input so-header-input-readonly"
                value={soContactPerson}
                readOnly
              />
            </div>
            <div className="so-header-field">
              <label className="so-header-label">Contact Email</label>
              <input
                type="text"
                className="so-header-input so-header-input-readonly"
                value={soContactEmail}
                readOnly
              />
            </div>
            {soBillingEntityFields.map((field) => (
              <div className="so-header-field" key={field.fieldId}>
                <label className="so-header-label">
                  {field.name}
                  {field.required && <> <span className="so-required">*</span></>}
                </label>
                {field.type === "date" ? (
                  <DatePickerField
                    dateValue={field.value}
                    onDateChange={(e) => {
                      setBillingEntityFieldValue(field.key, e.target.value);
                      saveBillingEntityField(field.key, e.target.value);
                    }}
                    dateFieldName={`be_${field.key}`}
                    disabled={readOnly}
                    className="so-header-input"
                  />
                ) : (
                  <input
                    type={field.type === "number" ? "number" : "text"}
                    className="so-header-input"
                    placeholder={`Enter ${field.name}...`}
                    value={field.value}
                    onChange={(e) => setBillingEntityFieldValue(field.key, e.target.value)}
                    onBlur={(e) => saveBillingEntityField(field.key, e.target.value)}
                    onKeyDown={handleEnterBlur}
                    readOnly={readOnly}
                    required={field.required}
                  />
                )}
              </div>
            ))}
            <div className="so-header-field">
              <label className="so-header-label">Port</label>
              <input
                type="text"
                className="so-header-input so-header-input-readonly"
                value={soPort}
                readOnly
              />
            </div>
            <div className="so-header-field">
              <label className="so-header-label">Branch</label>
              <input
                type="text"
                className="so-header-input so-header-input-readonly"
                value={branch}
                readOnly
              />
            </div>
            <div className="so-header-field">
              <label className="so-header-label">SO No</label>
              <input
                type="text"
                className="so-header-input so-header-input-readonly"
                value={soSoNo}
                readOnly
              />
            </div>
            <div className="so-header-field">
              <label className="so-header-label">Posting Date</label>
              <DatePickerField
                dateValue={soPostingDate}
                dateFieldName="soPostingDate"
                disabled
                className="so-header-input so-header-input-readonly"
              />
            </div>
            <div className="so-header-field">
              <label className="so-header-label">Delivery Date</label>
              <DatePickerField
                dateValue={soDeliveryDate}
                onDateChange={handleSoDeliveryDateChange}
                dateFieldName="soDeliveryDate"
                disabled={readOnly}
                className="so-header-input"
              />
            </div>
            <div className="so-header-field">
              <label className="so-header-label">Document Date</label>
              <DatePickerField
                dateValue={soDocumentDate}
                onDateChange={handleSoDocumentDateChange}
                dateFieldName="soDocumentDate"
                disabled={readOnly}
                className="so-header-input"
              />
            </div>
            <div className="so-header-field">
              <label className="so-header-label">Ship Name</label>
              <input
                type="text"
                className="so-header-input"
                placeholder="Enter ship name..."
                value={soShipName}
                readOnly
              />
            </div>
            <div className="so-header-field">
              <label className="so-header-label">BP Currency</label>
              <PremiumSelect
                className="so-header-premium-select"
                value={soBpCurrency}
                onChange={(e) => {
                  const newCurrency = e.target.value;
                  handleChange("soBpCurrency")(e);
                  handleUpdateSalesOrder({
                    currency: toApiCurrency(newCurrency),
                    conversion_rate: getConversionRate(newCurrency),
                  });
                }}
                options={bpCurrencySelectOptions}
                placeholder="—"
                searchPlaceholder="Search currency..."
                disabled={readOnly}
              />
            </div>
            {soBpCurrency === "USD" && (
              <div className="so-header-field">
                <label className="so-header-label">USD → SAR Rate</label>
                <span className="so-currency-rate so-currency-rate-block">
                  1 USD = {USD_TO_SAR_RATE} SAR
                </span>
              </div>
            )}
            {soBpCurrency === "EURO" && (
              <div className="so-header-field">
                <label className="so-header-label">Conversion Rate (€ → SAR) <span className="so-required">*</span></label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="so-header-input"
                  placeholder="Enter EUR → SAR rate..."
                  value={soEuroRate}
                  onChange={handleChange("soEuroRate")}
                  onBlur={() =>
                    handleUpdateSalesOrder({
                      currency: toApiCurrency(soBpCurrency),
                      conversion_rate: parseFloat(soEuroRate) || 0,
                    })
                  }
                  onKeyDown={handleEnterBlur}
                  readOnly={readOnly}
                  required
                />
              </div>
            )}
          </div>
        </div>

        {/* Right: Table view + Accounting Summary — wider column */}
        <div className="so-right-panel">
          {/* Sticky Bulk Action Bar — each button only appears once its own selection is non-empty */}
          {!isDAModule && (canGeneratePO || canGenerateWorkOrder || canGenerateGRN) && (
            <div ref={bulkActionBarRef} className="so-bulk-action-bar so-bulk-action-bar-compact">
              <div className="so-bulk-action-buttons">
                {canGeneratePO && (
                  <button
                    type="button"
                    onClick={handleGeneratePO}
                    className="so-bulk-btn so-bulk-btn-generate-po"
                  >
                    <FiClipboard className="so-bulk-btn-icon" />
                    Generate PO ({selectedPoItems.size})
                  </button>
                )}
                {canGenerateGRN && (
                  <button
                    type="button"
                    onClick={handleGenerateGRN}
                    className="so-bulk-btn so-bulk-btn-generate-po"
                  >
                    <FiClipboard className="so-bulk-btn-icon" />
                    Generate GRN ({selectedGrnItems.size})
                  </button>
                )}
                {canGenerateWorkOrder && (
                  <button
                    type="button"
                    onClick={handleGenerateWorkOrder}
                    className="so-bulk-btn so-bulk-btn-generate-wo"
                  >
                    <FiTool className="so-bulk-btn-icon" />
                    Generate Work Order ({selectedWoItems.size})
                  </button>
                )}
              </div>
            </div>
          )}

          <div
            ref={tableScrollRef}
            className="table-wrapper sales-order-table-container sales-order-list-scroll"
            style={{ position: "relative" }}
          >
            {isLoadingSalesOrder && (
              <div
                className="so-loading-overlay"
                style={{
                  position: "absolute",
                  inset: 0,
                  zIndex: 5,
                  backgroundColor: "rgba(255, 255, 255, 0.75)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexDirection: "column",
                  gap: "12px",
                }}
                aria-busy="true"
                aria-live="polite"
              >
                <div
                  className="so-loading-spinner"
                  style={{
                    width: "40px",
                    height: "40px",
                    border: "3px solid #e2e8f0",
                    borderTopColor: cardColor || "#2A00FF",
                    borderRadius: "50%",
                    animation: "salesOrderSpin 0.8s linear infinite",
                  }}
                />
                <style>{`@keyframes salesOrderSpin { to { transform: rotate(360deg); } }`}</style>
                <span className="so-loading-text" style={{ fontSize: "14px", fontWeight: "600", color: "#334155" }}>Loading sales order…</span>
              </div>
            )}
            {/* Tooltips for table headers (DAModule only, labels > 10 chars) */}
            {isDAModule && (
              <>
                <Tooltip id="header-tooltip-item-description" place="top" content="Item Description" className="small-header-tooltip" />
                <Tooltip id="header-tooltip-total-amount" place="top" content="Total Amount" className="small-header-tooltip" />
              </>
            )}
            <table className="table table-striped sales-order-table sales-order-list-table" style={{ "--card-color": "#e2e6ff" }}>
              <thead>
                <tr>
                  {renderTableHeader("Item Code", "col-item-no")}
                  {renderTableHeader("Item Description", "col-item-desc")}
                  {renderTableHeader("Quantity", "col-qty")}
                  {renderTableHeader("Unit Price", "col-unit-price")}
                  {renderTableHeader("Discount", "col-discount")}
                  {renderTableHeader("Tax Code", "col-tax")}
                  {renderTableHeader("Total Amount", "col-total")}
                  {renderTableHeader("Work Order No.", "col-work-order")}
                  {renderTableHeader("PO No.", "col-po-no")}
                  {renderTableHeader("GRN", "col-grn")}
                  {renderTableHeader("Type of PO", "col-type-po")}
                  {renderTableHeader("Third Party", "col-third-party")}
                  {renderTableHeader("Supporting Documents", "col-documents")}
                  {renderTableHeader("Supplier Code", "col-supplier")}
                  {renderTableHeader("Remarks", "col-remarks")}
                  {showActionColumn && renderTableHeader("Action", "col-verify")}
                </tr>
              </thead>
              <tbody>
                {displayOrderList.length === 0 && !isLoadingSalesOrder && (
                  <tr>
                    <td
                      colSpan={15 + (showActionColumn ? 1 : 0)}
                      style={{ padding: "28px 16px", textAlign: "center", color: "#64748b", fontSize: "14px" }}
                    >
                      No sales order line items for this call.
                    </td>
                  </tr>
                )}
                {/* Render grouped items with accordion (2+ items per callFile) */}
                {Object.entries(grouped).map(([callFile, orders]) => {
                  if (orders.length < 2) {
                    // If only 1 item, render as regular row
                    return renderOrderRow(orders[0]);
                  }

                  const isExpanded = expandedCallFiles.has(callFile);
                  const groupAllSelectedPo = isGroupAllSelected(orders, selectedPoItems, isEligibleForPo);
                  const groupSomeSelectedPo = isGroupSomeSelected(orders, selectedPoItems, isEligibleForPo);
                  const groupAllSelectedWo = isGroupAllSelected(orders, selectedWoItems, isEligibleForWo);
                  const groupSomeSelectedWo = isGroupSomeSelected(orders, selectedWoItems, isEligibleForWo);

                  return (
                    <React.Fragment key={callFile}>
                      {/* Accordion header row */}
                      <tr
                        className="sales-order-accordion-header-row"
                        onClick={(e) => {
                          // Don't toggle if clicking on checkbox
                          if (!isDAModule && e.target.type === "checkbox") {
                            e.stopPropagation();
                            return;
                          }
                          toggleCallFileAccordion(callFile);
                        }}
                        style={{ cursor: "pointer", backgroundColor: isExpanded ? "rgba(42, 0, 255, 0.05)" : "#ffffff" }}
                      >
                        <td colSpan={showActionColumn ? 16 : 15} style={{ padding: "12px 16px" }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                              {!isDAModule && (
                                <GroupCheckbox
                                  checked={groupAllSelectedPo}
                                  indeterminate={groupSomeSelectedPo}
                                  onChange={(e) => {
                                    e.stopPropagation();
                                    handleGroupSelectAll(orders, e.target.checked, isEligibleForPo, setSelectedPoItems);
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                />
                              )}
                              {!isDAModule && (
                                <GroupCheckbox
                                  checked={groupAllSelectedWo}
                                  indeterminate={groupSomeSelectedWo}
                                  onChange={(e) => {
                                    e.stopPropagation();
                                    handleGroupSelectAll(orders, e.target.checked, isEligibleForWo, setSelectedWoItems);
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                />
                              )}
                              {!isDAModule && orders.some(isSelectableForGrn) && (
                                <GroupCheckbox
                                  checked={isGroupAllSelected(orders, selectedGrnItems, isSelectableForGrn)}
                                  indeterminate={isGroupSomeSelected(orders, selectedGrnItems, isSelectableForGrn)}
                                  onChange={(e) => {
                                    e.stopPropagation();
                                    handleGroupSelectAll(orders, e.target.checked, isSelectableForGrn, setSelectedGrnItems);
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                />
                              )}
                              <span
                                style={{
                                  transform: isExpanded ? "rotate(90deg)" : "rotate(0deg)",
                                  transition: "transform 0.2s",
                                  display: "inline-block",
                                  color: cardColor,
                                  fontWeight: "bold",
                                  fontSize: "16px"
                                }}
                              >
                                ▶
                              </span>
                              <span className="so-call-file-label" style={{ fontWeight: "600", color: "#1a1a1a" }}>
                                Call File: {callFile}
                              </span>
                              <span className="so-call-file-count" style={{
                                fontSize: "12px",
                                color: "#666",
                                backgroundColor: "rgba(42, 0, 255, 0.1)",
                                padding: "2px 8px",
                                borderRadius: "12px"
                              }}>
                                {orders.length} item{orders.length > 1 ? "s" : ""}
                              </span>
                            </div>
                          </div>
                        </td>
                      </tr>
                      {/* Accordion content rows */}
                      {isExpanded && orders.map((order) => renderOrderRow(order))}
                    </React.Fragment>
                  );
                })}
                {/* Render ungrouped items (no callFile) */}
                {ungrouped.map((order) => renderOrderRow(order))}
              </tbody>
            </table>
          </div>

          {/* Table footer pagination — sits outside the scroll container so it stays visible
              under the table; changing page brings the table back to its first row. */}
          <SalesOrderPagination
            page={currentPage}
            total={totalOrderCount}
            limit={SALES_ORDER_PAGE_SIZE}
            onPageChange={handleTablePageChange}
          />
        </div>
      </div>

      {/* Accounting Summary — always visible at the bottom of the page */}
      {(() => {
        const amountFromForm = (v) => {
          if (v == null || v === "") return null;
          const n = parseFloat(String(v).replace(/,/g, ""));
          return Number.isFinite(n) ? n : null;
        };

        const subtotalCalc = displayOrderList.reduce((sum, item) => {
          const qty = parseFloat(item.qty) || 0;
          const unitPrice = parseFloat(item.unitPrice) || 0;
          return sum + qty * unitPrice;
        }, 0);
        const totalDiscountCalc = displayOrderList.reduce((sum, item) => {
          const qty = parseFloat(item.qty) || 0;
          const unitPrice = parseFloat(item.unitPrice) || 0;
          const discount = parseFloat(item.discount) || 0;
          return sum + qty * unitPrice * (discount / 100);
        }, 0);
        const totalTaxCalc = displayOrderList.reduce((sum, item) => {
          const qty = parseFloat(item.qty) || 0;
          const unitPrice = parseFloat(item.unitPrice) || 0;
          const discount = parseFloat(item.discount) || 0;
          const taxRate = (parseFloat(String(item.taxCode || "").replace(/%/g, "")) || 0) / 100;
          const discountedTotal = qty * unitPrice * (1 - discount / 100);
          return sum + discountedTotal * taxRate;
        }, 0);
        const grandTotalCalc = subtotalCalc - totalDiscountCalc + totalTaxCalc;

        const subtotal = amountFromForm(formValues.soSubtotal) ?? subtotalCalc;
        const currencyLabel = soBpCurrency === "EURO" ? "EURO (€)" : soBpCurrency;

        const headerDiscountPercentage = parseFloat(formValues.soDiscountPercentage) || 0;
        const headerDiscountAmount = subtotal * (headerDiscountPercentage / 100);
        const totalDiscount = amountFromForm(formValues.soTotalDiscount) ?? headerDiscountAmount;

        // With rounding on, get_so_items_by_call returns grand_total ALREADY rounded (e.g. 2128.00
        // for 2127.50), folds the difference into total_tax (278.00 for 277.50) and sends
        // rounding_rate "0". So the API grand total is used as-is (never rounded again), the tax
        // row shows the unrounded per-item tax, and the rounding row is whatever is left over —
        // keeping the summary rows adding up to the grand total. A non-zero rounding_rate from
        // the backend is used directly when present.
        const roundingEnabled = !!formValues.soRoundingEnabled;
        const apiGrandTotal = amountFromForm(formValues.soGrandTotal);
        const apiRoundingRate = amountFromForm(formValues.soRoundingRate);
        const hasApiRoundingRate = apiRoundingRate != null && apiRoundingRate !== 0;
        const totalTax =
          roundingEnabled && !hasApiRoundingRate
            ? totalTaxCalc
            : amountFromForm(formValues.soTotalTax) ?? totalTaxCalc;
        const unroundedGrandTotal = subtotal - totalDiscount + totalTax;
        const finalGrandTotal =
          apiGrandTotal ??
          (roundingEnabled
            ? hasApiRoundingRate
              ? unroundedGrandTotal + apiRoundingRate
              : Math.round(unroundedGrandTotal)
            : grandTotalCalc);
        const roundingAdjustment = roundingEnabled
          ? hasApiRoundingRate
            ? apiRoundingRate
            : Math.round((finalGrandTotal - unroundedGrandTotal) * 100) / 100
          : 0;

        return (
          <div className="so-summary-section">
            <h3 className="so-summary-section-title">Accounting Summary</h3>
            <div className="so-summary-extra-fields">
              <div className="so-header-field">
                <label className="so-header-label">Owner</label>
                <input
                  type="text"
                  className="so-header-input so-header-input-readonly"
                  value={soOwner}
                  readOnly
                />
              </div>
              <div className="so-header-field so-summary-remarks-field">
                <label className="so-header-label">Remarks</label>
                <textarea
                  className="so-header-input so-summary-remarks-textarea"
                  placeholder="Add internal remarks..."
                  value={soRemarks}
                  onChange={handleChange("soRemarks")}
                  onBlur={() => handleUpdateSalesOrder({ remarks: soRemarks })}
                  readOnly={readOnly}
                />
              </div>
            </div>
            <div className="so-accounting-grid">
              <div className="so-accounting-row">
                <span className="so-accounting-label">Currency</span>
                <span className="so-accounting-value so-accounting-currency">{currencyLabel}</span>
              </div>
              <div className="so-accounting-divider" />
              <div className="so-accounting-row">
                <span className="so-accounting-label">Total before discount</span>
                <span className="so-accounting-value">{formatCurrencySAR(subtotal)}</span>
              </div>
              {(!readOnly || (formValues.soDiscountPercentage != null && String(formValues.soDiscountPercentage).trim() !== "")) && (
                <div className="so-accounting-row">
                  <span className="so-accounting-label">Discount</span>
                  <div className="so-accounting-discount-value-wrap">
                    {readOnly ? (
                      <span className="so-accounting-value">
                        {String(formValues.soDiscountPercentage).replace(/%$/, "")}%
                      </span>
                    ) : (
                      <div className="so-accounting-discount-input-wrap">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={formValues.soDiscountPercentage ?? ""}
                          onChange={(e) => handleChange("soDiscountPercentage")(clampDiscountPercentage(e.target.value))}
                          onBlur={() => {
                            const pctNum = parseFloat(clampDiscountPercentage(formValues.soDiscountPercentage)) || 0;
                            handleUpdateSalesOrder({ discount_percentage: pctNum });
                          }}
                          onKeyDown={handleEnterBlur}
                          placeholder="0"
                          className="so-accounting-discount-input"
                        />
                        <span className="so-accounting-discount-percent-sign">%</span>
                      </div>
                    )}
                    {readOnly ? (
                      <span className="so-accounting-value so-accounting-discount-amount">
                        {formatCurrencySAR(headerDiscountAmount)}
                      </span>
                    ) : (
                      <div className="so-accounting-discount-input-wrap">
                        <span className="so-accounting-discount-currency-prefix">
                          {toApiCurrency(soBpCurrency) || "SAR"}
                        </span>
                        <input
                          type="number"
                          min="0"
                          max={subtotal || undefined}
                          step="0.01"
                          value={headerDiscountAmount ? Number(headerDiscountAmount.toFixed(2)) : ""}
                          onChange={(e) => {
                            const rawValue = e.target.value;
                            if (rawValue === "") {
                              handleChange("soDiscountPercentage")("");
                              return;
                            }
                            const amountNum = parseFloat(rawValue);
                            if (subtotal > 0 && Number.isFinite(amountNum)) {
                              handleChange("soDiscountPercentage")(clampDiscountPercentage((amountNum / subtotal) * 100));
                            }
                          }}
                          onBlur={() => {
                            const pctNum = parseFloat(clampDiscountPercentage(formValues.soDiscountPercentage)) || 0;
                            const amount = Number((subtotal * (pctNum / 100)).toFixed(2));
                            handleUpdateSalesOrder({ total_discount: amount });
                          }}
                          onKeyDown={handleEnterBlur}
                          placeholder="0.00"
                          className="so-accounting-discount-input"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
              <div className="so-accounting-row">
                <label className="so-accounting-label so-accounting-checkbox-label">
                  <input
                    type="checkbox"
                    checked={roundingEnabled}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      handleChange("soRoundingEnabled")(checked);
                      handleUpdateSalesOrder({ rounding: checked ? 1 : 0 });
                    }}
                    disabled={readOnly}
                    className="so-accounting-checkbox"
                  />
                  Rounding
                </label>
                <span className="so-accounting-value">
                  {roundingEnabled
                    ? `${roundingAdjustment >= 0 ? "+ " : "− "}${formatCurrencySAR(Math.abs(roundingAdjustment))}`
                    : formatCurrencySAR(0)}
                </span>
              </div>
              <div className="so-accounting-row">
                <span className="so-accounting-label">Total Tax</span>
                <span className="so-accounting-value">{formatCurrencySAR(totalTax)}</span>
              </div>
              <div className="so-accounting-divider" />
              <div className="so-accounting-row so-accounting-grand">
                <span className="so-accounting-label">Grand Total</span>
                <span className="so-accounting-value so-accounting-grand-value">{formatCurrencySAR(finalGrandTotal)}</span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Work Order Creation Modal */}
      {showWorkOrderModal && (
        <WorkOrderCreationModal
          show={showWorkOrderModal}
          onClose={handleCloseWorkOrderModal}
          onGenerate={handleCreateWorkOrder}
          isSubmitting={isGeneratingWorkOrder}
          selectedItems={Array.from(selectedWoItems)}
          salesOrderList={displayOrderList}
          cardColor={cardColor}
          billingEntity={billingEntity || soCustomerName}
          vesselName={soShipName}
          portName={soPort}
        />
      )}

      {/* Work Order Details Modal */}
      {workOrderDetailsTarget !== null && (
        <WorkOrderDetailsModal
          show={workOrderDetailsTarget !== null}
          onClose={handleCloseWorkOrderDetails}
          isLoading={isLoadingWorkOrderDetails}
          error={workOrderDetailsError}
          details={workOrderDetails}
          cardColor={cardColor}
        />
      )}

      {/* Generate PO Modal */}
      {showGeneratePOPopup && (
        <GeneratePOModal
          show={showGeneratePOPopup}
          onClose={handleCloseGeneratePOPopup}
          onGenerate={handleConfirmGeneratePO}
          isSubmitting={isGeneratingPO}
          error={generatePOError}
          selectedItems={generatePOItemIds}
          salesOrderList={displayOrderList}
          soNumber={soSoNo}
          status={formValues.soStatus || ""}
          postingDate={soPostingDate}
          deliveryDate={soDeliveryDate}
          documentDate={soDocumentDate}
          branch={branch}
          contactPerson={soContactPerson}
          localCurrency={soBpCurrency}
          owner={soOwner}
          remarks={soRemarks}
          purchaseOrderId={lastGeneratedPurchaseOrderId}
          onCopyToGoodsReceipt={handleCopyToGoodsReceipt}
          openGoodsReceiptOnLoad={openGrnOnPoLoad}
          initialDiscountPercentage={formValues.soDiscountPercentage || 0}
        />
      )}

      {/* Goods Receipt PO (GRN) Modal - opened via Copy To on the Generate PO modal */}
      {showGRNModal && (
        <GoodsReceiptPOModal
          show={showGRNModal}
          onClose={handleCloseGRNModal}
          poDetails={grnDetails}
          viewGrn={viewGrn}
          onCreateGRN={handleCreateGRN}
          isSubmitting={isGeneratingGRN}
        />
      )}

      {/* Vendor List Modal */}
      <VendorListModal
        show={vendorModalTarget !== null}
        onClose={() => setVendorModalTarget(null)}
        onSelect={handleVendorSelect}
        vendors={vendors}
      />

      {/* Document List Modal */}
      <DocumentListModal
        key={documentModalTarget ?? "closed"}
        show={documentModalTarget !== null}
        onClose={() => setDocumentModalTarget(null)}
        onSave={handleDocumentSave}
        initialSelected={getDocumentModalInitialSelected()}
        libraryDocs={supportingDocsLibrary}
        soItemId={documentModalTarget !== "new" ? documentModalTarget : null}
        onUploadDocuments={(files) => handleUploadItemDocuments(documentModalTarget, files)}
      />

      {/* Delete Line Item confirmation */}
      <DeleteConfirmationModal
        show={showDeleteItemModal}
        onCancel={handleCancelDeleteItem}
        onConfirm={handleConfirmDeleteItem}
        deleteText={`Are you sure you want to delete Item Code. ${deletingItem?.itemNo || ""}?`}
        isLoading={isDeletingItem}
      />

      {/* SO Approval email — opened from the header action button when the DA's real current
          stage is the "To be sent for X approval" stage (see isSoApprovalDaStatus). */}
      {isSrtApprovalContext && (
        <SoApprovalEmailModal
          show={showSoApprovalEmailModal}
          onClose={() => setShowSoApprovalEmailModal(false)}
          onCreate={handleCreateSoApprovalEmail}
          isSubmitting={isSendingSoApprovalEmail}
          soCustomerName={soCustomerName}
          stageLabel={displayStageLabel || "SO Approval"}
          isSrtFlow={isSrtFlow}
          actionLabel={modalActionLabel}
          defaultTo={draftRecipientEmail}
          defaultCc={draftCcEmail}
          defaultSubject={draftSubject}
          defaultBody={draftBody}
          preLoadedDocuments={preLoadedDocuments}
          callId={callId}
        />
      )}

      {/* MWP payment email: sales_order/mwp_payment_email, sent with sales_order/send_mwp_payment_email. */}
      {mwpEmail?.callId === callId && mwpEmail && (
        <SoApprovalEmailModal
          show
          onClose={closeMwpEmail}
          isMwpPayment
          onCreate={handleSendMwpEmail}
          isSubmitting={isMwpEmailSending}
          defaultFrom={mwpEmail.from}
          defaultTo={mwpEmail.to}
          defaultCc={mwpEmail.cc}
          defaultSubject={mwpEmail.subject}
          defaultBody={mwpEmail.body}
          preLoadedDocuments={mwpEmail.attachments}
          callId={callId}
        />
      )}

      {/* Zamil Marine "Send For PR" email — draft from da/da_action_email_draft, sent via da/da_send_action_email. */}
      {isDaVerifyContext && isZamilMarineWorkflowCard && (
        <SoApprovalEmailModal
          show={showPrEmailModal}
          onClose={closePrEmailModal}
          onCreate={handleSendPrEmail}
          isSubmitting={isPrEmailSending}
          stageLabel="PR"
          defaultTo={selectedPrEmailDraft?.recipient || ""}
          defaultCc={selectedPrEmailDraft?.cc || ""}
          defaultSubject={selectedPrEmailDraft?.subject || ""}
          defaultBody={selectedPrEmailDraft?.body || ""}
          preLoadedDocuments={prEmailPreLoadedDocuments}
          callId={callId}
        />
      )}

      {isDaBoardCard && (
        <CustomModal
          createModal
          className="modal change-pass fade employee-modal logout-modal gro-doc-action-modal"
          show={showDaTeamModal}
          closeModal={closeDaTeamModal}
          body={
            <div className="modal-body">
              <div className="popup-title">Assign DA team</div>
              <div className="gro-doc-action-modal__details">
                <div className="so-header-field">
                  <label className="so-header-label">DA Supervisors</label>
                  <PremiumSelect
                    isMulti
                    menuClassName="da-team-select-menu"
                    value={selectedDaSupervisorIds}
                    options={daSupervisorOptions}
                    placeholder={daSupervisorsLoading ? "Loading users..." : "Select DA supervisors"}
                    noResultsText={daSupervisorsLoading ? "Loading users..." : "No DA supervisors found"}
                    disabled={isSavingDaTeam}
                    onChange={(e) => setSelectedDaSupervisorIds(Array.isArray(e?.target?.value) ? e.target.value : [])}
                  />
                </div>
                <div className="so-header-field">
                  <label className="so-header-label">DA Coordinators</label>
                  <PremiumSelect
                    isMulti
                    menuClassName="da-team-select-menu"
                    value={selectedDaCoordinatorIds}
                    options={daCoordinatorOptions}
                    placeholder={daCoordinatorsLoading ? "Loading users..." : "Select DA coordinators"}
                    noResultsText={daCoordinatorsLoading ? "Loading users..." : "No DA coordinators found"}
                    disabled={isSavingDaTeam}
                    onChange={(e) => setSelectedDaCoordinatorIds(Array.isArray(e?.target?.value) ? e.target.value : [])}
                  />
                </div>
              </div>
              <div className="two-btn logout-btn gro-doc-action-modal__footer">
                <button type="button" className="btn-common close" onClick={closeDaTeamModal} disabled={isSavingDaTeam}>
                  Cancel
                </button>
                <button type="button" className="save btn-common" onClick={handleSaveDaTeam} disabled={!canSaveDaTeam || isSavingDaTeam}>
                  {isSavingDaTeam ? "Saving..." : "Save"}
                </button>
              </div>
            </div>
          }
        />
      )}

      {/* Zamil Marine Upload Documents — the signed SO, the PR and the approval email, via da/da_upload_so_approval_proof. */}
      {canMoveBackToOperations && (
        <CustomModal
          createModal
          className="modal change-pass fade employee-modal logout-modal gro-doc-action-modal"
          show={showMoveBackModal}
          closeModal={closeMoveBackModal}
          body={
            <div className="modal-body">
              <div className="profile-img gro-doc-action-modal__icon-wrap">
                <FiXCircle size={60} color="#dc2626" aria-hidden />
              </div>
              <div className="popup-title">Are you sure you want to move this card back to operations?</div>
              <div className="gro-doc-action-modal__details">
                <div className="gro-doc-action-modal__detail-row">
                  <label className="gro-doc-action-modal__detail-label" htmlFor="so-move-back-reason">
                    Reason
                  </label>
                  <textarea
                    id="so-move-back-reason"
                    className="gro-doc-action-modal__textarea"
                    rows={4}
                    value={moveBackReason}
                    onChange={(e) => setMoveBackReason(e.target.value)}
                    disabled={isMovingBack}
                    placeholder="Enter reason"
                  />
                </div>
              </div>
              <div className="two-btn logout-btn gro-doc-action-modal__footer">
                <button type="button" className="btn-common close" onClick={closeMoveBackModal} disabled={isMovingBack}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="save btn-common gro-doc-confirm-reject-btn"
                  onClick={handleMoveBackToOperations}
                  disabled={isMovingBack || !moveBackReason.trim()}
                >
                  {isMovingBack ? "Moving..." : "Move Back"}
                </button>
              </div>
            </div>
          }
        />
      )}

      {isDaVerifyContext && isZamilMarineWorkflowCard && (
        <SeApprovalUploadModal
          show={showUploadDocumentsModal}
          onClose={closeUploadDocumentsModal}
          onUpload={handleUploadZamilMarineDocuments}
          isSubmitting={isUploadingDocuments}
          batchTitle={soCustomerName || ""}
          contextCaption="Sales order:"
          title="Upload Documents"
          subtitle="Attach the signed SO, the PR and the approval email"
          submitLabel="Upload Documents"
          fields={zamilMarineUploadFields}
          submitError={uploadDocumentsError}
        />
      )}

      {/* Invoice Issuance — opened from the header action button when the DA's real current
          stage is Invoice Issuance (see isRealInvoiceIssuanceStage). */}
      {isDaVerifyContext && (
        <UploadInvoiceModal
          show={showInvoiceIssuanceModal}
          closeModal={handleCloseInvoiceIssuanceModal}
          contextLabel={soCustomerName ? `SO — ${soCustomerName}` : undefined}
          onUploadComplete={handleUploadInvoiceIssuance}
        />
      )}

      {/* Upload Approved SO — shown once the SO is approved (POSH, SAIPEM, "Send for SO Approval" workflows): the approved SO and the
          SO email, via da/da_upload_so_approval_proof. */}
      {(isSrtApprovalContext || isOperatorSoReceivedFlow) && (
        <SeApprovalUploadModal
          show={showApprovedSoUploadModal}
          onClose={handleCloseApprovedSoUploadModal}
          onUpload={handleUploadApprovedSo}
          isSubmitting={isUploadingApprovedSo}
          batchTitle={soCustomerName || ""}
          contextCaption="Sales order:"
          title={isSrtFlow ? "Upload SRT" : "Upload Approved SO"}
          subtitle={
            isSrtFlow
              ? isSrtResubmit
                ? "Attach the signed SRT"
                : "Attach the signed SRT, the SRT approval eml and the signed SO"
              : "Attach the approved sales order and the SO email"
          }
          submitLabel={isSrtFlow ? "Upload SRT" : "Upload Approved SO"}
          fields={isSrtFlow ? srtActiveUploadFields : approvedSoUploadFields}
          submitError={approvedSoUploadError}
        />
      )}
    </div>
  );
};

SalesOrderList.propTypes = {
  card: PropTypes.object,
  formValues: PropTypes.object.isRequired,
  handleChange: PropTypes.func.isRequired,
  cardColor: PropTypes.string,
  readOnly: PropTypes.bool,
  showPOStatus: PropTypes.bool,
  isDAModule: PropTypes.bool,
  isDaCardContext: PropTypes.bool,
  boardId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  isLoadingSalesOrder: PropTypes.bool,
  salesOrderError: PropTypes.oneOfType([PropTypes.string, PropTypes.oneOf([null])]),
  refreshSalesOrder: PropTypes.func,
  onAdvanceDaStage: PropTypes.func,
  isAdvancingDaStage: PropTypes.bool,
  onDaStatusRefresh: PropTypes.func,
  currentStep: PropTypes.number,
  stepLabels: PropTypes.arrayOf(PropTypes.string),
  daStatusRefreshToken: PropTypes.number,
  soActionStateResetToken: PropTypes.number,
  onCloseCard: PropTypes.func,
  embedded: PropTypes.bool,
  soTypeLabel: PropTypes.string,
};

export default SalesOrderList;

