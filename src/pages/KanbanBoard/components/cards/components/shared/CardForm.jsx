import { useState, useMemo, useCallback, useEffect, useRef, useLayoutEffect } from "react";
import { DA_BOARD_ID } from "@/pages/KanbanBoard/utils/columnTitles";
import { createPortal } from "react-dom";
import salesOrderService from "@/services/salesOrderService";
import kanbanBoardService from "@/services/kanbanBoardService";
import callFileService from "@/services/callFileService";
import groService from "@/services/groService";
import { resolveGroCardId } from "../GRO/User/groCardUtils";
import daService from "@/services/daService";
import {
  mapSalesOrderResponse,
  getCallDetailSalesOrderTab,
  getCallDetailSalesOrders,
  salesOrderSubtabKey,
  salesOrderSubtabToApiData,
  summarizeSalesOrderSubtab,
} from "@/shared/helpers/mapSalesOrderResponse";
import { useLocation } from "react-router-dom";
import PropTypes from "prop-types";
import { Tag, Layers3, AlertTriangle, Sticker, LayoutTemplate, Pencil, Check } from "lucide-react";
import { notify } from "@/components/Toaster";
import "@/design/scss/pages/kanban-board/cardForm.scss";
import "@/design/scss/general.scss";
import ColorPickerIcon from "@/assets/images/ColorPicker.png";
import SedresColorPicker from "@/components/SedresColorPicker/SedresColorPicker";
import { normalizeHexColor } from "@/components/SedresColorPicker/sedresColorPickerConstants";
import { getItem } from "@/shared/helpers/localStorage";
import {
  isGROSupervisorRole,
  isCustomClearanceSupervisorRole,
  getFirstUserRoleId,
} from "@/shared/helpers/groUserRoles";
import useAuthReducer from "@/store/AuthReducer";
import useFormTemplateReducer from "@/store/FormTemplateReducer";
import useWorkSpaceReducer from "@/store/WorkSpaceReducer";
import { useDaLocalReachedDates } from "@/store/daStore";
import useCardModalStore from "@/store/cardModalStore";
import useCardLinksReducer from "@/store/CardLinksReducer";
import usePermissions from "@/shared/hooks/usePermissions";
import {
  PERMISSION_MODULES,
  PERMISSION_SUBMODULES,
  PERMISSION_ACTIONS,
} from "@/shared/constants/permissions";

// Import Tab Components
import { General, Operation, Husbandry, DocumentLibrary, Invoice, SalesOrder, Reports, KPI, Comments, Subtasks, Notes, ActivityLog, Links } from "@/pages/KanbanBoard/CardFormTabs/Import";
import { Approval } from "@/pages/KanbanBoard/CardFormTabs/Export";
import { DEFAULT_PRE_ARRIVAL_DOCUMENT_HANDLING } from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/operation/preArrivalDocumentHandling";
import { isExportCall } from "@/pages/KanbanBoard/CardFormTabs/shared/utils/callTypes";
import { CallDetailContext, normalizeCallId } from "@/pages/KanbanBoard/CardFormTabs/shared/callDetailContext";
import { RASTANURA_PORT_ID } from "@/shared/constants/kanbanConfig";
import {
  getTemplateTopTabs,
  isUnmappedTemplateTabId,
  resolveTemplateCallTypeId,
} from "@/pages/KanbanBoard/CardFormTabs/shared/utils/callDetailTemplate";
import { TemplateTabPanel } from "@/pages/KanbanBoard/CardFormTabs/shared/components/TemplateFieldsView";
import CardFormLoadingSkeleton from "@/pages/KanbanBoard/CardFormTabs/shared/components/CardFormLoadingSkeleton";
import NavTabButton from "@/components/NavTabButton";
import GROCardView from "../GRO/User/GROCardView";
import GroCardViewSkeleton from "../GRO/User/GroCardViewSkeleton";
import CoordinatorTransportCardView from "../CoordinatorTransport/CoordinatorTransportCardView";
import CustomCardView from "../Custom/User/CustomCardView";
import MWPCardView from "../MWP/User/MWPCardView";
import TaxiBoatCardView from "../TaxiBoat/TaxiBoatCardView";
import DynamicIcon from "@/structure/SideNav/components/DynamicIcon";
import { mapBackendIconNameToIconKey } from "@/store/KanbanManagementReducer";
import { TaskCardDetailView } from "@/pages/TaskCard";
import TemplatePickerPopover, { TEMPLATE_PICKER_WIDTH } from "./TemplatePickerPopover";
import { CardMetaPickerPopover, META_PICKER_WIDTH } from "@/pages/KanbanBoard/utils/cardMetaPickers";

// Constants - All tabs
const ALL_TOP_TABS = [
  "Appointment Details",
  "Operation",
  "Husbandry",
  "Sales Order",
  "Comments",
  "Subtasks",
  "Notes",
  "Reports",
  "Document Library",
  "Activity Log",
];

const ALL_ENABLED_TABS = ["Appointment Details", "Operation", "Husbandry", "Sales Order", "Comments", "Subtasks", "Notes", "Reports", "Document Library", "Activity Log"];

const EXPORT_ONLY_TABS = ["Export Approval"];

const LINKS_TAB = "Links";

const withExportTabs = (tabs) => {
  const next = [...tabs];
  const appointmentIndex = next.indexOf("Appointment Details");
  if (appointmentIndex >= 0) {
    next.splice(appointmentIndex + 1, 0, ...EXPORT_ONLY_TABS);
  } else {
    next.push(...EXPORT_ONLY_TABS);
  }
  return next;
};

// Constants - Simplified tabs for kanban-board/{id} routes
const SIMPLIFIED_TOP_TABS = [
  "General",
  "Sales Order",
  "Invoice",
];

const SIMPLIFIED_ENABLED_TABS = ["General", "Invoice", "Sales Order"];

// Constants - DA module tabs (includes Operation and Husbandry)
const DA_TOP_TABS = [
  "General",
  "Operation",
  "Husbandry",
  "Sales Order",
  "Reports",
  "KPI",
  "Invoice",
  "Document Library",
  "Comments",
  "Subtasks",
  "Notes",
  "Activity Log",
];

const DA_ENABLED_TABS = ["General", "Operation", "Husbandry", "Sales Order", "Reports", "KPI", "Invoice", "Document Library", "Comments", "Subtasks", "Notes", "Activity Log"];

const DEFAULT_ACCENT_COLOR = "#2A00FF";
const EMPTY_CALL_DETAIL_STATE = { callId: "", detail: null, loading: false, error: "" };
const ADD_CARD_TOPBAR_DEFAULT_HEX = "#00368c";
/** GRO / custom pass task card modal — default header until user picks another in SedresColorPicker. */
const GRO_TASK_HEADER_DEFAULT_HEX = "#10b981";

/** GRO header color: a valid hex from the card / API, else the emerald default. */
const resolveGroHeaderHex = (...candidates) => {
  for (const value of candidates) {
    const s = String(value ?? "").trim();
    if (/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s)) return normalizeHexColor(s);
  }
  return GRO_TASK_HEADER_DEFAULT_HEX;
};

/** Map header CSS color (hex or rgb/rgba) to normalized hex for SedresColorPicker. */
const appearanceColorToPickerHex = (value, fallbackHex = ADD_CARD_TOPBAR_DEFAULT_HEX) => {
  if (value === undefined || value === null) return fallbackHex;
  const s = String(value).trim();
  if (!s) return fallbackHex;
  if (s.startsWith("#")) {
    return normalizeHexColor(s);
  }
  const rgbMatch = s.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (!rgbMatch) return fallbackHex;
  const clampByte = (n) => Math.min(255, Math.max(0, parseInt(String(n), 10) || 0));
  const hexByte = (n) => clampByte(n).toString(16).padStart(2, "0");
  const hex = `#${hexByte(rgbMatch[1])}${hexByte(rgbMatch[2])}${hexByte(rgbMatch[3])}`;
  return normalizeHexColor(hex);
};
const TOTAL_STEPS = 6;

const STEP_LABELS = [
  "Appointment Received",
  "Enroute",
  "Vessel Arrived",
  "Vessel Cleared",
  "Vessel Sailed / Awaiting Documents",
  "Ready to Finalize",
];

// Mapping between column titles and step labels (used for both directions)
const COLUMN_TO_STEP_MAP = {
  "Appointment Received": { stepNumber: 1, stepLabel: "Appointment Received" },
  "Enroute": { stepNumber: 2, stepLabel: "Enroute" },
  "Vessel Arrived": { stepNumber: 3, stepLabel: "Vessel Arrived" },
  "Vessel Cleared": { stepNumber: 4, stepLabel: "Vessel Cleared" },
  "Vessel Sailed": { stepNumber: 5, stepLabel: "Vessel Sailed / Awaiting Documents" },
  "Ready to Fianalize": { stepNumber: 6, stepLabel: "Ready to Finalize" }, // Note: typo in data.js
};

// Helper: get step labels from columns + columnOrder (e.g. from DAdata columnTitles).
// When columnOrder is provided, step labels = column titles in that order; else use STEP_LABELS.
const getStepLabelsFromColumns = (columns, columnOrder) => {
  if (!columnOrder || !columns || !Array.isArray(columnOrder)) return null;
  const labels = columnOrder.map((colId) => columns[colId]?.title).filter(Boolean);
  return labels.length > 0 ? labels : null;
};

// Trimmed + case-insensitive compare — sticker names and column titles are entered
// independently by admins, so "Ops completed" vs "Ops Completed " shouldn't fail to match.
const normalizeLabelForMatch = (value) => String(value ?? "").trim().toLowerCase();

const ZAMIL_MARINE_WORKFLOW_PATTERN = /zamil\s*marine/i;

// Helper function to map step label to column ID (column.id for moveCardToColumn)
const getColumnIdFromStepLabel = (stepLabel, columns, columnOrder) => {
  if (!columns) return null;
  const normalizedLabel = normalizeLabelForMatch(stepLabel);

  // When columnOrder is provided (e.g. from DAdata), resolve by title in order
  if (columnOrder && Array.isArray(columnOrder)) {
    const colId = columnOrder.find((id) => normalizeLabelForMatch(columns[id]?.title) === normalizedLabel);
    return colId ? columns[colId]?.id ?? colId : null;
  }

  // Fallback: legacy step-to-title map
  const stepToColumnMap = {
    "Appointment Received": "Appointment Received",
    "Enroute": "Enroute",
    "Vessel Arrived": "Vessel Arrived",
    "Vessel Cleared": "Vessel Cleared",
    "Vessel Sailed / Awaiting Documents": "Vessel Sailed",
    "Ready to Finalize": "Ready to Fianalize", // Note: typo in data.js
  };
  const columnTitle = stepToColumnMap[stepLabel];
  if (!columnTitle) return null;
  for (const colId in columns) {
    if (columns[colId].title === columnTitle) {
      return columns[colId]?.id ?? colId;
    }
  }
  return null;
};

// Sticker click means "this stage is done" — resolves to the column *after* the one
// matching the sticker's name in columnOrder, not the matching column itself (that's
// what getColumnIdFromStepLabel is for, used by the footer stepper's jump-to-step clicks).
const getNextColumnIdAfterStepLabel = (stepLabel, columns, columnOrder) => {
  if (!columns || !columnOrder || !Array.isArray(columnOrder)) return null;
  const normalizedLabel = normalizeLabelForMatch(stepLabel);
  const matchedIndex = columnOrder.findIndex((id) => normalizeLabelForMatch(columns[id]?.title) === normalizedLabel);
  if (matchedIndex === -1 || matchedIndex + 1 >= columnOrder.length) return null;
  const nextColId = columnOrder[matchedIndex + 1];
  return columns[nextColId]?.id ?? nextColId ?? null;
};

// "YYYY-MM-DD HH:mm:ss" — same format api/da endpoints already send/expect elsewhere
// (see formatApiDateTime/combineApiDateTime in DA.jsx).
const formatNowForApi = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
};

// Helper function to get step number from column title
const getStepNumberFromColumnTitle = (columnTitle, columns, columnOrder) => {
  if (columnOrder && columns && Array.isArray(columnOrder)) {
    const idx = columnOrder.findIndex((colId) => columns[colId]?.title === columnTitle);
    return idx >= 0 ? idx + 1 : null;
  }
  const mapping = COLUMN_TO_STEP_MAP[columnTitle];
  return mapping ? mapping.stepNumber : null;
};

// Helper function to get step number from column (resolves parent for sub-columns)
const getStepNumberFromColumnId = (columnId, columns, columnOrder) => {
  if (!columns || !columnId) return null;
  const colKey = Object.keys(columns).find((k) => columns[k]?.id === columnId);
  if (!colKey) return null;
  const col = columns[colKey];
  const keyForOrder = col.parentColumnId
    ? Object.keys(columns).find((k) => columns[k]?.id === col.parentColumnId) || colKey
    : colKey;
  if (columnOrder && Array.isArray(columnOrder)) {
    const idx = columnOrder.indexOf(keyForOrder);
    return idx >= 0 ? idx + 1 : null;
  }
  const colForTitle = keyForOrder !== colKey ? columns[keyForOrder] : col;
  return getStepNumberFromColumnTitle(colForTitle?.title, columns, columnOrder);
};

const contrastIconFg = (bg) => {
  if (!bg || typeof bg !== "string") return "#1a1a1a";
  let r;
  let g;
  let b;
  const trimmed = bg.trim();
  if (trimmed.startsWith("#")) {
    const h = trimmed.slice(1);
    const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
    if (full.length < 6) return "#1a1a1a";
    r = parseInt(full.slice(0, 2), 16);
    g = parseInt(full.slice(2, 4), 16);
    b = parseInt(full.slice(4, 6), 16);
  } else {
    const m = trimmed.match(/\d+/g);
    if (!m || m.length < 3) return "#1a1a1a";
    r = Number(m[0]);
    g = Number(m[1]);
    b = Number(m[2]);
  }
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#1a1a1a" : "#ffffff";
};

const resolveCardTypeIdFromCard = (card) => {
  const raw =
    card?.card_type_id ?? card?.cardTypeId ?? card?.raw?.card_type_id ?? card?.raw?.cardTypeId;
  return raw != null && String(raw).trim() !== "" ? String(raw).trim() : null;
};

const resolveCardTagIdFromCard = (card) => {
  const raw =
    card?.card_tag_id ??
    card?.cardTagId ??
    card?.tag_id ??
    card?.tagId ??
    card?.raw?.card_tag_id ??
    card?.raw?.tag_id;
  return raw != null && String(raw).trim() !== "" ? String(raw).trim() : null;
};

const resolveCardBlockerIdFromCard = (card) => {
  const raw =
    card?.card_blocker_id ??
    card?.cardBlockerId ??
    card?.blocker_id ??
    card?.raw?.card_blocker_id ??
    card?.raw?.cardBlockerId ??
    card?.raw?.blocker_id;
  return raw != null && String(raw).trim() !== "" ? String(raw).trim() : null;
};

const resolveCardStickerIdFromCard = (card) => {
  const raw =
    card?.card_sticker_id ??
    card?.cardStickerId ??
    card?.sticker_id ??
    card?.raw?.card_sticker_id ??
    card?.raw?.cardStickerId ??
    card?.raw?.sticker_id;
  return raw != null && String(raw).trim() !== "" ? String(raw).trim() : null;
};

const unwrapListFromApi = (data, arrayKeys) => {
  if (Array.isArray(data)) return data;
  for (const key of arrayKeys) {
    if (data?.status === "success" && Array.isArray(data[key])) return data[key];
    if (Array.isArray(data?.[key])) return data[key];
  }
  if (Array.isArray(data?.data)) return data.data;
  return [];
};

// Foreign keys that must never be mistaken for a picker row's own id.
const META_ROW_ID_EXCLUDE = new Set([
  "board_id",
  "card_id",
  "kanban_card_id",
  "created_by",
  "updated_by",
  "user_id",
  "owner_id",
  "workflow_id",
]);

const normalizeMetaPickerRow = (row, { idFields, nameField, defaultName }) => {
  const fields = Array.isArray(idFields) ? idFields : [idFields];
  let idRaw = fields.map((f) => row?.[f]).find((v) => v != null && String(v).trim() !== "");
  // Fallback: some board endpoints return the row id under an unexpected key
  // (e.g. `kanban_card_blocker_id`). Pick the first *_id field that isn't a
  // known foreign key so selecting the row still resolves an id.
  if ((idRaw == null || String(idRaw).trim() === "") && row && typeof row === "object") {
    const fallbackKey = Object.keys(row).find(
      (k) =>
        /_id$/i.test(k) &&
        !META_ROW_ID_EXCLUDE.has(k.toLowerCase()) &&
        row[k] != null &&
        String(row[k]).trim() !== ""
    );
    if (fallbackKey) idRaw = row[fallbackKey];
  }
  const hex = normalizeHexColor(row?.color_code || "#64748b");
  const rawIcon = row?.icon_name ?? row?.icon;
  const iconTrimmed = rawIcon != null ? String(rawIcon).trim() : "";
  return {
    id: idRaw != null ? String(idRaw).trim() : "",
    name: String(row?.[nameField] ?? row?.label ?? "").trim() || defaultName,
    color_code: hex,
    iconKey: iconTrimmed ? mapBackendIconNameToIconKey(iconTrimmed) : null,
  };
};

const normalizeBoardCardTypeRow = (row) =>
  normalizeMetaPickerRow(row, {
    idFields: ["card_type_id", "type_id"],
    nameField: "type_name",
    defaultName: "Unnamed type",
  });

const normalizeBoardCardTagRow = (row) =>
  normalizeMetaPickerRow(row, {
    idFields: ["tag_id", "card_tag_id"],
    nameField: "tag_name",
    defaultName: "Unnamed tag",
  });

const normalizeBoardCardBlockerRow = (row) =>
  normalizeMetaPickerRow(row, {
    idFields: ["card_blocker_id", "blocker_id", "id"],
    nameField: "blocker_name",
    defaultName: "Unnamed blocker",
  });

const normalizeBoardCardStickerRow = (row) =>
  normalizeMetaPickerRow(row, {
    idFields: ["card_sticker_id", "sticker_id", "id"],
    nameField: "sticker_name",
    defaultName: "Unnamed sticker",
  });

const mergeSelectionMeta = (prev, fromCard) => {
  if (!fromCard && !prev) return {};
  if (!fromCard) return prev || {};
  if (!prev) return fromCard;
  return {
    name: fromCard.name ?? prev.name,
    color_code: fromCard.color_code ?? prev.color_code,
    iconKey: fromCard.iconKey ?? prev.iconKey,
  };
};

const toDynamicIconKey = (raw) => {
  if (raw == null || String(raw).trim() === "") return null;
  return mapBackendIconNameToIconKey(String(raw).trim());
};

const resolveTopbarMetaFromCard = (card) => {
  const raw = card?.raw;
  return {
    type: {
      iconKey: toDynamicIconKey(
        card?.type_icon_name ?? raw?.type_icon_name ?? raw?.icon_name
      ),
      color_code:
        card?.type_color_code != null && String(card.type_color_code).trim() !== ""
          ? normalizeHexColor(card.type_color_code)
          : raw?.type_color_code != null && String(raw.type_color_code).trim() !== ""
            ? normalizeHexColor(raw.type_color_code)
            : raw?.color_code != null && String(raw.color_code).trim() !== ""
              ? normalizeHexColor(raw.color_code)
              : null,
      name: card?.type_name ?? raw?.type_name,
    },
    tag: {
      name: card?.tag_name ?? raw?.tag_name,
    },
    blocker: {
      iconKey: toDynamicIconKey(
        card?.blocker_icon_name ?? raw?.blocker_icon_name ?? raw?.icon_name
      ),
      color_code:
        card?.blocker_color_code != null && String(card.blocker_color_code).trim() !== ""
          ? normalizeHexColor(card.blocker_color_code)
          : raw?.blocker_color_code != null && String(raw.blocker_color_code).trim() !== ""
            ? normalizeHexColor(raw.blocker_color_code)
            : raw?.color_code != null && String(raw.color_code).trim() !== ""
              ? normalizeHexColor(raw.color_code)
              : null,
      name: card?.blocker_name ?? raw?.blocker_name,
    },
    sticker: {
      iconKey: toDynamicIconKey(
        card?.sticker_icon_name ?? raw?.sticker_icon_name ?? raw?.icon_name
      ),
      color_code:
        card?.sticker_color_code != null && String(card.sticker_color_code).trim() !== ""
          ? normalizeHexColor(card.sticker_color_code)
          : raw?.sticker_color_code != null && String(raw.sticker_color_code).trim() !== ""
            ? normalizeHexColor(raw.sticker_color_code)
            : raw?.color_code != null && String(raw.color_code).trim() !== ""
              ? normalizeHexColor(raw.color_code)
              : null,
      name: card?.sticker_name ?? raw?.sticker_name,
    },
  };
};

const selectionMetaFromPickerRow = (pickerKey, row) => {
  if (pickerKey === "tag") {
    return { name: row.name };
  }
  return {
    iconKey: row.iconKey,
    color_code: row.color_code,
    name: row.name,
  };
};

const BOARD_META_PICKERS = {
  type: {
    header: "Card type",
    emptyLabel: "types",
    showRowIcon: true,
    showTopbarDynamicIcon: true,
    resolveSelectedId: resolveCardTypeIdFromCard,
    listKeys: ["card_types"],
    normalizeRow: normalizeBoardCardTypeRow,
    fetchByBoard: (boardId) => kanbanBoardService.getCardTypesByBoard(boardId),
    updateCard: (cardId, itemId) =>
      kanbanBoardService.updateCardType({ card_id: cardId, card_type_id: itemId }),
    buildMeta: (row) => ({
      type_name: row.name,
      color_code: row.color_code,
      icon_name: row.iconKey,
    }),
    manageType: "card_type",
    loadError: "Could not load card types.",
    updateError: "Could not update card type.",
    successMsg: "Card type updated.",
    removeError: "Could not remove card type.",
    removeSuccessMsg: "Card type removed.",
  },
  tag: {
    header: "Card tag",
    emptyLabel: "tags",
    showRowIcon: true,
    showTopbarDynamicIcon: false,
    resolveSelectedId: resolveCardTagIdFromCard,
    listKeys: ["card_tags", "tags"],
    normalizeRow: normalizeBoardCardTagRow,
    fetchByBoard: (boardId) => kanbanBoardService.getCardTagsByBoard(boardId),
    updateCard: (cardId, itemId) =>
      kanbanBoardService.updateCardTag({ card_id: cardId, card_tag_id: itemId }),
    manageType: "card_tag",
    buildMeta: (row) => ({
      name: row.name,
      color_code: row.color_code,
      icon_name: row.iconKey,
    }),
    loadError: "Could not load card tags.",
    updateError: "Could not update card tag.",
    successMsg: "Card tag updated.",
    removeError: "Could not remove card tag.",
    removeSuccessMsg: "Card tag removed.",
  },
  blocker: {
    header: "Card blocker",
    emptyLabel: "blockers",
    showRowIcon: true,
    showTopbarDynamicIcon: true,
    resolveSelectedId: resolveCardBlockerIdFromCard,
    listKeys: ["card_blockers", "blockers", "kanban_card_blockers"],
    normalizeRow: normalizeBoardCardBlockerRow,
    fetchByBoard: (boardId) => kanbanBoardService.getCardBlockersByBoard(boardId),
    updateCard: (cardId, itemId) =>
      kanbanBoardService.updateCardBlocker({ card_id: cardId, card_blocker_id: itemId }),
    buildMeta: (row) => ({
      name: row.name,
      color_code: row.color_code,
      icon_name: row.iconKey,
    }),
    manageType: "card_blocker",
    loadError: "Could not load card blockers.",
    updateError: "Could not update card blocker.",
    successMsg: "Card blocker updated.",
    removeError: "Could not remove card blocker.",
    removeSuccessMsg: "Card blocker removed.",
  },
  sticker: {
    header: "Card sticker",
    emptyLabel: "stickers",
    showRowIcon: true,
    showTopbarDynamicIcon: true,
    resolveSelectedId: resolveCardStickerIdFromCard,
    listKeys: ["card_stickers", "stickers"],
    normalizeRow: normalizeBoardCardStickerRow,
    fetchByBoard: (boardId) => kanbanBoardService.getCardStickersByBoard(boardId),
    updateCard: (cardId, itemId) =>
      kanbanBoardService.updateCardSticker({ card_id: cardId, card_sticker_id: itemId }),
    buildMeta: (row) => ({
      name: row.name,
      color_code: row.color_code,
      icon_name: row.iconKey,
    }),
    manageType: "card_sticker",
    loadError: "Could not load card stickers.",
    updateError: "Could not update card sticker.",
    successMsg: "Card sticker updated.",
    removeError: "Could not remove card sticker.",
    removeSuccessMsg: "Card sticker removed.",
  },
};

// Sub-components
const TopBar = ({
  card,
  topbarColor,
  onClose,
  closeLoading = false,
  isAddMode = false,
  onColorChange,
  onTitleCommit,
  titleSaving = false,
  formValues,
  handleChange,
  boardId,
  onCardTypeChange,
  onCardTagChange,
  onCardBlockerChange,
  onCardStickerChange,
  onTemplateChange,
  onRevealForm,
  onHideForm,
  showTemplateHint = false,
}) => {
  const [allTemplates, setAllTemplates] = useState(null);
  const isLoadingAllTemplates = useFormTemplateReducer((s) => s.isLoadingAllTemplates);
  const getTemplatesByPort = useFormTemplateReducer((s) => s.getTemplatesByPort);
  const boardPorts = useWorkSpaceReducer((s) => s.boardPorts);

  const effectiveCard = useMemo(
    () => (isAddMode ? { ...card, ...formValues } : card),
    [isAddMode, card, formValues]
  );

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isColorPickerOpen, setIsColorPickerOpen] = useState(false);
  const [pickerFloaterStyle, setPickerFloaterStyle] = useState({});
  const [openPicker, setOpenPicker] = useState(null);
  const [metaPickerFloaterStyle, setMetaPickerFloaterStyle] = useState({});
  const [pickerLists, setPickerLists] = useState({ type: [], tag: [], blocker: [], sticker: [] });
  const [pickerLoading, setPickerLoading] = useState({
    type: false,
    tag: false,
    blocker: false,
    sticker: false,
  });
  const [metaSaving, setMetaSaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => ({
    type: resolveCardTypeIdFromCard(effectiveCard),
    tag: resolveCardTagIdFromCard(effectiveCard),
    blocker: resolveCardBlockerIdFromCard(effectiveCard),
    sticker: resolveCardStickerIdFromCard(effectiveCard),
  }));
  const [selectedMeta, setSelectedMeta] = useState(() => resolveTopbarMetaFromCard(effectiveCard));
  const colorPickerTriggerRef = useRef(null);
  const pickerFloaterWrapRef = useRef(null);
  const metaPickerTriggerRefs = useRef({
    type: null,
    tag: null,
    blocker: null,
    sticker: null,
    template: null,
  });
  const metaPickerFloaterWrapRef = useRef(null);
  const metaPickerFetchRef = useRef({ type: 0, tag: 0, blocker: 0, sticker: 0 });
  const skipTitleCommitRef = useRef(false);
  const titleInputRef = useRef(null);

  const cardId = card?.code || card?.id || "";
  const cardTitle = card?.title || "";

  const metaPickerOnChange = useMemo(
    () => ({
      type: onCardTypeChange,
      tag: onCardTagChange,
      blocker: onCardBlockerChange,
      sticker: onCardStickerChange,
    }),
    [onCardTypeChange, onCardTagChange, onCardBlockerChange, onCardStickerChange]
  );

  const resolvedBoardId = useMemo(() => {
    if (boardId != null && String(boardId).trim() !== "") {
      return String(boardId).trim();
    }
    const fromCard =
      card?.board_id ?? card?.boardId ?? card?.raw?.board_id ?? card?.raw?.boardId;
    return fromCard != null && String(fromCard).trim() !== "" ? String(fromCard).trim() : null;
  }, [boardId, card]);

  useEffect(() => {
    const source = effectiveCard;
    setSelectedIds({
      type: resolveCardTypeIdFromCard(source),
      tag: resolveCardTagIdFromCard(source),
      blocker: resolveCardBlockerIdFromCard(source),
      sticker: resolveCardStickerIdFromCard(source),
    });
    setSelectedMeta((prev) => {
      const fromCard = resolveTopbarMetaFromCard(source);
      return {
        type: mergeSelectionMeta(prev?.type, fromCard.type),
        tag: { name: fromCard.tag?.name ?? prev?.tag?.name },
        blocker: mergeSelectionMeta(prev?.blocker, fromCard.blocker),
        sticker: mergeSelectionMeta(prev?.sticker, fromCard.sticker),
      };
    });
  }, [
    effectiveCard,
    isAddMode,
    formValues?.card_type_id,
    formValues?.type_name,
    formValues?.type_color_code,
    formValues?.type_icon_name,
    formValues?.card_tag_id,
    formValues?.tag_name,
    formValues?.card_blocker_id,
    formValues?.blocker_name,
    formValues?.blocker_color_code,
    formValues?.blocker_icon_name,
    formValues?.card_sticker_id,
    formValues?.sticker_name,
    formValues?.sticker_color_code,
    formValues?.sticker_icon_name,
  ]);

  useEffect(() => {
    setSelectedMeta((prev) => {
      let next = prev;
      let changed = false;
      for (const pickerKey of ["type", "blocker", "sticker"]) {
        const id = selectedIds[pickerKey];
        if (!id) continue;
        const row = pickerLists[pickerKey]?.find((r) => r.id === id);
        if (!row) continue;
        const rowMeta = selectionMetaFromPickerRow(pickerKey, row);
        if (
          rowMeta.iconKey !== prev[pickerKey]?.iconKey ||
          rowMeta.color_code !== prev[pickerKey]?.color_code ||
          rowMeta.name !== prev[pickerKey]?.name
        ) {
          next = { ...next, [pickerKey]: rowMeta };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [pickerLists, selectedIds]);

  const fetchPickerList = useCallback(
    async (pickerKey) => {
      const config = BOARD_META_PICKERS[pickerKey];
      if (!config) return;
      if (!resolvedBoardId) {
        setPickerLists((prev) => ({ ...prev, [pickerKey]: [] }));
        return;
      }
      const fetchId = ++metaPickerFetchRef.current[pickerKey];
      setPickerLoading((prev) => ({ ...prev, [pickerKey]: true }));
      try {
        const res = await config.fetchByBoard(resolvedBoardId);
        if (fetchId !== metaPickerFetchRef.current[pickerKey]) return;
        const body = res?.data;
        if (body && typeof body === "object" && body.status === "error") {
          const msg =
            typeof body.message === "string" && body.message.trim()
              ? body.message
              : config.loadError;
          throw new Error(msg);
        }
        const list = unwrapListFromApi(body, config.listKeys).map(config.normalizeRow);
        setPickerLists((prev) => ({ ...prev, [pickerKey]: list }));
      } catch (err) {
        if (fetchId !== metaPickerFetchRef.current[pickerKey]) return;
        setPickerLists((prev) => ({ ...prev, [pickerKey]: [] }));
        const msg =
          err?.response?.data?.message ||
          err?.response?.data?.error ||
          err?.message ||
          config.loadError;
        notify(typeof msg === "string" ? msg : config.loadError, "error");
      } finally {
        if (fetchId === metaPickerFetchRef.current[pickerKey]) {
          setPickerLoading((prev) => ({ ...prev, [pickerKey]: false }));
        }
      }
    },
    [resolvedBoardId]
  );

  // A card type preselected without the picker (e.g. from the template's first_tab) needs the
  // board's type list to resolve its name / icon; fetch it once per id.
  const autoResolvedTypeIdRef = useRef(null);
  useEffect(() => {
    const typeId = selectedIds.type;
    if (!isAddMode || !typeId || autoResolvedTypeIdRef.current === typeId) return;
    if (pickerLists.type.some((row) => row.id === typeId)) return;
    autoResolvedTypeIdRef.current = typeId;
    fetchPickerList("type");
  }, [isAddMode, selectedIds.type, pickerLists.type, fetchPickerList]);

  useLayoutEffect(() => {
    if (!isEditingTitle) return;
    titleInputRef.current?.focus();
    titleInputRef.current?.select();
  }, [isEditingTitle]);

  useLayoutEffect(() => {
    if (!isColorPickerOpen) return;
    const anchor = colorPickerTriggerRef.current;
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const width = 308;
    const left = Math.max(16, Math.min(r.right - width, window.innerWidth - width - 16));
    const top = Math.min(r.bottom + 8, window.innerHeight - 16);
    setPickerFloaterStyle({
      position: "fixed",
      top,
      left,
      zIndex: 13040,
    });
  }, [isColorPickerOpen]);

  useLayoutEffect(() => {
    if (!openPicker) return;
    const anchor = metaPickerTriggerRefs.current[openPicker];
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const width = openPicker === "template" ? TEMPLATE_PICKER_WIDTH : META_PICKER_WIDTH;
    const left = Math.max(16, Math.min(r.right - width, window.innerWidth - width - 16));
    const top = Math.min(r.bottom + 8, window.innerHeight - 16);
    setMetaPickerFloaterStyle({
      position: "fixed",
      top,
      left,
      zIndex: 13040,
    });
  }, [openPicker]);

  useEffect(() => {
    if (!isColorPickerOpen && !openPicker) return;
    const onMouseDown = (event) => {
      if (colorPickerTriggerRef.current?.contains(event.target)) return;
      if (pickerFloaterWrapRef.current?.contains(event.target)) return;
      if (metaPickerFloaterWrapRef.current?.contains(event.target)) return;
      for (const key of Object.keys(metaPickerTriggerRefs.current)) {
        if (metaPickerTriggerRefs.current[key]?.contains(event.target)) return;
      }
      setIsColorPickerOpen(false);
      setOpenPicker(null);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [isColorPickerOpen, openPicker]);

  const handleToggleColorPicker = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setOpenPicker(null);
    setIsColorPickerOpen((open) => !open);
  };

  const handleToggleMetaPicker = (pickerKey) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsColorPickerOpen(false);
    setOpenPicker((current) => {
      const next = current === pickerKey ? null : pickerKey;
      if (next) {
        fetchPickerList(next);
      }
      return next;
    });
  };

  // Port used to scope form_template/all_templates: the card/form's own port first, then the
  // board's port (captured from get_full_board into WorkSpaceReducer.boardPorts).
  const templatePortId = useMemo(() => {
    const fromCard = [
      formValues?.port_id,
      formValues?.port,
      card?.port_id,
      card?.portId,
      card?.raw?.port_id,
    ].find((v) => v != null && String(v).trim() !== "");
    if (fromCard != null) return String(fromCard).trim();
    return resolvedBoardId ? boardPorts?.[resolvedBoardId] ?? null : null;
  }, [formValues?.port_id, formValues?.port, card, resolvedBoardId, boardPorts]);

  const templateFetchRef = useRef(0);
  const fetchTemplatesForPort = useCallback(async () => {
    const fetchId = ++templateFetchRef.current;
    const list = await getTemplatesByPort(templatePortId, resolvedBoardId);
    if (fetchId !== templateFetchRef.current || list === null) return;
    setAllTemplates(list);
  }, [getTemplatesByPort, templatePortId, resolvedBoardId]);

  const templateItems = useMemo(
    () =>
      (allTemplates ?? []).map((tpl) => ({
        id: String(tpl.template_id),
        name: tpl.template_name,
      })),
    [allTemplates]
  );
  const selectedTemplateId =
    formValues?.template_id != null && formValues.template_id !== ""
      ? String(formValues.template_id)
      : null;

  const handleToggleTemplatePicker = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsColorPickerOpen(false);
    const isOpening = openPicker !== "template";
    setOpenPicker(isOpening ? "template" : null);
    // Refetch on every open so newly created/edited templates (and port changes) show up immediately.
    if (isOpening) {
      fetchTemplatesForPort();
    }
  };

  // Coachmark steps aside while the picker is open so it never overlaps the popover.
  const isTemplateHintVisible = isAddMode && showTemplateHint && openPicker !== "template";

  const handleSelectTemplate = (row) => {
    onTemplateChange?.(row.id, row.name);
    onRevealForm?.();
    setOpenPicker(null);
  };

  const handleRemoveTemplate = () => {
    onTemplateChange?.(null, "");
    onHideForm?.();
    setOpenPicker(null);
  };

  const handleRevealForm = () => {
    onRevealForm?.();
    setOpenPicker(null);
  };

  const handleSelectMetaItem = async (pickerKey, row) => {
    if (metaSaving) return;
    const config = BOARD_META_PICKERS[pickerKey];
    if (!config || !row?.id) return;

    const itemIdStr = String(row.id).trim();
    if (selectedIds[pickerKey] === itemIdStr) {
      setOpenPicker(null);
      return;
    }

    const meta = config.buildMeta(row);
    const rowMeta = selectionMetaFromPickerRow(pickerKey, row);

    if (isAddMode) {
      setSelectedIds((prev) => ({ ...prev, [pickerKey]: itemIdStr }));
      setSelectedMeta((prev) => ({ ...prev, [pickerKey]: rowMeta }));
      metaPickerOnChange[pickerKey]?.(itemIdStr, meta);
      setOpenPicker(null);
      return;
    }

    const cardIdRaw = card?.id ?? card?.card_id;
    if (cardIdRaw == null || String(cardIdRaw).trim() === "") {
      notify(`Cannot update card ${config.emptyLabel.slice(0, -1)}: missing card id.`, "error");
      return;
    }

    const cardIdStr = String(cardIdRaw).trim();
    setMetaSaving(true);
    try {
      const res = await config.updateCard(cardIdStr, itemIdStr);
      const body = res?.data;
      if (body && typeof body === "object" && body.status === "error") {
        const msg =
          typeof body.message === "string" && body.message.trim()
            ? body.message
            : config.updateError;
        throw new Error(msg);
      }

      setSelectedIds((prev) => ({ ...prev, [pickerKey]: itemIdStr }));
      setSelectedMeta((prev) => ({
        ...prev,
        [pickerKey]: rowMeta,
      }));
      metaPickerOnChange[pickerKey]?.(itemIdStr, meta);
      notify(config.successMsg, "success");
      setOpenPicker(null);
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        config.updateError;
      notify(typeof msg === "string" ? msg : config.updateError, "error");
    } finally {
      setMetaSaving(false);
    }
  };

  const handleRemoveMetaItem = async (pickerKey) => {
    if (metaSaving) return;
    const config = BOARD_META_PICKERS[pickerKey];
    if (!config || !selectedIds[pickerKey]) return;

    if (isAddMode) {
      setSelectedIds((prev) => ({ ...prev, [pickerKey]: null }));
      setSelectedMeta((prev) => ({ ...prev, [pickerKey]: {} }));
      metaPickerOnChange[pickerKey]?.(null, {});
      setOpenPicker(null);
      return;
    }

    const cardIdRaw = card?.id ?? card?.card_id;
    if (cardIdRaw == null || String(cardIdRaw).trim() === "") {
      notify(`Cannot remove card ${config.emptyLabel.slice(0, -1)}: missing card id.`, "error");
      return;
    }

    const cardIdStr = String(cardIdRaw).trim();
    setMetaSaving(true);
    try {
      const res = await kanbanBoardService.removeCardManagementItem({
        card_id: cardIdStr,
        manage_type: config.manageType,
      });
      const body = res?.data;
      if (body && typeof body === "object" && body.status === "error") {
        const msg =
          typeof body.message === "string" && body.message.trim()
            ? body.message
            : config.removeError;
        throw new Error(msg);
      }

      setSelectedIds((prev) => ({ ...prev, [pickerKey]: null }));
      setSelectedMeta((prev) => ({ ...prev, [pickerKey]: {} }));
      metaPickerOnChange[pickerKey]?.(null, {});
      notify(config.removeSuccessMsg, "success");
      setOpenPicker(null);
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        config.removeError;
      notify(typeof msg === "string" ? msg : config.removeError, "error");
    } finally {
      setMetaSaving(false);
    }
  };

  const handleTitleChange = (e) => {
    if (handleChange) {
      handleChange("cardTitle")(e);
    }
  };

  const handleStartEditTitle = () => {
    setIsEditingTitle(true);
  };

  const commitTitleEdit = (rawValue) => {
    setIsEditingTitle(false);
    onTitleCommit?.(rawValue ?? formValues?.cardTitle ?? cardTitle);
  };

  const handleTitleBlur = (e) => {
    if (skipTitleCommitRef.current) {
      skipTitleCommitRef.current = false;
      setIsEditingTitle(false);
      return;
    }
    commitTitleEdit(e.target.value);
  };

  const handleTitleSaveClick = (e) => {
    e.preventDefault();
    commitTitleEdit();
  };

  const handleTitleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.target.blur();
    } else if (e.key === "Escape") {
      skipTitleCommitRef.current = true;
      if (handleChange) {
        handleChange("cardTitle")(cardTitle);
      }
      e.target.blur();
    }
  };

  const handleApplySedresColor = (hex) => {
    const next = normalizeHexColor(hex);
    if (onColorChange) {
      onColorChange(next);
    }
    setIsColorPickerOpen(false);
  };

  const handleCancelSedresColor = () => {
    setIsColorPickerOpen(false);
  };

  const TOPBAR_ICON_SIZE = 20;
  const openPickerConfig = openPicker ? BOARD_META_PICKERS[openPicker] : null;

  const renderMetaPickerButton = (pickerKey, DefaultIcon, title) => {
    const config = BOARD_META_PICKERS[pickerKey];
    const meta = selectedMeta[pickerKey];
    const hasSelection = Boolean(selectedIds[pickerKey]);
    const useDynamicTopbarIcon =
      config?.showTopbarDynamicIcon && hasSelection && meta?.iconKey;
    const dynamicSwatchColor = meta?.color_code || "#64748b";

    const buttonLabel = hasSelection && meta?.name ? `${title}: ${meta.name}` : title;

    return (
      <button
        key={pickerKey}
        ref={(el) => {
          metaPickerTriggerRefs.current[pickerKey] = el;
        }}
        type="button"
        className={`topbar-icon-btn${useDynamicTopbarIcon ? " topbar-icon-btn--dynamic" : ""}`}
        onClick={handleToggleMetaPicker(pickerKey)}
        title={buttonLabel}
        aria-label={buttonLabel}
        aria-expanded={openPicker === pickerKey}
        aria-haspopup="listbox"
      >
        {useDynamicTopbarIcon ? (
          <span
            className="topbar-icon-btn-dynamic-swatch"
            style={{ backgroundColor: dynamicSwatchColor }}
            aria-hidden
          >
            <DynamicIcon
              iconKey={meta.iconKey}
              size={18}
              color={contrastIconFg(dynamicSwatchColor)}
            />
          </span>
        ) : (
          <DefaultIcon size={TOPBAR_ICON_SIZE} aria-hidden />
        )}
      </button>
    );
  };

  return (
    <div className="cardform-topbar" style={{ backgroundColor: topbarColor, "--card-tone": topbarColor }}>
      <div>
        {!isAddMode && <span className="cardform-id">ID : {cardId}</span>}
        {isAddMode ? (
          <input
            type="text"
            className="cardform-title-input"
            placeholder="Enter card title"
            value={formValues?.cardTitle || ""}
            onChange={handleTitleChange}
            autoFocus
          />
        ) : isEditingTitle ? (
          <div className="cardform-title-edit-wrap">
            <input
              ref={titleInputRef}
              type="text"
              className="cardform-title-input cardform-title-input--view"
              placeholder="Enter card title"
              value={formValues?.cardTitle ?? cardTitle}
              onChange={handleTitleChange}
              onBlur={handleTitleBlur}
              onKeyDown={handleTitleKeyDown}
              disabled={titleSaving}
              aria-label="Card title"
            />
            <button
              type="button"
              className="cardform-title-save-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleTitleSaveClick}
              disabled={titleSaving}
              aria-label="Save title"
              title="Save title"
            >
              <Check size={16} />
            </button>
          </div>
        ) : (
          <div className="cardform-title-display">
            <span className="cardform-title">{cardTitle || "Untitled"}</span>
            <button
              type="button"
              className="cardform-title-edit-btn"
              onClick={handleStartEditTitle}
              aria-label="Edit title"
              title="Edit title"
            >
              <Pencil size={14} />
            </button>
          </div>
        )}
      </div>
      <div className="cardform-topbar-right">
        {/* Deep-link entry points (e.g. CeoApproval) have no board context, so
            these board-scoped pickers would only ever show "Board id is
            missing" — hide them entirely rather than display broken controls
            the viewer isn't there to use anyway. */}
        {resolvedBoardId ? renderMetaPickerButton("tag", Tag, "Tag") : null}
        {resolvedBoardId ? renderMetaPickerButton("type", Layers3, "Type") : null}
        {openPicker &&
          openPickerConfig &&
          typeof document !== "undefined" &&
          createPortal(
            <CardMetaPickerPopover
              header={openPickerConfig.header}
              floaterStyle={metaPickerFloaterStyle}
              wrapRef={metaPickerFloaterWrapRef}
              loading={pickerLoading[openPicker]}
              items={pickerLists[openPicker] ?? []}
              selectedId={selectedIds[openPicker]}
              saving={metaSaving}
              emptyLabel={openPickerConfig.emptyLabel}
              hasBoardId={Boolean(resolvedBoardId)}
              showRowIcon={openPickerConfig.showRowIcon !== false}
              onSelect={(row) => handleSelectMetaItem(openPicker, row)}
              hasSelection={Boolean(selectedIds[openPicker])}
              removeLabel={`Remove ${openPickerConfig.emptyLabel.slice(0, -1)}`}
              onRemove={() => handleRemoveMetaItem(openPicker)}
            />,
            document.body
          )}
        {resolvedBoardId ? renderMetaPickerButton("blocker", AlertTriangle, "Blocker") : null}
        {resolvedBoardId ? renderMetaPickerButton("sticker", Sticker, "Sticker") : null}
        <div className="topbar-color-picker-wrapper">
          <button
            ref={colorPickerTriggerRef}
            type="button"
            className="topbar-color-picker-label"
            onClick={handleToggleColorPicker}
            title="Change header color"
            aria-label="Color Picker"
            aria-expanded={isColorPickerOpen}
          >
            <img src={ColorPickerIcon} alt="Color Picker" className="topbar-color-picker-icon" />
          </button>
          {isColorPickerOpen &&
            typeof document !== "undefined" &&
            createPortal(
              <div ref={pickerFloaterWrapRef} style={pickerFloaterStyle}>
                <SedresColorPicker
                  ariaLabel="Pick card header color"
                  initialHex={appearanceColorToPickerHex(topbarColor)}
                  className="kanban-dashboard-color-picker-popover--floating"
                  onApply={handleApplySedresColor}
                  onCancel={handleCancelSedresColor}
                />
              </div>,
              document.body
            )}
        </div>
        {isAddMode && (
          <span className="cardform-template-anchor">
            <button
              ref={(el) => {
                metaPickerTriggerRefs.current.template = el;
              }}
              type="button"
              className={`topbar-icon-btn${isTemplateHintVisible ? " topbar-icon-btn--hint" : ""}`}
              onClick={handleToggleTemplatePicker}
              title={formValues?.template_name ? `Template: ${formValues.template_name}` : "Template"}
              aria-label="Select template"
              aria-expanded={openPicker === "template"}
              aria-haspopup="listbox"
            >
              <LayoutTemplate size={TOPBAR_ICON_SIZE} aria-hidden />
            </button>
            {isTemplateHintVisible && (
              <div className="template-coachmark">
                <svg className="template-coachmark__arrow" viewBox="0 0 100 80" aria-hidden>
                  <path className="template-coachmark__path" d="M10 74 C 40 76, 80 58, 82 12" />
                  <path className="template-coachmark__head" d="M72 22 L82 8 L91 23" />
                </svg>
                <button type="button" className="template-coachmark__bubble" onClick={handleToggleTemplatePicker}>
                  <span className="template-coachmark__title">Start by selecting a template</span>
                  <span className="template-coachmark__text">
                    Click the template icon to load the form for this card.
                  </span>
                </button>
              </div>
            )}
          </span>
        )}
        {openPicker === "template" &&
          typeof document !== "undefined" &&
          createPortal(
            <TemplatePickerPopover
              floaterStyle={metaPickerFloaterStyle}
              wrapRef={metaPickerFloaterWrapRef}
              loading={isLoadingAllTemplates}
              items={templateItems}
              selectedId={selectedTemplateId}
              onSelect={handleSelectTemplate}
              onRemove={handleRemoveTemplate}
              onReveal={handleRevealForm}
            />,
            document.body
          )}
        <button
          className={`cardform-close-btn${closeLoading ? " cardform-close-btn--loading" : ""}`}
          onClick={onClose}
          type="button"
          aria-label="Close"
          disabled={closeLoading}
          aria-busy={closeLoading}
        >
          {closeLoading ? (
            <span
              className="spinner-border spinner-border-sm cardform-close-btn__spinner"
              role="status"
              aria-hidden="true"
            />
          ) : (
            "✕"
          )}
        </button>
      </div>
    </div>
  );
};

TopBar.propTypes = {
  card: PropTypes.object,
  topbarColor: PropTypes.string.isRequired,
  onClose: PropTypes.func.isRequired,
  closeLoading: PropTypes.bool,
  onTemplateChange: PropTypes.func,
  onRevealForm: PropTypes.func,
  onHideForm: PropTypes.func,
  showTemplateHint: PropTypes.bool,
  isAddMode: PropTypes.bool,
  onColorChange: PropTypes.func,
  onTitleCommit: PropTypes.func,
  titleSaving: PropTypes.bool,
  formValues: PropTypes.object,
  handleChange: PropTypes.func,
  boardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onCardTypeChange: PropTypes.func,
  onCardTagChange: PropTypes.func,
  onCardBlockerChange: PropTypes.func,
  onCardStickerChange: PropTypes.func,
};

const TopTabs = ({ tabs, activeTab, onTabChange, enabledTabs, tabLabels = {} }) => {
  return (
    <div className="cardform-tabs">
      {tabs.map((tab) => {
        const isEnabled = enabledTabs.includes(tab);
        return (
          <NavTabButton
            key={tab}
            className={`tab ${!isEnabled ? "disabled" : ""}`}
            active={tab === activeTab}
            locked={isEnabled && tab === activeTab}
            onClick={() => onTabChange(tab)}
            disabled={!isEnabled}
          >
            {tabLabels[tab] || tab}
          </NavTabButton>
        );
      })}
    </div>
  );
};

TopTabs.propTypes = {
  tabs: PropTypes.arrayOf(PropTypes.string).isRequired,
  activeTab: PropTypes.string.isRequired,
  onTabChange: PropTypes.func.isRequired,
  enabledTabs: PropTypes.arrayOf(PropTypes.string).isRequired,
  tabLabels: PropTypes.objectOf(PropTypes.string),
};


const StepsProgress = ({ totalSteps = TOTAL_STEPS, activeStep = 2, completedSteps = 1, stepLabels = STEP_LABELS, onStepClick, currentStep }) => {
  // Use green colors for all progress bars (ignoring accentColor)
  const GREEN_COMPLETED = "#16a34a"; // Green for completed/active steps
  const GREEN_INACTIVE = "#cbd5e1"; // Neutral slate for upcoming steps
  const LABEL_INACTIVE = "#94a3b8";

  // Use currentStep as the actual current step (from card's column), fallback to activeStep
  const actualCurrentStep = currentStep !== null && currentStep !== undefined ? currentStep : activeStep;

  return (
    <div className="cardform-steps-wrapper">
      {Array.from({ length: totalSteps }, (_, index) => {
        const stepNumber = index + 1;
        const isCompleted = stepNumber <= completedSteps;
        const isCurrentStep = stepNumber === actualCurrentStep;
        // Treat current step as completed for styling
        const isStepCompletedOrCurrent = isCompleted || isCurrentStep;
        const stepClass = `${isStepCompletedOrCurrent ? "completed" : ""}${isCurrentStep ? " is-current" : ""}`;

        // Check if next step is also completed or current (for line styling)
        const nextStepNumber = stepNumber + 1;
        const isNextStepCompleted = nextStepNumber <= completedSteps;
        const isNextStepCurrent = nextStepNumber === actualCurrentStep;
        const isNextStepCompletedOrCurrent = isNextStepCompleted || isNextStepCurrent;
        const lineClass = isStepCompletedOrCurrent && isNextStepCompletedOrCurrent ? "completed-line" : "";

        // Determine if this step is clickable (any step, other than the current step itself)
        const isClickable = onStepClick && currentStep !== null && stepNumber !== currentStep;
        const isDisabled = false;

        // Always use green colors
        const circleStyle = isStepCompletedOrCurrent
          ? {
            background: GREEN_COMPLETED,
            color: "#ffffff",
            borderColor: GREEN_COMPLETED,
          }
          : {
            borderColor: GREEN_INACTIVE,
            color: GREEN_INACTIVE,
          };

        const lineStyle = isStepCompletedOrCurrent && isNextStepCompletedOrCurrent
          ? { background: GREEN_COMPLETED }
          : { background: GREEN_INACTIVE };

        const labelStyle = isCurrentStep
          ? { color: GREEN_COMPLETED }
          : isStepCompletedOrCurrent
            ? { color: "#15803d" }
            : { color: LABEL_INACTIVE };
        const showCheck = isStepCompletedOrCurrent && !isCurrentStep;

        const stepLabel = stepLabels[index] || `Step ${stepNumber}`;
        const handleStepClick = () => {
          if (onStepClick && isClickable) {
            onStepClick(stepLabel, stepNumber);
          }
        };

        return (
          <div
            key={stepNumber}
            className={`step-item ${stepClass} ${isClickable ? 'clickable' : ''} ${isDisabled ? 'disabled' : ''}`}
            onClick={handleStepClick}
            style={isClickable ? { cursor: 'pointer' } : isDisabled ? { cursor: 'not-allowed', opacity: 0.5 } : {}}
          >
            <div className="step-content">
              <div className="step-circle" style={circleStyle}>
                {showCheck ? <Check size={15} strokeWidth={3} aria-hidden /> : stepNumber}
              </div>
              {index < totalSteps - 1 && (
                <span className={`step-line ${lineClass}`} style={lineStyle}></span>
              )}
            </div>
            <div className="step-label" style={labelStyle}>
              {stepLabel}
              {isCurrentStep ? <span className="step-current-tag">Current</span> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
};

StepsProgress.propTypes = {
  totalSteps: PropTypes.number,
  activeStep: PropTypes.number,
  completedSteps: PropTypes.number,
  accentColor: PropTypes.string,
  stepLabels: PropTypes.arrayOf(PropTypes.string),
  onStepClick: PropTypes.func,
  currentStep: PropTypes.number,
};

const CardFormFooter = ({ accentColor, activeStep = 2, completedSteps = 1, activeTab, onStepClick, currentStep, isSimplifiedMode = false, isDriverMode = false, isGROMode = false, stepLabels = STEP_LABELS, totalSteps = TOTAL_STEPS }) => {
  const hideStepsForTab =
    activeTab === "Appointment Details" ||
    activeTab === "Export Approval";
  const showSteps =
    isGROMode ||
    isDriverMode ||
    (!isSimplifiedMode && !hideStepsForTab) ||
    (isSimplifiedMode && activeTab !== "General");
  return (
    <div className="cardform-footer">
      {showSteps && (
        <StepsProgress
          totalSteps={totalSteps}
          activeStep={activeStep}
          completedSteps={completedSteps}
          accentColor={accentColor}
          stepLabels={stepLabels}
          onStepClick={onStepClick}
          currentStep={currentStep}
        />
      )}
    </div>
  );
};

CardFormFooter.propTypes = {
  accentColor: PropTypes.string.isRequired,
  onUpdate: PropTypes.func.isRequired,
  activeStep: PropTypes.number,
  completedSteps: PropTypes.number,
  activeTab: PropTypes.string,
  onStepClick: PropTypes.func,
  currentStep: PropTypes.number,
  isSimplifiedMode: PropTypes.bool,
  isDriverMode: PropTypes.bool,
  isGROMode: PropTypes.bool,
  stepLabels: PropTypes.arrayOf(PropTypes.string),
  totalSteps: PropTypes.number,
};

// Stable random index (0 or 1) from row id for Status label
const getStatusIndex = (row) => {
  const id = String(row?.id ?? row?.crewName ?? Math.random());
  const hash = id.split("").reduce((a, c) => ((a << 5) - a) + c.charCodeAt(0), 0);
  return Math.abs(hash) % 2;
};

// Dummy PickUp/DropOff values corresponding to status (Pickup vs Drop off)
const DUMMY_PICKUP = [
  { date: "15 Jul 2026", time: "09:00", location: "Port Terminal A" },
  { date: "14 Jul 2026", time: "08:30", location: "Airport Arrival Hall" },
  { date: "16 Jul 2026", time: "10:15", location: "Marina Bay Pier" },
];
const DUMMY_DROPOFF = [
  { date: "15 Jul 2026", time: "14:30", location: "Vessel MV Indian Ocean" },
  { date: "14 Jul 2026", time: "16:00", location: "Port Terminal B" },
  { date: "16 Jul 2026", time: "11:45", location: "Harbor Gate 2" },
];
const getDummyPickup = (row) => {
  const id = String(row?.id ?? row?.crewName ?? "");
  const i = Math.abs(id.split("").reduce((a, c) => ((a << 5) - a) + c.charCodeAt(0), 0)) % DUMMY_PICKUP.length;
  return DUMMY_PICKUP[i];
};
const getDummyDropoff = (row) => {
  const id = String(row?.id ?? row?.crewName ?? "");
  const i = Math.abs(id.split("").reduce((a, c) => ((a << 5) - a) + c.charCodeAt(0), 0)) % DUMMY_DROPOFF.length;
  return DUMMY_DROPOFF[i];
};

// Dummy Check In / Check Out date and time for Hotel (corresponding to CheckIn vs CheckOut status)
const DUMMY_CHECK_IN = [
  { date: "14 Jul 2026", time: "14:00" },
  { date: "15 Jul 2026", time: "15:30" },
  { date: "16 Jul 2026", time: "10:00" },
];
const DUMMY_CHECK_OUT = [
  { date: "17 Jul 2026", time: "11:00" },
  { date: "18 Jul 2026", time: "09:30" },
  { date: "19 Jul 2026", time: "12:00" },
];
const getDummyCheckIn = (row) => {
  const id = String(row?.id ?? row?.crewName ?? "");
  const i = Math.abs(id.split("").reduce((a, c) => ((a << 5) - a) + c.charCodeAt(0), 0)) % DUMMY_CHECK_IN.length;
  return DUMMY_CHECK_IN[i];
};
const getDummyCheckOut = (row) => {
  const id = String(row?.id ?? row?.crewName ?? "");
  const i = Math.abs(id.split("").reduce((a, c) => ((a << 5) - a) + c.charCodeAt(0), 0)) % DUMMY_CHECK_OUT.length;
  return DUMMY_CHECK_OUT[i];
};

// Driver Board card view: 4 counters + crew table
// variant: "driver" => Status = Pickup (green) / Drop off (orange) | "hotel" => Status = CheckIn (green) / CheckOut (orange)
const DriverCardView = ({ card, variant = "driver" }) => {
  const owner = card?.user ?? "—";
  const callType = card?.typeOfCall ?? "—";
  const vesselName = card?.vesselName ?? "—";
  const vesselType = card?.vesselType ?? "—";
  const crew = Array.isArray(card?.crew) ? card.crew : [];

  const isHotel = variant === "hotel";
  const statusOptions = isHotel ? ["CheckIn", "CheckOut"] : ["Pickup", "Drop off"];

  const CounterCard = ({ label, value }) => (
    <div className="driver-card-counter">
      <div className="driver-card-counter-label">{label}</div>
      <div className="driver-card-counter-value">{value}</div>
    </div>
  );

  const StatusBadge = ({ row }) => {
    const index = getStatusIndex(row);
    const label = statusOptions[index];
    const isGreen = index === 0;
    return (
      <span
        className={`driver-crew-status-btn driver-crew-status-badge ${isGreen ? "status-green-border" : "status-orange-border"}`}
        title={label}
      >
        {label}
      </span>
    );
  };

  return (
    <div className="driver-card-view">
      <div className="driver-card-counters">
        <CounterCard label="Billing Entity" value={owner} />
        <CounterCard label="CALL TYPE" value={callType} />
        <CounterCard label="VESSEL NAME" value={vesselName} />
        <CounterCard label="VESSEL TYPE" value={vesselType} />
      </div>
      <div className="driver-crew-table-wrap">
        <table className="driver-crew-table">
          <thead>
            <tr>
              <th>Crew Name</th>
              <th>Nationality</th>
              <th>Passport No</th>
              {isHotel ? (
                <>
                  <th>Check In Date and Time</th>
                  <th>Check Out Date and Time</th>
                </>
              ) : (
                <>
                  <th>PickUp Date, Time and Location</th>
                  <th>DropOff Date, Time and Location</th>
                </>
              )}
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {crew.length === 0 ? (
              <tr>
                <td colSpan={6} className="driver-crew-empty">No crew data</td>
              </tr>
            ) : (
              crew.map((row) => {
                const statusIndex = getStatusIndex(row);
                const isFirstStatus = statusIndex === 0; // Pickup / CheckIn
                if (isHotel) {
                  const checkInData = row.checkInDate || row.checkInTime
                    ? { date: row.checkInDate, time: row.checkInTime }
                    : (isFirstStatus ? getDummyCheckIn(row) : getDummyCheckIn(row));
                  const checkOutData = row.checkOutDate || row.checkOutTime
                    ? { date: row.checkOutDate, time: row.checkOutTime }
                    : (!isFirstStatus ? getDummyCheckOut(row) : null);
                  return (
                    <tr key={row.id || row.crewName + row.passportNo}>
                      <td>{row.crewName ?? "—"}</td>
                      <td>{row.nationality ?? "—"}</td>
                      <td>{row.passportNo ?? "—"}</td>
                      <td className="driver-crew-datetime-loc">
                        {checkInData ? (
                          <>
                            {checkInData.date && <span>{checkInData.date}</span>}
                            {checkInData.time && <span>{checkInData.time}</span>}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="driver-crew-datetime-loc">
                        {checkOutData ? (
                          <>
                            {checkOutData.date && <span>{checkOutData.date}</span>}
                            {checkOutData.time && <span>{checkOutData.time}</span>}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <StatusBadge row={row} />
                      </td>
                    </tr>
                  );
                }
                const pickupData = row.pickupDate || row.pickupTime || row.pickupLocation
                  ? { date: row.pickupDate, time: row.pickupTime, location: row.pickupLocation }
                  : getDummyPickup(row);
                const dropoffData = row.dropoffDate || row.dropoffTime || row.dropoffLocation
                  ? { date: row.dropoffDate, time: row.dropoffTime, location: row.dropoffLocation }
                  : (!isFirstStatus ? getDummyDropoff(row) : null);
                return (
                  <tr key={row.id || row.crewName + row.passportNo}>
                    <td>{row.crewName ?? "—"}</td>
                    <td>{row.nationality ?? "—"}</td>
                    <td>{row.passportNo ?? "—"}</td>
                    <td className="driver-crew-datetime-loc">
                      {pickupData ? (
                        <>
                          {pickupData.date && <span>{pickupData.date}</span>}
                          {pickupData.time && <span>{pickupData.time}</span>}
                          {pickupData.location && <span>{pickupData.location}</span>}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="driver-crew-datetime-loc">
                      {dropoffData ? (
                        <>
                          {dropoffData.date && <span>{dropoffData.date}</span>}
                          {dropoffData.time && <span>{dropoffData.time}</span>}
                          {dropoffData.location && <span>{dropoffData.location}</span>}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <StatusBadge row={row} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

DriverCardView.propTypes = {
  card: PropTypes.object,
  variant: PropTypes.oneOf(["driver", "hotel"]),
};


// Tab Content Renderer
const renderTabContent = (
  activeTab,
  card,
  formValues,
  handleChange,
  ownerInitial,
  isAddMode = false,
  isSimplifiedMode = false,
  isDAModule = false,
  addModeSave = {},
  salesOrderApiLoading = false,
  salesOrderApiError = null,
  onExportApprovalWorkflowActionCompleted,
  daStatusRefreshToken,
  onAdvanceDaStage,
  isAdvancingDaStage,
  showLaunchHire = true,
  isDaCardContext = false,
  refreshSalesOrder,
  onDaStatusRefresh,
  boardId,
  currentStep,
  stepLabels,
  soActionStateResetToken,
  onCloseCard,
  templateTabById,
  callDetail,
  husbandryUiProps = {}
) => {
  const commonProps = {
    card,
    boardId,
    formValues,
    handleChange,
    isAddMode,
    isSimplifiedMode,
    isDAModule,
    isDaCardContext,
    currentStep,
    stepLabels,
    soActionStateResetToken,
    onCloseCard,
    onSave: addModeSave.onSave,
    isSavingGeneral: addModeSave.isSavingGeneral,
    hasSubmitted: addModeSave.hasSubmitted,
    setHasSubmitted: addModeSave.setHasSubmitted,
    setIsSavingGeneral: addModeSave.setIsSavingGeneral,
    salesOrderApiLoading,
    salesOrderApiError,
    daStatusRefreshToken,
    onAdvanceDaStage,
    isAdvancingDaStage,
    showLaunchHire,
    refreshSalesOrder,
    onDaStatusRefresh,
  };

  if (activeTab === LINKS_TAB) return <Links card={card} />;

  if (isDAModule) {
    // DA mode - General, Operation, Husbandry, Sales Order, Reports, KPI, Invoice
    switch (activeTab) {
      case "General":
        return <General {...commonProps} />;
      case "Operation":
        return <Operation {...commonProps} ownerInitial={ownerInitial} />;
      case "Husbandry":
        return <Husbandry {...commonProps} {...husbandryUiProps} />;
      case "Sales Order":
        return <SalesOrder {...commonProps} />;
      case "Invoice":
        return <Invoice {...commonProps} />;
      case "KPI":
        return <KPI {...commonProps} />;
      case "Comments":
        return <Comments {...commonProps} />;
      case "Subtasks":
        return <Subtasks {...commonProps} />;
      case "Notes":
        return <Notes {...commonProps} />;
           case "Reports":
        return <Reports {...commonProps} />;
              case "Document Library":
        return <DocumentLibrary {...commonProps} />;
      case "Activity Log":
        return <ActivityLog {...commonProps} />;
      default:
        return <General {...commonProps} />;
    }
  } else if (isSimplifiedMode) {
    // Simplified mode - General, Invoice, and Sales Order
    switch (activeTab) {
      case "General":
        return <General {...commonProps} />;
      case "Invoice":
        return <Invoice {...commonProps} />;
      case "Sales Order":
        return <SalesOrder {...commonProps} />;
      case "Comments":
        return <Comments {...commonProps} />;
      case "Subtasks":
        return <Subtasks {...commonProps} />;
      case "Notes":
        return <Notes {...commonProps} />;
      default:
        return <General {...commonProps} />;
    }
  } else {
    // Template tab whose tab_key has no existing component: show its configured fields
    // read-only instead of falling through to another tab's content.
    if (isUnmappedTemplateTabId(activeTab)) {
      return <TemplateTabPanel tab={templateTabById?.get(activeTab)} detail={callDetail} />;
    }
    // Full mode - all tabs
    switch (activeTab) {
      case "Appointment Details":
        return <General {...commonProps} />;
      case "Export Approval":
        return <Approval {...commonProps} onWorkflowActionCompleted={onExportApprovalWorkflowActionCompleted} />;
      case "Operation":
        return <Operation {...commonProps} ownerInitial={ownerInitial} />;
      case "Husbandry":
        return <Husbandry {...commonProps} {...husbandryUiProps} />;
      case "Document Library":
        return <DocumentLibrary {...commonProps} />;
      case "Sales Order":
        return <SalesOrder {...commonProps} />;
      case "Reports":
        return <Reports {...commonProps} />;
      case "KPI":
        return <KPI {...commonProps} />;
      case "Comments":
        return <Comments {...commonProps} />;
      case "Subtasks":
        return <Subtasks {...commonProps} />;
      case "Notes":
        return <Notes {...commonProps} />;
      case "Activity Log":
        return <ActivityLog {...commonProps} />;
      default:
        return <General {...commonProps} />;
    }
  }
};

// Main Component
function CardForm({
  show,
  close,
  card,
  moveCardToColumn,
  columns,
  columnOrder,
  currentColumn,
  isAddMode = false,
  variant = "default",
  boardId,
  onBoardRefresh,
  patchCardColor,
  patchCardTitle,
  patchCardType,
  patchCardBlocker,
  patchCardSticker,
  patchCardTag,
  initialTab,
}) {
  const userProfile = useAuthReducer((state) => state.userProfile);
  const setCardModalOpen = useCardModalStore((state) => state.setCardModalOpen);
  const { hasAnyPermission, hasSubmodule } = usePermissions();
  // KANBAN_CARD top-tab visibility: absence of the module/submodule/action in the
  // permissions response means false (deny by default). "Operation" hosts Pre
  // Arrival/Arrival/Departure/Checklist/Crew Immigration, so it stays visible if
  // the user can view any one of those sub-sections.
  // APPOINTMENT_DETAILS no longer has a VIEW action — it's gated by its three
  // granular sub-section actions instead, so the tab stays visible if the user
  // can view any one of General Information / Daily Tasks / Operation Tasks.
  const canViewAppointmentDetailsTab = hasAnyPermission(
    [
      PERMISSION_ACTIONS.GENERAL_INFORMATION,
      PERMISSION_ACTIONS.DAILY_TASKS,
      PERMISSION_ACTIONS.OPERATION_TASKS,
    ].map((actionKey) => ({
      moduleKey: PERMISSION_MODULES.KANBAN_CARD,
      submoduleKey: PERMISSION_SUBMODULES.APPOINTMENT_DETAILS,
      actionKey,
    }))
  );
  // HUSBANDRY carries no actions of its own in the permissions response —
  // its presence/absence as a submodule is the only view gate.
  const canViewHusbandryTab = hasSubmodule(
    PERMISSION_MODULES.KANBAN_CARD,
    PERMISSION_SUBMODULES.HUSBANDRY
  );
  // Same for PRE_ARRIVAL/ARRIVAL/DEPARTURE/CHECKLIST/CREW_IMMIGRATION — none
  // of them carry a VIEW action, so "Operation" stays visible if the user
  // has any one of these sub-sections in their permission response at all.
  const canViewOperationTab = [
    PERMISSION_SUBMODULES.PRE_ARRIVAL,
    PERMISSION_SUBMODULES.ARRIVAL,
    PERMISSION_SUBMODULES.DEPARTURE,
    PERMISSION_SUBMODULES.CHECKLIST,
    PERMISSION_SUBMODULES.CREW_IMMIGRATION,
  ].some((submoduleKey) => hasSubmodule(PERMISSION_MODULES.KANBAN_CARD, submoduleKey));
  const filterTabsByCardPermission = useCallback(
    (tabs) =>
      tabs.filter((tab) => {
        if (tab === "Appointment Details") return canViewAppointmentDetailsTab;
        if (tab === "Operation") return canViewOperationTab;
        if (tab === "Husbandry") return canViewHusbandryTab;
        return true;
      }),
    [canViewAppointmentDetailsTab, canViewOperationTab, canViewHusbandryTab]
  );
  const userRoleId = getFirstUserRoleId(userProfile);
  // Port Operator (role_id "2") gets DA Status Timeline edit access on the
  // Jubail Operations board specifically (board_id "18"), even when reached
  // via the generic /kanban-board/:boardId route (where isDAModule's route-slug
  // regex stays false since the URL isn't the named /kanban-board/jubail-operations
  // path). Scoped to this one board on purpose — widening it to isDaCardContext
  // itself would also flip the footer stepper / topbar sticker-picker handlers
  // (handleStepClick, handleTopbarCardStickerChange) into calling the DA-only
  // daService.advanceStage endpoint on totally unrelated boards (Hotel, MWP, GRO...)
  // for this role, which would misfire. See handleDaTimelineStepClick below for
  // where this is actually used.
  const isJubailBoardCard = String(boardId ?? "") === "18";
  // Port Manager (role 1) and Port Operator (role 2) both get this same scoped DA access.
  const isPortOperatorDAAccess = isJubailBoardCard && ["1", "2"].includes(String(userRoleId ?? ""));
  // "vessel" appointment-type calls don't have GRO tasks, so a GRO Supervisor
  // viewer should see the standard tab view (with Export Approval) for them —
  // every other appointment type (tug, tug_and_barge, taxi_tug_and_barge) still
  // gets the GRO card view. This needs to be known before effectiveVariant is
  // decided below, so it's fetched here rather than reusing the later
  // callDetailSnapshot (which loads after this point).
  const isGroSupervisorRoleViewer =
    isGROSupervisorRole(userRoleId) || isGROSupervisorRole(Number(userRoleId));
  const needsGroViewAppointmentTypeCheck = isGroSupervisorRoleViewer;
  const [groViewAppointmentType, setGroViewAppointmentType] = useState(null);
  const [isGroViewCallTypeLoading, setIsGroViewCallTypeLoading] = useState(false);
  // The get_call_detail_by_id response fetched here is handed to GROCardView (prefetchedDetail)
  // so it binds from it instead of requesting the same API again once it mounts.
  const [groPrefetchedDetail, setGroPrefetchedDetail] = useState(null);
  // { title, color } of the open GRO / Custom Clearance task card, from call.card_title /
  // call.card_color in get_call_detail_by_id (reported by GROCardView on every bind).
  // Keyed by card id, so a previous card's title/color is never shown for the next one.
  const [groHeaderMetaState, setGroHeaderMeta] = useState(null);
  const groHeaderCardKey = String(card?.id ?? card?.card_id ?? "");
  const groHeaderCardKeyRef = useRef(groHeaderCardKey);
  groHeaderCardKeyRef.current = groHeaderCardKey;
  const handleGroHeaderMetaChange = useCallback((meta) => {
    const cardKey = groHeaderCardKeyRef.current;
    setGroHeaderMeta((prev) =>
      prev?.cardKey === cardKey && prev?.title === meta?.title && prev?.color === meta?.color
        ? prev
        : { cardKey, title: meta?.title ?? null, color: meta?.color ?? null }
    );
  }, []);
  const groHeaderMeta =
    groHeaderMetaState?.cardKey === groHeaderCardKey ? groHeaderMetaState : null;
  const groCheckCallIdRaw = card?.call_id ?? card?.callId;
  const groCheckCallId = groCheckCallIdRaw != null ? String(groCheckCallIdRaw).trim() : "";
  const groCheckCardIdRaw = resolveGroCardId(card);
  const groCheckCardId = groCheckCardIdRaw != null ? String(groCheckCardIdRaw).trim() : "";
  useEffect(() => {
    if (!show || isAddMode || !needsGroViewAppointmentTypeCheck) {
      setIsGroViewCallTypeLoading(false);
      return undefined;
    }
    if (!groCheckCallId || !groCheckCardId) {
      setIsGroViewCallTypeLoading(false);
      return undefined;
    }
    let cancelled = false;
    setIsGroViewCallTypeLoading(true);
    setGroPrefetchedDetail(null);
    // Light common bind API instead of the heavy get_call_detail.
    groService
      .getCallDetailById(groCheckCallId, groCheckCardId)
      .then((res) => {
        if (cancelled) return;
        const data = res?.data?.data;
        setGroViewAppointmentType(data?.call?.appointment_type ?? data?.appointment_type ?? null);
        setGroPrefetchedDetail({ callId: groCheckCallId, cardId: groCheckCardId, response: res });
      })
      .catch(() => {
        if (!cancelled) setGroViewAppointmentType(null);
      })
      .finally(() => {
        if (!cancelled) setIsGroViewCallTypeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [show, isAddMode, needsGroViewAppointmentTypeCheck, groCheckCallId, groCheckCardId]);
  // get_call_detail_by_id returns "Vessel" (capitalised) — compare case-insensitively.
  const isVesselAppointmentForGroView =
    String(groViewAppointmentType ?? "").trim().toLowerCase() === "vessel";
  // While the appointment type is still loading, hold off rendering either the GRO
  // view or the tab view — otherwise a GRO-role viewer briefly sees the wrong one
  // flash before this resolves and the real view swaps in.
  const isDecidingGroExportView = needsGroViewAppointmentTypeCheck && isGroViewCallTypeLoading;
  const effectiveVariant = (() => {
    if (
      (isGROSupervisorRole(userRoleId) || isGROSupervisorRole(Number(userRoleId))) &&
      !isVesselAppointmentForGroView
    ) {
      return "gro";
    }
    if (
      isCustomClearanceSupervisorRole(userRoleId) ||
      isCustomClearanceSupervisorRole(Number(userRoleId))
    ) {
      return "custom";
    }
    // Taxi Boat Captain (role 21) always works through the taxi-boat card UI,
    // regardless of which workflow the card itself belongs to — same reasoning
    // as the GRO/Custom Clearance Supervisor overrides above.
    if (String(userRoleId ?? "") === "21") {
      return "taxi-boat";
    }
    return variant;
  })();

  const location = useLocation();
  // Coordinator Transport view — three independent signals, any of which should
  // trigger it, since the same card can be reached through different paths:
  //  1) the dedicated board route (pages/CoordinatorTransport hardcodes variant="gro"
  //     and doesn't set workflow_role_id per-card);
  //  2) the viewer's own role is 19;
  //  3) the card's own workflow_role_id is 19 (kept for forward-compat, though the
  //     live get_full_board payload shows these cards actually live inside the GRO
  //     Workflow (role_id 6), not a dedicated role-19 workflow);
  //  4) the card's task_name is "Transport Request" — the actual signal: these are
  //     GRO-workflow task cards that GROCardView doesn't special-case, so they fall
  //     through to its generic Documents panel. An Operator opening one of these via
  //     the generic /kanban-board/:boardId board hits this path.
  const isCoordinatorTransportBoard = location.pathname === "/kanban-board/coordinator-transport";
  const cardTaskName = String(card?.task_name ?? card?.taskName ?? "").trim().toLowerCase();
  const isCoordinatorTransport =
    isCoordinatorTransportBoard ||
    String(userRoleId ?? "") === "19" ||
    String(card?.workflow_role_id ?? "") === "19" ||
    cardTaskName === "transport request";
  const isDriverVariant = effectiveVariant === "driver";
  const isHotelVariant = effectiveVariant === "hotel";
  const isMWPVariant = effectiveVariant === "mwp";
  const isGROVariant = effectiveVariant === "gro";
  const isCustomVariant = effectiveVariant === "custom";
  const isTaxiBoatVariant = effectiveVariant === "taxi-boat";
  const isDAVariant = effectiveVariant === "da";
  // kanban_board/get_full_board/{id} echoes board_id per workflow (data.js mapBoardWorkflowFromApi);
  // boardId here is the same id this board was fetched with, so board_id "3" identifies the
  // real Centralized DA Desk board — this replaces the old static/demo DA workflow injection.
  const isDABoard = String(boardId ?? "") === DA_BOARD_ID;
  const isGROStyleView = isGROVariant || isCustomVariant;
  const isDriverStyleView = isDriverVariant || isHotelVariant;
  const isSubTaskCard = card?.isSubTask === true;

  // Step labels from columns + columnOrder (e.g. DAdata columnTitles); fallback to STEP_LABELS
  const { stepLabels, totalSteps } = useMemo(() => {
    const fromColumns = getStepLabelsFromColumns(columns, columnOrder);
    if (fromColumns) {
      return { stepLabels: fromColumns, totalSteps: fromColumns.length };
    }
    return { stepLabels: STEP_LABELS, totalSteps: TOTAL_STEPS };
  }, [columns, columnOrder]);

  const isSimplifiedMode = false;

  // Enable DA mode only for explicit DA routes, not generic /kanban-board/:boardId.
  const isDAModule = /^\/kanban-board\/(centralized-da-desk|jubail-operations|rastanura-dammam-operations|coordinator-transport|ras-tanura-operations)$/.test(location.pathname);



  const defaultTab = isDAModule ? "General" : (isSimplifiedMode ? "General" : "Appointment Details");

  const [activeTopTab, setActiveTopTab] = useState(defaultTab);
  // Husbandry → Crew Coordinators selection (loaded/saved by CrewCoordinatorsSelect via the
  // crew_coordinator APIs). Held here so
  // it survives switching tabs while the card form stays mounted.
  const [crewCoordinators, setCrewCoordinators] = useState([]);

  // Header color: add mode defaults to ADD_CARD_TOPBAR_DEFAULT_HEX; else mirrors card.color (or GRO default).
  // In add mode, the color picker also updates formValues.cardColor so create_call_file sends card_color.
  const [topbarColor, setTopbarColor] = useState(() => {
    if (isAddMode) {
      return ADD_CARD_TOPBAR_DEFAULT_HEX;
    }
    if (isGROStyleView) {
      return resolveGroHeaderHex(card?.color);
    }
    return card?.color || DEFAULT_ACCENT_COLOR;
  });

  const initialFormValues = useMemo(
    () => ({
      cardTitle: card?.title || "",
      cardColor: isAddMode
        ? ADD_CARD_TOPBAR_DEFAULT_HEX
        : card?.color || DEFAULT_ACCENT_COLOR,
      owner: isAddMode
        ? String(getItem("userid") ?? "")
        : String(card?.owner_user_id ?? card?.owner ?? ""),
      // FLEEyt (for simplified mode)
      type: card?.type || "Type",
      // Service Information (ids for API payloads)
      call_type_id: String(card?.call_type_id ?? card?.typeOfCall ?? card?.raw?.call_type_id ?? ""),
      typeOfCall: String(card?.call_type_id ?? card?.typeOfCall ?? ""),
      mainBillingEntity: String(card?.main_billing_entity_id ?? card?.mainBillingEntity ?? ""),
      // Appointment Details
      appointmentReceivedDate: card?.appointmentReceivedDate || "",
      appointmentReceivedTime: card?.appointmentReceivedTime || "",
      appointmentAcceptanceDate: card?.appointmentAcceptanceDate || "",
      // Vessel Information
      port: String(card?.port_id ?? card?.port ?? ""),
      appointmentType: (() => {
        const raw = card?.appointmentType;
        if (Array.isArray(raw) && raw.length) {
          if (raw.includes("tug_and_barge")) return "tug_and_barge";
          if (raw.includes("tug")) return "tug";
        }
        if (typeof raw === "string" && raw.trim()) return raw.trim();
        return "";
      })(),
      vesselType: String(card?.vessel_type_id ?? card?.vesselType ?? ""),
      vesselName: card?.vesselName || "",
      vesselOwner: card?.vesselOwner || "",
      vesselPrincipal: card?.vesselPrincipal || "",
      vesselManager: card?.vesselManager || "",
      // Tug and Barge — Tug sub-section (reuses standard vessel_* API keys)
      tugType: String(card?.tug_type_id ?? card?.tugType ?? ""),
      tugVesselName: card?.tugVesselName || "",
      tugOwner: card?.tugOwner || "",
      tugPrincipal: card?.tugPrincipal || "",
      tugManager: card?.tugManager || "",
      // Tug and Barge — Barge sub-section (barge_vessel_* API keys)
      bargeType: String(card?.barge_type_id ?? card?.bargeType ?? ""),
      bargeVesselName: card?.bargeVesselName || "",
      bargeOwner: card?.bargeOwner || "",
      bargePrincipal: card?.bargePrincipal || "",
      bargeManager: card?.bargeManager || "",
      otherBillingEntity: String(card?.other_billing_entity_id ?? card?.otherBillingEntity ?? ""),
      assignedOperator: String(card?.assigned_operator_id ?? card?.assignedOperator ?? ""),
      serviceRequestorName: card?.serviceRequestorName || "",
      serviceRequestorEmail: card?.serviceRequestorEmail || "",
      dailyReportEmail: card?.dailyReportEmail || "",
      billingInstructionEmails: Array.isArray(card?.billingInstructionEmails) ? card.billingInstructionEmails : [],
      billingInstructions: card?.billingInstructions || "",
      // Pre-Arrival Information
      expectedArrivalDate: card?.expectedArrivalDate || "",
      expectedArrivalTime: card?.expectedArrivalTime || "",
      customsInspectionDate: card?.customsInspectionDate || "",
      customsInspectionTime: card?.customsInspectionTime || "",
      immigrationClearanceDate: card?.immigrationClearanceDate || "",
      immigrationClearanceTime: card?.immigrationClearanceTime || "",
      inwardClearanceDate: card?.inwardClearanceDate || "",
      inwardClearanceTime: card?.inwardClearanceTime || "",
      preArrivalDocumentHandling: (() => {
        const base = JSON.parse(JSON.stringify(DEFAULT_PRE_ARRIVAL_DOCUMENT_HANDLING));
        const c = card?.preArrivalDocumentHandling;
        if (!c || typeof c !== "object") return base;
        const normalizeRows = (rows, fallbackRows) =>
          Array.isArray(rows) && rows.length
            ? rows.map((row) => ({
              ...row,
              files: Array.isArray(row?.files)
                ? row.files
                : row?.file
                  ? [row.file]
                  : [],
            }))
            : fallbackRows;
        return {
          selectedProcesses: { ...base.selectedProcesses, ...c.selectedProcesses },
          documents: {
            gro: normalizeRows(c.documents?.gro, base.documents.gro),
            customClearance: normalizeRows(c.documents?.customClearance, base.documents.customClearance),
          },
        };
      })(),
      // Legacy fields (keeping for backward compatibility)
      lastPort: card?.lastPort ?? card?.last_port ?? "",
      etaDate: card?.etaDate || "",
      etaTime: card?.etaTime || "",
      customsStart: card?.customsStart || "",
      clearanceCompletion: card?.clearanceCompletion || "",
      lastMovedDate: card?.lastMovedDate || "",
      lastMovedTime: card?.lastMovedTime || "",
      // Attachments and Links
      attachments: card?.attachments || [],
      departureAttachments: card?.departureAttachments || [],
      departureReportAttachments: card?.departureReportAttachments || [],
      preArrivalAdditionalTimeObjects: Array.isArray(card?.preArrivalAdditionalTimeObjects)
        ? card.preArrivalAdditionalTimeObjects
        : [],
      arrivalAdditionalTimeObjects: Array.isArray(card?.arrivalAdditionalTimeObjects)
        ? card.arrivalAdditionalTimeObjects
        : [],
      departureAdditionalTimeObjects: Array.isArray(card?.departureAdditionalTimeObjects)
        ? card.departureAdditionalTimeObjects
        : [],
      links: card?.links || [],
      // Remarks (for simplified mode)
      remarks: card?.remarks || "",
      // MWP RENEWAL specific fields
      taxInvoice: card?.taxInvoice || "",
      invoiceAmount: card?.invoiceAmount || "",
      sapSalesOrderNo: card?.sapSalesOrderNo || "",
      issueDate: card?.issueDate || "",
      expiryDate: card?.expiryDate || "",
      // MWP RENEWAL documents
      appointmentEmailDocuments: card?.appointmentEmailDocuments || [],
      mwpCopyDocuments: card?.mwpCopyDocuments || [],
      supportingDocuments: card?.supportingDocuments || [],
      fdaDispatchProofDocuments: card?.fdaDispatchProofDocuments || [],
      copyOfSalesOrderDocuments: card?.copyOfSalesOrderDocuments || [],
      // Sales Order (API: sales_order/get_so_items_by_call/{call_id})
      call_id: String(card?.call_id ?? card?.callId ?? ""),
      salesOrderList: Array.isArray(card?.salesOrderList) ? card.salesOrderList : [],
      billingEntity: card?.billingEntity || "",
      email: card?.email || "",
      branch: card?.branch || "",
      lineItemTotal: card?.lineItemTotal ?? 0,
      soStatus: card?.soStatus || "",
      salesOrderId: card?.salesOrderId || "",
      soCustomerCode: card?.soCustomerCode || "",
      soCustomerName: card?.soCustomerName || card?.name || "",
      soContactPerson: card?.soContactPerson || card?.user || "",
      soBpCurrency: card?.soBpCurrency || "",
      soEuroRate: card?.soEuroRate || "",
      soPort: card?.soPort || card?.port || "",
      soBillingEntityFields: Array.isArray(card?.soBillingEntityFields) ? card.soBillingEntityFields : [],
      soSoNo: card?.soSoNo || "",
      soPostingDate: card?.soPostingDate || "",
      soDeliveryDate: card?.soDeliveryDate || "",
      soDocumentDate: card?.soDocumentDate || "",
      soShipName: card?.soShipName || card?.vesselName || "",
      soOwner: card?.soOwner || "",
      soSubtotal: card?.soSubtotal ?? "",
      soTotalDiscount: card?.soTotalDiscount ?? "",
      soDiscountPercentage: card?.soDiscountPercentage ?? "",
      soTotalTax: card?.soTotalTax ?? "",
      soGrandTotal: card?.soGrandTotal ?? "",
      soRemarks: card?.soRemarks || "",
    }),
    [card, isAddMode]
  );

  const cardFormSyncKey = useMemo(
    () => `${isAddMode ? "add" : "view"}:${card?.id ?? card?.card_id ?? ""}`,
    [isAddMode, card?.id, card?.card_id]
  );

  const [formValues, setFormValues] = useState(initialFormValues);
  const initialFormValuesRef = useRef(initialFormValues);
  initialFormValuesRef.current = initialFormValues;

  useEffect(() => {
    setFormValues(initialFormValuesRef.current);
  }, [cardFormSyncKey]);

  // One GET call_file/get_call_detail/{callId} per open card, shared with every tab through
  // CallDetailContext (tabs no longer fetch it themselves). State is keyed by call id so a
  // previous card's detail can never be read while the next card's request is in flight.
  //
  // Taxi board (Shalman, 2026-08-27): call_file/get_call_detail must never fire for
  // the taxi-boat variant — TaxiBoatCardView now binds everything it needs from
  // launch_hire/get_taxiboat_booking_detail instead. The snapshot this feeds
  // (showExportTabs/showLaunchHire/isExportApprovalCompleted/TOP_TABS export gating) is
  // export/husbandry-tab machinery that isTaxiBoatVariant's render branch never reaches,
  // and the TopBar's type/tag/blocker/sticker resolvers already fall back to card.raw's
  // own fields (see resolveCardTypeIdFromCard etc.), so skipping this costs nothing there.
  //
  // Same for the GRO / Custom Clearance task card views: GROCardView binds everything from
  // call_file/get_call_detail_by_id (light, per card), so the heavy get_call_detail snapshot
  // would only seed TopBar metadata, which already falls back to card.raw. Coordinator
  // Transport (also a GRO-style view) binds from transport/get_transport_request_card_detail
  // and never reads the snapshot either.
  const isGroTaskCardView = isGROStyleView;
  const snapshotCallId =
    !show || isAddMode || isTaxiBoatVariant || isGroTaskCardView
      ? ""
      : normalizeCallId(card?.call_id ?? card?.callId);
  // A call split per sales order has several cards: the card id makes the API return this card's sales orders only.
  const snapshotCardId = snapshotCallId ? normalizeCallId(card?.id ?? card?.card_id) : "";
  const snapshotDetailParams = useMemo(() => (snapshotCardId ? { card_id: snapshotCardId } : undefined), [snapshotCardId]);
  const [callDetailState, setCallDetailState] = useState(EMPTY_CALL_DETAIL_STATE);

  useEffect(() => {
    if (!snapshotCallId) {
      setCallDetailState(EMPTY_CALL_DETAIL_STATE);
      return undefined;
    }

    let cancelled = false;
    // Same call (re-sync): keep showing its detail while refreshing. New call: start empty.
    setCallDetailState((prev) =>
      prev.callId === snapshotCallId && prev.cardId === snapshotCardId
        ? { ...prev, loading: true, error: "" }
        : { callId: snapshotCallId, cardId: snapshotCardId, detail: null, loading: true, error: "" }
    );

    callFileService
      .getCallDetail(snapshotCallId, snapshotDetailParams)
      .then(({ data }) => {
        if (!cancelled) {
          setCallDetailState({ callId: snapshotCallId, cardId: snapshotCardId, detail: data?.data ?? null, loading: false, error: "" });
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setCallDetailState({
            callId: snapshotCallId,
            cardId: snapshotCardId,
            detail: null,
            loading: false,
            error: error?.message || "Unable to load call details.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [snapshotCallId, snapshotCardId, snapshotDetailParams, cardFormSyncKey]);

  const isCallDetailCurrent =
    Boolean(snapshotCallId) && callDetailState.callId === snapshotCallId && callDetailState.cardId === snapshotCardId;
  const rawCallDetail = isCallDetailCurrent ? callDetailState.detail : null;
  // Launch Hire needs both the board and the call on Rastanura; otherwise every tab sees launch_hire = 0.
  const launchHireBoardId = String(boardId || card?.board_id || card?.boardId || card?.raw?.board_id || "");
  const boardPortId = useWorkSpaceReducer((s) => s.boardPorts[launchHireBoardId]);
  const isRastanuraBoard = String(boardPortId ?? "") === RASTANURA_PORT_ID;
  const callDetailSnapshot = useMemo(() => {
    if (!rawCallDetail) return null;
    const isRastanuraCall = String(rawCallDetail.port_id ?? "") === RASTANURA_PORT_ID;
    return isRastanuraBoard && isRastanuraCall ? rawCallDetail : { ...rawCallDetail, launch_hire: 0 };
  }, [rawCallDetail, isRastanuraBoard]);
  // Not yet requested for this call counts as loading, so nothing renders from stale state.
  const isCallDetailLoading = Boolean(snapshotCallId) && (!isCallDetailCurrent || callDetailState.loading);
  const callDetailError = isCallDetailCurrent ? callDetailState.error : "";

  // callDetailSnapshot only loads once per modal-open (effect above) — it has
  // no reason to refetch on its own while the same card stays open. The
  // Export Approval tab's export_approval_status lives on this same snapshot
  // and gates the "Operation" tab (see isExportApprovalCompleted below), so
  // without this, approving/proceeding/holding inside that tab would leave
  // the Operation tab lock stale until the modal is closed and reopened.
  const refetchCallDetailSnapshot = useCallback(async () => {
    if (!snapshotCallId) return;
    setCallDetailState((prev) =>
      prev.callId === snapshotCallId && prev.cardId === snapshotCardId ? { ...prev, loading: true, error: "" } : prev
    );
    try {
      const { data } = await callFileService.getCallDetail(snapshotCallId, snapshotDetailParams);
      setCallDetailState((prev) =>
        prev.callId === snapshotCallId && prev.cardId === snapshotCardId
          ? { callId: snapshotCallId, cardId: snapshotCardId, detail: data?.data ?? null, loading: false, error: "" }
          : prev
      );
    } catch (error) {
      // Keep whatever snapshot is already displayed rather than blanking it
      // out on a transient refetch failure; only a call with no detail shows the error.
      setCallDetailState((prev) =>
        prev.callId === snapshotCallId && prev.cardId === snapshotCardId
          ? {
            ...prev,
            loading: false,
            error: prev.detail ? "" : error?.message || "Unable to load call details.",
          }
          : prev
      );
    }
  }, [snapshotCallId, snapshotCardId, snapshotDetailParams]);

  const callDetailContextValue = useMemo(
    () => ({
      callId: snapshotCallId,
      detail: callDetailSnapshot,
      loading: isCallDetailLoading,
      error: callDetailError,
      refetch: refetchCallDetailSnapshot,
    }),
    [snapshotCallId, callDetailSnapshot, isCallDetailLoading, callDetailError, refetchCallDetailSnapshot]
  );

  useEffect(() => {
    if (isAddMode || !callDetailSnapshot) return;
    // Root call_type_id when present, else the template's Call Type field / template call type.
    const callTypeId = resolveTemplateCallTypeId(callDetailSnapshot);
    if (!callTypeId) return;

    setFormValues((prev) => {
      const current = String(prev.call_type_id ?? prev.typeOfCall ?? "").trim();
      if (current === callTypeId) return prev;
      return { ...prev, call_type_id: callTypeId, typeOfCall: callTypeId };
    });
  }, [isAddMode, callDetailSnapshot]);

  const showExportTabs = isExportCall(card, formValues, callDetailSnapshot);

  // Flatten card management metadata (card_type / card_tag / card_blocker / card_sticker)
  // from get_call_detail into the flat field names the TopBar resolvers expect.
  const cardMetaFromSnapshot = useMemo(() => {
    const snap = callDetailSnapshot;
    if (!snap || typeof snap !== "object") return null;
    const meta = {};

    // Deep-link entry points (e.g. CeoApproval) hand CardForm a bare
    // { id, call_id } stub with no title/color of its own. get_call_detail
    // doesn't return the card's real title (card_name) or color (card_color)
    // either (confirmed directly against the live API) — vessel_name is a
    // different field and was previously used as a stand-in here, but that
    // showed a genuinely different value than the card's real title (e.g.
    // "AHT CHRYSOLITE" vs the real "test 13"), so it's intentionally not
    // used as a fallback. Only real card_name/card_color are picked up here;
    // cards opened from the board already carry their own title/color, so
    // topbarCard's `{...meta, ...card}` merge (below) always lets those win.
    const snapTitle = snap.card_name;
    if (snapTitle != null && String(snapTitle).trim() !== "") {
      meta.title = String(snapTitle).trim();
    }
    const snapColor = snap.card_color;
    if (snapColor != null && String(snapColor).trim() !== "") {
      meta.color = String(snapColor).trim();
    }

    const ct = snap.card_type;
    if (ct && typeof ct === "object") {
      if (ct.card_type_id != null) meta.card_type_id = ct.card_type_id;
      if (ct.type_name != null) meta.type_name = ct.type_name;
      if (ct.color_code != null) meta.type_color_code = ct.color_code;
      if (ct.icon_name != null) meta.type_icon_name = ct.icon_name;
    }

    const tg = snap.card_tag;
    if (tg && typeof tg === "object") {
      const tagId = tg.tag_id ?? tg.card_tag_id;
      if (tagId != null) {
        meta.card_tag_id = tagId;
        meta.tag_id = tagId;
      }
      if (tg.tag_name != null) meta.tag_name = tg.tag_name;
    }

    const bl = snap.card_blocker;
    if (bl && typeof bl === "object") {
      const blockerId = bl.card_blocker_id ?? bl.blocker_id;
      if (blockerId != null) {
        meta.card_blocker_id = blockerId;
        meta.blocker_id = blockerId;
      }
      if (bl.blocker_name != null) meta.blocker_name = bl.blocker_name;
      if (bl.color_code != null) meta.blocker_color_code = bl.color_code;
      if (bl.icon_name != null) meta.blocker_icon_name = bl.icon_name;
    }

    const st = snap.card_sticker;
    if (st && typeof st === "object") {
      const stickerId = st.card_sticker_id ?? st.sticker_id;
      if (stickerId != null) {
        meta.card_sticker_id = stickerId;
        meta.sticker_id = stickerId;
      }
      if (st.sticker_name != null) meta.sticker_name = st.sticker_name;
      if (st.color_code != null) meta.sticker_color_code = st.color_code;
      if (st.icon_name != null) meta.sticker_icon_name = st.icon_name;
    }

    return Object.keys(meta).length ? meta : null;
  }, [callDetailSnapshot]);

  // Card passed to the TopBar: card management metadata from the call detail
  // seeds the selection, while live card values (e.g. after a picker edit) win.
  const topbarCard = useMemo(() => {
    const base = cardMetaFromSnapshot ? { ...cardMetaFromSnapshot, ...card } : card;
    // GRO / Custom Clearance task cards: title from get_call_detail_by_id (call.card_title).
    if (isGROStyleView && groHeaderMeta?.title) return { ...base, title: groHeaderMeta.title };
    return base;
  }, [card, cardMetaFromSnapshot, isGROStyleView, groHeaderMeta?.title]);

  // Husbandry Call (call_type_id === "4") has no Operation stage.
  const isHusbandryCall = String(formValues.call_type_id ?? "") === "4";

  // Launch Hire is a call-level capability (get_call_detail launch_hire flag).
  // Husbandry's Launch Hire checkbox/fields only show once the snapshot
  // confirms it's explicitly enabled (1) for this call.
  const showLaunchHire = Number(callDetailSnapshot?.launch_hire) === 1;

  // For export calls, the "Operation" tab stays visible but disabled until
  // export approval has fully completed (backend sets export_approval_status
  // to 1 on get_call_detail once approved).
  const isExportApprovalCompleted =
    String(callDetailSnapshot?.export_approval_status ?? "") === "1";
  const lockOperationForExport = showExportTabs && !isExportApprovalCompleted;

  // Standard drawer (not DA / simplified / add mode): the tab set comes from the call's
  // custom template (data.template.tabs, ordered by display_order). tab_key resolves the
  // existing component and tab_label is the title; keys without a component get a
  // namespaced "template:<tab_id>" id rendered by TemplateTabPanel. Calls whose detail
  // has no template keep the built-in tab list. With a template, Export Approval comes
  // from the API (tab_key export_approval); without one it is still injected by export
  // status.
  const usesTemplateTabs = !isDAModule && !isSimplifiedMode && !isAddMode;
  const templateTopTabs = useMemo(
    () => (usesTemplateTabs ? getTemplateTopTabs(callDetailSnapshot) : null),
    [usesTemplateTabs, callDetailSnapshot]
  );
  // This call's template hasn't arrived yet, so its tab set is unknown.
  const isTemplateTabsPending = usesTemplateTabs && isCallDetailLoading && !callDetailSnapshot;
  const templateTabLoadFailed = usesTemplateTabs && !isCallDetailLoading && !callDetailSnapshot && Boolean(callDetailError);
  const templateTabById = useMemo(
    () => new Map((templateTopTabs ?? []).map((tab) => [tab.id, tab])),
    [templateTopTabs]
  );
  const linksCardId = card?.id ?? card?.card_id;
  const linkedCount = useCardLinksReducer((s) => s.linksByCardId[String(linksCardId)]?.link_count);
  const linksTabCount = linkedCount ?? card?.linkCount ?? 0;
  const topTabLabels = useMemo(
    () => ({
      ...Object.fromEntries((templateTopTabs ?? []).map((tab) => [tab.id, tab.label])),
      [LINKS_TAB]: `Links (${linksTabCount})`,
    }),
    [templateTopTabs, linksTabCount]
  );

  const buildTabList = useCallback(
    (base, { lockOperation, fromTemplate }) => {
      // Template tab sets already carry Export Approval (tab_key export_approval) from the
      // API, so only inject the built-in one for calls without a template.
      const withExport = !fromTemplate && showExportTabs && !isDAModule && !isSimplifiedMode
        ? withExportTabs(base)
        : base;
      const withHusbandryCall = isHusbandryCall ? withExport.filter((tab) => tab !== "Operation") : withExport;
      const withLockOperation = lockOperation ? withHusbandryCall.filter((tab) => tab !== "Operation") : withHusbandryCall;
      // Links belongs to the card popup for every tab set (built-in, DA, simplified, template).
      return [...filterTabsByCardPermission(withLockOperation), ...(isAddMode ? [] : [LINKS_TAB])];
    },
    [showExportTabs, isDAModule, isSimplifiedMode, isHusbandryCall, filterTabsByCardPermission, isAddMode]
  );

  const TOP_TABS = useMemo(() => {
    if (isTemplateTabsPending) return [];
    const base = templateTopTabs
      ? templateTopTabs.map((tab) => tab.id)
      : isDAModule ? DA_TOP_TABS : (isSimplifiedMode ? SIMPLIFIED_TOP_TABS : ALL_TOP_TABS);
    return buildTabList(base, { lockOperation: false, fromTemplate: Boolean(templateTopTabs) });
  }, [isTemplateTabsPending, templateTopTabs, isDAModule, isSimplifiedMode, buildTabList]);

  const ENABLED_TABS = useMemo(() => {
    if (isTemplateTabsPending) return [];
    const base = templateTopTabs
      ? templateTopTabs.map((tab) => tab.id)
      : isDAModule ? DA_ENABLED_TABS : (isSimplifiedMode ? SIMPLIFIED_ENABLED_TABS : ALL_ENABLED_TABS);
    return buildTabList(base, { lockOperation: lockOperationForExport, fromTemplate: Boolean(templateTopTabs) });
  }, [isTemplateTabsPending, templateTopTabs, isDAModule, isSimplifiedMode, lockOperationForExport, buildTabList]);

  useEffect(() => {
    setActiveTopTab(defaultTab);
  }, [isSimplifiedMode, defaultTab]);

  useEffect(() => {
    if (!showExportTabs && activeTopTab === "Approval") {
      setActiveTopTab(defaultTab);
    }
  }, [showExportTabs, activeTopTab, defaultTab]);

  // Once a call's template tabs arrive, select its first permitted tab (or the requested
  // initialTab when the template has it). Runs once per call so it never overrides a
  // tab the user picked; later template changes are handled by the recovery effect below.
  const templateTabsAppliedForRef = useRef("");
  useEffect(() => {
    if (!snapshotCallId) {
      templateTabsAppliedForRef.current = "";
      return;
    }
    if (!templateTopTabs || TOP_TABS.length === 0) return;
    if (templateTabsAppliedForRef.current === snapshotCallId) return;
    templateTabsAppliedForRef.current = snapshotCallId;
    setActiveTopTab(initialTab && TOP_TABS.includes(initialTab) ? initialTab : TOP_TABS[0]);
  }, [templateTopTabs, TOP_TABS, snapshotCallId, initialTab]);

  // Force-select the requested tab: Links is always there ("See all" on the card badge), Export
  // Approval only once showExportTabs resolves (CEO email deep link).
  //
  // The key tracks which (card id, initialTab) pair has already been applied
  // so that navigating to a different call (e.g. CEO opens a second deep-link
  // in the same session) resets the guard and the tab-switch fires again.
  const initialTabAppliedRef = useRef(null);
  const initialTabKey = `${card?.id ?? card?.card_id ?? ""}:${initialTab ?? ""}`;
  useEffect(() => {
    if (initialTabAppliedRef.current === initialTabKey) return;
    if (!initialTab) initialTabAppliedRef.current = null;
    if (initialTab !== LINKS_TAB && !(initialTab === "Export Approval" && showExportTabs)) return;
    setActiveTopTab(initialTab);
    initialTabAppliedRef.current = initialTabKey;
  }, [initialTab, initialTabKey, showExportTabs]);

  useEffect(() => {
    if (lockOperationForExport && activeTopTab === "Operation") {
      setActiveTopTab(defaultTab);
    }
  }, [lockOperationForExport, activeTopTab, defaultTab]);

  useEffect(() => {
    if (isHusbandryCall && activeTopTab === "Operation") {
      setActiveTopTab(defaultTab);
    }
  }, [isHusbandryCall, activeTopTab, defaultTab]);

  // KANBAN_CARD permissions removed the active tab (e.g. role's Appointment
  // Details/Operation/Husbandry access was revoked) — fall back to the first
  // tab the user still has permission for, matching the existing tab-recovery
  // pattern above instead of leaving a hidden tab selected.
  useEffect(() => {
    if (TOP_TABS.length > 0 && !TOP_TABS.includes(activeTopTab)) {
      setActiveTopTab(TOP_TABS[0]);
    }
  }, [TOP_TABS, activeTopTab]);

  const handleChange = useCallback(
    (field) => (e) => {
      // Handle both regular input events and React Quill synthetic events
      // React Quill passes synthetic events with e.target.value
      const value = e?.target?.value !== undefined ? e.target.value : e;
      setFormValues((prev) => ({ ...prev, [field]: value }));
    },
    []
  );

  const [salesOrderApiLoading, setSalesOrderApiLoading] = useState(false);
  const [salesOrderApiError, setSalesOrderApiError] = useState(null);
  const [isClosing, setIsClosing] = useState(false);
  const [isTitleSaving, setIsTitleSaving] = useState(false);
  const isClosingRef = useRef(false);

  // Lets the Header move its actions into the floating quick-actions button while this modal covers it.
  useEffect(() => {
    if (!show) return undefined;
    setCardModalOpen(true);
    return () => setCardModalOpen(false);
  }, [show, setCardModalOpen]);
  const lastSalesOrderFetchKeyRef = useRef(null);

  // Shared by the auto-fetch effect below and by refreshSalesOrder (called after actions
  // that change the SO items server-side, e.g. generating a Work Order or PO).
  // `silent`: background refresh after a field edit — no "Loading sales order…" overlay, and a
  // failed refresh keeps the table as it is instead of clearing it.
  // Port Manager (role_id 1) / Port Operator (role_id 2) pick Marine or Husbandry in the Sales
  // Order header; the choice lives in formValues.soType and is sent as so_type.
  const canSelectSoType = ["1", "2"].includes(String(userRoleId ?? ""));
  const salesOrderSoType = canSelectSoType ? formValues?.soType || "Marine" : undefined;

  // Calls whose get_call_detail carries the sales orders (sales_order tab → subtabs, one per
  // sales order) bind the Sales Order tab from that shared snapshot — no extra request. Calls
  // without it keep using sales_order/get_so_items_by_call below.
  const callDetailSalesOrderTab = useMemo(
    () => getCallDetailSalesOrderTab(callDetailSnapshot),
    [callDetailSnapshot]
  );
  const isSalesOrderFromCallDetail = Boolean(callDetailSalesOrderTab);
  // Until the snapshot arrives it is not known which of the two sources applies.
  const isSalesOrderSourcePending = Boolean(snapshotCallId) && !callDetailSnapshot && isCallDetailLoading;
  const activeSalesOrderKey = formValues?.soActiveKey ?? "";

  const loadSalesOrder = useCallback((callId, { markKey, silent = false, soType, cardId } = {}) => {
    if (!callId) {
      if (silent) return Promise.resolve();
      setSalesOrderApiError("No call identifier available for this card.");
      setSalesOrderApiLoading(false);
      return Promise.resolve();
    }

    if (!silent) {
      setSalesOrderApiLoading(true);
      setSalesOrderApiError(null);
    }

    return salesOrderService
      .getSoItemsByCall(callId, soType, { cardId })
      .then((response) => {
        const body = response?.data;
        if (body?.status !== "success" || !body?.data) {
          if (silent) return;
          setSalesOrderApiError(
            typeof body?.message === "string" && body.message.trim()
              ? body.message
              : "Unable to load sales order data."
          );
          setFormValues((prev) => ({
            ...prev,
            salesOrderList: [],
          }));
          return;
        }
        if (markKey) lastSalesOrderFetchKeyRef.current = markKey;
        const mapped = mapSalesOrderResponse(body.data);
        setFormValues((prev) => ({ ...prev, ...mapped }));
      })
      .catch((err) => {
        const msg =
          err?.response?.data?.message ||
          err?.response?.data?.error ||
          err?.message ||
          "Failed to load sales order.";
        if (silent) return;
        setSalesOrderApiError(typeof msg === "string" ? msg : "Failed to load sales order.");
        setFormValues((prev) => ({
          ...prev,
          salesOrderList: [],
        }));
      })
      .finally(() => {
        if (!silent) setSalesOrderApiLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!show) {
      lastSalesOrderFetchKeyRef.current = null;
      return;
    }
    if (activeTopTab !== "Sales Order") {
      lastSalesOrderFetchKeyRef.current = null;
      return;
    }
    if (isSalesOrderSourcePending || isSalesOrderFromCallDetail) return;

    const callIdRaw = card?.call_id ?? card?.callId;
    const callId = callIdRaw === undefined || callIdRaw === null ? "" : String(callIdRaw).trim();
    if (!callId) {
      setSalesOrderApiError("No call identifier available for this card.");
      setSalesOrderApiLoading(false);
      return;
    }

    const key = `${card?.id ?? ""}:${callId}:${salesOrderSoType ?? ""}`;
    if (lastSalesOrderFetchKeyRef.current === key) return;

    loadSalesOrder(callId, { markKey: key, soType: salesOrderSoType, cardId: card?.id });
  }, [
    show,
    activeTopTab,
    card?.call_id,
    card?.callId,
    card?.id,
    loadSalesOrder,
    salesOrderSoType,
    isSalesOrderSourcePending,
    isSalesOrderFromCallDetail,
  ]);

  // get_call_detail source: the open sales order (soActiveKey; default the is_main one, else the
  // first) is mapped into the same form fields get_so_items_by_call fills, and every sales order's
  // header summary goes to soSalesOrders for the Sales Order accordion. Re-runs when the snapshot
  // is refetched (refreshSalesOrder) or another sales order is opened.
  useEffect(() => {
    if (!show || activeTopTab !== "Sales Order" || !callDetailSalesOrderTab) return;
    const orders = getCallDetailSalesOrders(callDetailSalesOrderTab);
    const active =
      orders.find((s) => salesOrderSubtabKey(s) === activeSalesOrderKey) ||
      orders.find((s) => Number(s.is_main) === 1) ||
      orders[0] ||
      null;
    const mapped = mapSalesOrderResponse(
      active ? salesOrderSubtabToApiData(active, callDetailSalesOrderTab) : null
    );
    setFormValues((prev) => ({
      ...prev,
      ...mapped,
      soSalesOrders: orders.map(summarizeSalesOrderSubtab),
      soActiveKey: active ? salesOrderSubtabKey(active) : "",
    }));
    setSalesOrderApiError(null);
  }, [show, activeTopTab, callDetailSalesOrderTab, activeSalesOrderKey]);

  // Re-fetches the current call's sales order items — used after actions that mutate SO
  // items server-side (e.g. sales_order/generate_work_order) so the table reflects the
  // updated Work Order No. / wo_status without requiring the tab to be closed and reopened.
  // Pass { silent: true } after plain field edits so the table doesn't flash the loading overlay.
  const refreshSalesOrder = useCallback(async ({ silent = false } = {}) => {
    if (isSalesOrderFromCallDetail) {
      if (!silent) setSalesOrderApiLoading(true);
      try {
        await refetchCallDetailSnapshot();
      } finally {
        if (!silent) setSalesOrderApiLoading(false);
      }
      return;
    }
    const callIdRaw = card?.call_id ?? card?.callId;
    const callId = callIdRaw === undefined || callIdRaw === null ? "" : String(callIdRaw).trim();
    const key = `${card?.id ?? ""}:${callId}:${salesOrderSoType ?? ""}`;
    return loadSalesOrder(callId, { markKey: key, silent, soType: salesOrderSoType, cardId: card?.id });
  }, [
    card?.call_id,
    card?.callId,
    card?.id,
    loadSalesOrder,
    salesOrderSoType,
    isSalesOrderFromCallDetail,
    refetchCallDetailSnapshot,
  ]);

  const [isSavingGeneral, setIsSavingGeneral] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  // Add mode starts with an empty body; the Templates popover's accent bar reveals it.
  const [isFormRevealed, setIsFormRevealed] = useState(false);
  const groCardViewRef = useRef(null);

  useEffect(() => {
    if (show && isAddMode) {
      setHasSubmitted(false);
      setIsFormRevealed(false);
    }
  }, [show, isAddMode]);

  const handleRevealForm = useCallback(() => setIsFormRevealed(true), []);
  const handleHideForm = useCallback(() => setIsFormRevealed(false), []);

  // Lock background scroll while the modal is open so the board behind it can't
  // be scrolled out from under the fixed overlay.
  useEffect(() => {
    if (!show) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [show]);

  const handleCallFileCreatedSuccess = useCallback(
    async () => {
      notify("Call file created successfully.", "success");
      await onBoardRefresh?.();
      close();
    },
    [close, onBoardRefresh]
  );

  useEffect(() => {
    if (!show) {
      isClosingRef.current = false;
      setIsClosing(false);
    }
  }, [show]);

  const validateGroCardBeforeAction = useCallback(() => {
    if (!isGROVariant || isCustomVariant) return true;
    const message = groCardViewRef.current?.validate?.();
    if (message) {
      notify(message, "warn");
      return false;
    }
    return true;
  }, [isGROVariant, isCustomVariant]);

  const handleUpdate = useCallback(() => {
    if (!validateGroCardBeforeAction()) return;
    // TODO: Add API call to update card
    // NOTE: topbarColor is visual only - never save it to card.color
    // card.color must remain fixed and unchanged
    close();
  }, [close, validateGroCardBeforeAction]);

  const addModeSaveProps = useMemo(
    () =>
      isAddMode
        ? {
          onSave: handleCallFileCreatedSuccess,
          isSavingGeneral,
          hasSubmitted,
          setHasSubmitted,
          setIsSavingGeneral,
        }
        : {
          onSave: undefined,
          isSavingGeneral: false,
          hasSubmitted: false,
          setHasSubmitted: () => { },
          setIsSavingGeneral: () => { },
        },
    [isAddMode, handleCallFileCreatedSuccess, isSavingGeneral, hasSubmitted]
  );

  const handleTopTabChange = useCallback((tab) => {
    setActiveTopTab(tab);
  }, []);

  const [isAdvancingStage, setIsAdvancingStage] = useState(false);
  const isDaCardContext = isDAVariant || isDABoard;
  // Local fallback for reached_date since api/da/update_status doesn't persist it yet
  // (backend gap) — see useDaLocalReachedDates and handleDaTimelineStepClick below.
  const setDaLocalReachedDate = useDaLocalReachedDates((s) => s.setReachedDate);
  // Bumped whenever api/da/advance_stage succeeds (footer stepper or the header sticker
  // picker) so DA.jsx's Summary-tab Status Timeline (a separate fetch of
  // api/da/status_timeline/{call_id}) refetches immediately instead of only on next open.
  const [daStatusRefreshToken, setDaStatusRefreshToken] = useState(0);
  // SalesOrderList's SO-approval email send / client-decision Approve-Reject buttons
  // (da_send_action_email, da_record_client_decision) advance the real backend status
  // outside handleDaTimelineStepClick, so they used to only refresh their own local
  // daHeaderStatusTimeline fetch — leaving DA.jsx's Summary-tab Status Timeline stale
  // (same api/da/status_timeline data) until the card was closed and reopened. Passed down
  // as onDaStatusRefresh so those flows can bump the same token handleDaTimelineStepClick uses.
  const bumpDaStatusRefreshToken = useCallback(() => setDaStatusRefreshToken((t) => t + 1), []);
  // Backend gap confirmed (2026-08-14): get_full_board still doesn't reflect a card's
  // advance_stage move — the card comes back in its pre-move column even though advance_stage
  // itself returned status:true. Remember the last successful move for THIS card in-memory
  // (no extra API call — we already have targetColumnId from the advance_stage response) so
  // handleClose can re-apply it after the close-refetch overwrites board state wholesale.
  const lastDaMoveRef = useRef(null);
  // Bumped on every close so SalesOrderList refetches its soActionState (Column 4 "SO Sent for
  // approval" Send/Approve/Reject state — see its own declaration) from api/da/action_state on
  // reopen too, not only on a full page refresh.
  const [soActionStateResetToken, setSoActionStateResetToken] = useState(0);

  const handleClose = useCallback(async () => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    setIsClosing(true);
    try {
      if (onBoardRefresh) {
        await onBoardRefresh();
      } else {
        await kanbanBoardService.getFullBoard(boardId ?? 1);
      }
    } catch {
    } finally {
      if (lastDaMoveRef.current?.cardId === card?.id && moveCardToColumn) {
        moveCardToColumn(lastDaMoveRef.current.cardId, lastDaMoveRef.current.targetColumnId);
      }
      setSoActionStateResetToken((t) => t + 1);
      close();
      isClosingRef.current = false;
      setIsClosing(false);
    }
  }, [close, onBoardRefresh, boardId, card?.id, moveCardToColumn]);

  // Calculate current step from current column (supports sub-columns when columnOrder from DAdata).
  // get_full_board is the source of truth for the card's column now that api/da/advance_stage
  // persists it there — no separate api/da/card/{call_id} lookup needed.
  const currentStep = useMemo(() => {
    if (!currentColumn) return null;
    return getStepNumberFromColumnId(currentColumn.id, columns, columnOrder);
  }, [currentColumn, columns, columnOrder]);

  const handleStepClick = useCallback((stepLabel, stepNumber) => {
    if (!card?.id) return;
    if (!validateGroCardBeforeAction()) return;

    // Allow jumping to any step directly; only block clicking the current step itself
    if (currentStep !== null && stepNumber === currentStep) {
      return;
    }

    const targetColumnId = getColumnIdFromStepLabel(stepLabel, columns, columnOrder);
    if (!targetColumnId) return;

    // DA cards persist via api/da/advance_stage; other boards via kanban_card/move_card, the
    // same endpoint the board's drag-and-drop uses (useKanbanDnD), so the move survives the
    // board refetch handleClose runs.
    if (isDaCardContext) {
      const callIdRaw = card?.call_id ?? card?.callId;
      const callId = callIdRaw != null ? String(callIdRaw).trim() : "";
      if (!callId || isAdvancingStage) return;

      setIsAdvancingStage(true);
      daService.advanceStage({ cards: [{ call_id: Number(callId), card_id: Number(card.id) }], column_id: targetColumnId })
        .then(({ data }) => {
          if (data?.status) {
            setDaStatusRefreshToken((t) => t + 1);
            lastDaMoveRef.current = { cardId: card.id, targetColumnId };
            if (moveCardToColumn) moveCardToColumn(card.id, targetColumnId);
          } else {
            notify(data?.message || "Failed to move card to that stage.", "error");
          }
        })
        .catch((err) => {
          notify(err?.response?.data?.message || "Failed to move card to that stage.", "error");
        })
        .finally(() => setIsAdvancingStage(false));
      return;
    }

    if (isAdvancingStage) return;
    const previousColumnId = currentColumn?.id;
    if (moveCardToColumn) moveCardToColumn(card.id, targetColumnId);
    setIsAdvancingStage(true);
    kanbanBoardService.moveCard({ card_id: card.id, to_column_id: targetColumnId })
      .catch((err) => {
        if (moveCardToColumn && previousColumnId) moveCardToColumn(card.id, previousColumnId);
        notify(err?.response?.data?.message || "Failed to move card to that stage.", "error");
      })
      .finally(() => setIsAdvancingStage(false));
  }, [moveCardToColumn, card?.id, card?.call_id, card?.callId, columns, columnOrder, currentStep, currentColumn?.id, isDaCardContext, isAdvancingStage, validateGroCardBeforeAction]);

  // Non-GRO: topbar tracks card.color when it changes (visual only).
  useEffect(() => {
    if (!show || isAddMode || isGROStyleView) return;
    if (card?.color) {
      setTopbarColor(card.color);
    }
  }, [show, card?.id, card?.color, isAddMode, isGROStyleView]);

  // Deep-link stub cards (card.color absent — see cardMetaFromSnapshot above)
  // only learn their real color once get_call_detail resolves; the effect
  // above never fires for them since card.color never becomes truthy.
  useEffect(() => {
    if (!show || isAddMode || isGROStyleView) return;
    if (card?.color) return;
    if (cardMetaFromSnapshot?.color) {
      setTopbarColor(normalizeHexColor(cardMetaFromSnapshot.color, DEFAULT_ACCENT_COLOR));
    }
  }, [show, card?.id, card?.color, isAddMode, isGROStyleView, cardMetaFromSnapshot]);

  // GRO / custom clearance task card: header color from get_call_detail_by_id (call.card_color),
  // falling back to the default emerald until it arrives or when the API sends none.
  useEffect(() => {
    if (!show || isAddMode || !isGROStyleView) return;
    // API color first; while loading, the board card's own color (same card_color), so the
    // header doesn't flash the emerald default before the API color lands.
    setTopbarColor(resolveGroHeaderHex(groHeaderMeta?.color, card?.color));
  }, [show, card?.id, card?.color, isAddMode, isGROStyleView, groHeaderMeta?.color]);

  // Keep the title editor in step with the API title once it lands.
  useEffect(() => {
    if (!isGROStyleView || !groHeaderMeta?.title) return;
    setFormValues((prev) =>
      prev.cardTitle === groHeaderMeta.title ? prev : { ...prev, cardTitle: groHeaderMeta.title }
    );
  }, [isGROStyleView, groHeaderMeta?.title]);

  // Everything else uses card's unique color
  const accentColor = useMemo(() => card?.color || DEFAULT_ACCENT_COLOR, [card?.color]);

  // Topbar color: add mode → formValues.cardColor (create_call_file). View → POST kanban_card/update_card_color when onBoardRefresh is set, then patch board state (no full refetch).
  const handleTopbarCardTypeChange = useCallback(
    (cardTypeId, meta) => {
      if (isAddMode) {
        setFormValues((prev) => ({
          ...prev,
          card_type_id: cardTypeId,
          type_name: meta.type_name,
          type_color_code: meta.color_code,
          type_icon_name: meta.icon_name,
        }));
        return;
      }
      const cardIdRaw = card?.id ?? card?.card_id;
      if (cardIdRaw == null || String(cardIdRaw).trim() === "") return;
      patchCardType?.(String(cardIdRaw).trim(), cardTypeId, meta);
    },
    [isAddMode, card?.id, card?.card_id, patchCardType]
  );

  const handleTopbarTemplateChange = useCallback((templateId, templateName) => {
    setFormValues((prev) => ({
      ...prev,
      template_id: templateId,
      template_name: templateName,
    }));
  }, []);

  const handleTopbarCardTagChange = useCallback(
    (tagId, meta) => {
      if (isAddMode) {
        setFormValues((prev) => ({
          ...prev,
          card_tag_id: tagId,
          tag_id: tagId,
          tag_name: meta.name,
        }));
        return;
      }
      const cardIdRaw = card?.id ?? card?.card_id;
      if (cardIdRaw == null || String(cardIdRaw).trim() === "") return;
      patchCardTag?.(String(cardIdRaw).trim(), tagId, meta);
    },
    [isAddMode, card?.id, card?.card_id, patchCardTag]
  );

  const handleTopbarCardBlockerChange = useCallback(
    (blockerId, meta) => {
      if (isAddMode) {
        setFormValues((prev) => ({
          ...prev,
          card_blocker_id: blockerId,
          blocker_id: blockerId,
          blocker_name: meta.name,
          blocker_color_code: meta.color_code,
          blocker_icon_name: meta.icon_name,
        }));
        return;
      }
      const cardIdRaw = card?.id ?? card?.card_id;
      if (cardIdRaw == null || String(cardIdRaw).trim() === "") return;
      patchCardBlocker?.(String(cardIdRaw).trim(), blockerId, meta);
    },
    [isAddMode, card?.id, card?.card_id, patchCardBlocker]
  );

  const handleTopbarCardStickerChange = useCallback(
    (stickerId, meta) => {
      if (isAddMode) {
        setFormValues((prev) => ({
          ...prev,
          card_sticker_id: stickerId,
          sticker_id: stickerId,
          sticker_name: meta.name,
          sticker_color_code: meta.color_code,
          sticker_icon_name: meta.icon_name,
        }));
        return;
      }
      const cardIdRaw = card?.id ?? card?.card_id;
      if (cardIdRaw == null || String(cardIdRaw).trim() === "") return;
      patchCardSticker?.(String(cardIdRaw).trim(), stickerId, meta);

      // DA cards: a sticker's name matches a board column/status name (e.g. "Ops
      // completed") — picking that sticker means "this stage is done", so it advances
      // the DA to the *next* column in sequence (not to the matching column itself,
      // that's the footer stepper's jump-to-step behavior) via the same
      // api/da/advance_stage call, and bumps the token that makes the Summary tab's
      // Status Timeline refetch immediately.
      if (isDaCardContext) {
        setDaStatusRefreshToken((t) => t + 1);
        const callIdRaw = card?.call_id ?? card?.callId;
        const callId = callIdRaw != null ? String(callIdRaw).trim() : "";
        const targetColumnId = getNextColumnIdAfterStepLabel(meta?.name, columns, columnOrder);
        if (!callId || !targetColumnId || isAdvancingStage) return;

        setIsAdvancingStage(true);
        daService.advanceStage({ cards: [{ call_id: Number(callId), card_id: Number(card.id) }], column_id: targetColumnId })
          .then(({ data }) => {
            if (data?.status) {
              setDaStatusRefreshToken((t) => t + 1);
              lastDaMoveRef.current = { cardId: card.id, targetColumnId };
              if (moveCardToColumn) moveCardToColumn(card.id, targetColumnId);
            } else {
              notify(data?.message || "Failed to move card to that stage.", "error");
            }
          })
          .catch((err) => {
            notify(err?.response?.data?.message || "Failed to move card to that stage.", "error");
          })
          .finally(() => setIsAdvancingStage(false));
      }
    },
    [isAddMode, card?.id, card?.card_id, card?.call_id, card?.callId, patchCardSticker, isDaCardContext, columns, columnOrder, isAdvancingStage, moveCardToColumn]
  );

  // DA Summary tab's Status Timeline: clicking the "current" step's round marker moves the
  // DA forward to the NEXT step (see nextStep in StatusTimelineSection, DA.jsx — sending the
  // current step's own label is a no-op since it's already that status). api/da/status_timeline
  // is a separate, more granular list than the board's own columns (e.g. "To be sent for SRF"
  // has no matching column), so this always calls api/da/update_status with { call_id,
  // status_id } — response is { status: true, sticker_id, status_id, status_name } on
  // success or { status: false, message } on failure. reached_date isn't part of this
  // contract (backend doesn't persist it), so it's stamped locally only, keyed by the step's
  // label — the timeline row's own display of this value comes from that local fallback, see
  // reached_date in mapStatusTimelineResponse / useDaLocalReachedDates.
  // When the step's label *also* matches one of the board's columns (e.g. "Ops completed"), it
  // additionally calls api/da/advance_stage — same direct-match lookup the footer stepper's
  // jump-to-step uses (see handleStepClick above) — so the card's board column moves in step
  // with the timeline instead of only the timeline updating.
  const handleDaTimelineStepClick = useCallback(
    (target) => {
      // Matches isDaVerifyContext (DA.jsx / SalesOrderList.jsx's header action button use
      // isDAModule || isDaCardContext to decide whether to show DA status controls at all) —
      // this guard used to check isDaCardContext alone, which silently no-op'd the click on
      // DA-style department boards (Jubail Operations, Rastanura-Dammam, etc.) reached via
      // isDAModule's route match but not flagged isDaCardContext (not boardId "3" and not an
      // explicit "da" card variant).
      // Zamil Marine cards (Jubail Marine board) match none of the DA flags above; their workflow name marks them.
      const isZamilMarineWorkflowCard = ZAMIL_MARINE_WORKFLOW_PATTERN.test(card?.workflow_name ?? "");
      if (!(isDaCardContext || isDAModule || isPortOperatorDAAccess || isZamilMarineWorkflowCard) || isAdvancingStage) return;
      const statusId = target?.statusId;
      const statusName = target?.label;
      const callIdRaw = card?.call_id ?? card?.callId;
      const callId = callIdRaw != null ? String(callIdRaw).trim() : "";
      if (!callId || !statusName) return;
      // skipStatusUpdate callers (Approve/Reject) never go through the update_status branch
      // below, which is the only place statusId is actually used — so a missing statusId (e.g.
      // api/da/da_record_client_decision's real response omits it, same doc-mismatch already
      // confirmed for da_send_action_email) must not block the column move here.
      if (!target?.skipStatusUpdate && statusId == null) return;

      const reachedDate = formatNowForApi();

      // Actually moves the card's board column (api/da/advance_stage) once the granular DA
      // status side is settled. Split out so skipStatusUpdate below can reach it directly
      // without going through api/da/update_status again first.
      const moveBoardColumn = ({ forceLocalOnFailure = false } = {}) => {
        const targetColumnId = getColumnIdFromStepLabel(statusName, columns, columnOrder);
        if (!targetColumnId) return undefined;

        // rememberForClose controls lastDaMoveRef (see its own declaration) — handleClose
        // re-applies whatever's remembered there after its close-time board refetch, which is
        // exactly what a REAL advance_stage success needs (backend confirmed the move but
        // sometimes fails to persist it, so it must survive the refetch). The "invalid column"
        // simulated move below is different — the backend never actually accepted it, so it
        // must NOT be remembered: closing and reopening should let the refetch show the card's
        // true (unmoved) column again, per request 2026-09-11.
        const applyLocalMove = (rememberForClose) => {
          setDaStatusRefreshToken((t) => t + 1);
          if (rememberForClose) lastDaMoveRef.current = { cardId: card.id, targetColumnId };
          if (moveCardToColumn) moveCardToColumn(card.id, targetColumnId);
        };

        return daService.advanceStage({ cards: [{ call_id: Number(callId), card_id: Number(card.id) }], column_id: targetColumnId })
          .then(({ data: advanceData }) => {
            if (!advanceData?.status) {
              // Confirmed backend gap on multi-workflow boards (Jubail/18): advance_stage
              // sometimes rejects an otherwise-correct column_id as "invalid column" — see
              // open_issue_da_advance_stage_invalid_column_multi_workflow_board. Approve/Reject
              // (forceLocalOnFailure) move the card on the board locally anyway so staff at
              // least see it land on the right step; per request 2026-09-11.
              if (forceLocalOnFailure) applyLocalMove(false);
              return;
            }
            applyLocalMove(true);

            // advance_stage's current_stage (when present) carries the stage's own sticker —
            // reverting (the timeline's "done" round) sometimes comes back with no
            // current_sticker_id/sticker_id, so fall back to matching a board sticker by
            // name against the target status label ourselves (same name-match convention
            // handleTopbarCardStickerChange already relies on for forward moves).
            const stageStickerId =
              advanceData.current_stage?.current_sticker_id ?? advanceData.current_stage?.sticker_id;
            const cardIdRaw = card?.id ?? card?.card_id;
            if ((stageStickerId == null || String(stageStickerId).trim() === "") && boardId && cardIdRaw != null) {
              kanbanBoardService.getCardStickersByBoard(boardId)
                .then(({ data: stickerBody }) => {
                  const list = unwrapListFromApi(stickerBody, ["card_stickers", "stickers"]).map(normalizeBoardCardStickerRow);
                  const match = list.find((s) => normalizeLabelForMatch(s.name) === normalizeLabelForMatch(statusName));
                  if (match?.id) {
                    patchCardSticker?.(String(cardIdRaw).trim(), match.id, {
                      name: match.name,
                      color_code: match.color_code,
                      icon_name: match.iconKey,
                    });
                  }
                })
                .catch(() => {});
            }
          })
          .catch((err) => {
            if (forceLocalOnFailure) {
              applyLocalMove(false);
              return;
            }
            throw err;
          });
      };

      setIsAdvancingStage(true);

      // SalesOrderList's Approve/Reject decision handlers (handleApproveDaClientDecision /
      // handleRejectDaClientDecision) already advanced the granular DA status server-side via
      // api/da/da_record_client_decision before calling this — calling api/da/update_status
      // again here with that same (now-current) status_id was a no-op the backend rejected
      // (data.status false, "no next status"), which silently returned before ever reaching
      // advanceStage below, so Approve/Reject never actually moved the board column. skipStatusUpdate
      // goes straight to the column move instead.
      if (target?.skipStatusUpdate) {
        Promise.resolve(moveBoardColumn({ forceLocalOnFailure: true }))
          .finally(() => setIsAdvancingStage(false));
        return;
      }

      daService.updateStatus({ call_id: callId, status_id: statusId })
        .then(({ data }) => {
          if (!data?.status) {
            notify(data?.message || "Failed to move card to that stage.", "error");
            return;
          }
          // Backend doesn't persist reached_date yet — remember it locally so the
          // timeline can still show a completion date/time until that's fixed.
          setDaLocalReachedDate(callId, statusName, reachedDate);
          setDaStatusRefreshToken((t) => t + 1);

          // SalesOrderList's Verify checkbox / header button reuse this same handler purely
          // to bump the DA status (see its onAdvanceDaStage calls) — they pass skipCardMove
          // so ticking Verify doesn't also physically move the card to a different board
          // column mid-edit (that side effect is only wanted for DA.jsx's own clickable
          // Status Timeline, where moving the card IS the point of the click).
          if (target?.skipCardMove) return undefined;

          return moveBoardColumn();
        })
        .catch((err) => {
          notify(err?.response?.data?.message || "Failed to move card to that stage.", "error");
        })
        .finally(() => setIsAdvancingStage(false));
    },
    [isDaCardContext, isDAModule, isPortOperatorDAAccess, card, isAdvancingStage, columns, columnOrder, moveCardToColumn, setDaLocalReachedDate, boardId, patchCardSticker]
  );

  const handleTopbarColorChange = useCallback(
    (newColor) => {
      const normalized = normalizeHexColor(newColor, DEFAULT_ACCENT_COLOR);

      setTopbarColor(normalized);
      if (isAddMode) {
        setFormValues((prev) => ({ ...prev, cardColor: normalized }));
        return;
      }

      // GRO / custom clearance task cards: header color is bound from get_call_detail_by_id
      // (call.card_color) — keep that in step so a re-bind doesn't revert the saved color.
      const previousColor = isGROStyleView
        ? resolveGroHeaderHex(groHeaderMeta?.color, card?.color)
        : card?.color || DEFAULT_ACCENT_COLOR;

      const cardIdRaw = card?.id ?? card?.card_id;
      if (cardIdRaw == null || String(cardIdRaw).trim() === "") {
        notify("Cannot save card color: missing card id.", "error");
        setTopbarColor(previousColor);
        return;
      }

      const id = String(cardIdRaw).trim();
      const applyLocal = () => {
        patchCardColor?.(id, normalized);
        if (isGROStyleView) {
          setGroHeaderMeta((prev) =>
            prev?.cardKey === groHeaderCardKey
              ? { ...prev, color: normalized }
              : { cardKey: groHeaderCardKey, title: null, color: normalized }
          );
        }
      };

      if (!onBoardRefresh) {
        applyLocal();
        return;
      }

      kanbanBoardService
        .updateCardColor({
          card_id: id,
          card_color: normalized,
        })
        .then((res) => {
          const body = res?.data;
          if (body && typeof body === "object" && body.status === "error") {
            const msg =
              typeof body.message === "string" && body.message.trim()
                ? body.message
                : "Could not update card color.";
            throw new Error(msg);
          }
          applyLocal();
        })
        .catch((err) => {
          setTopbarColor(previousColor);
          const msg =
            err?.response?.data?.message ||
            err?.response?.data?.error ||
            err?.message ||
            "Could not update card color.";
          notify(typeof msg === "string" ? msg : "Could not update card color.", "error");
        });
    },
    [
      isAddMode,
      isGROStyleView,
      groHeaderMeta?.color,
      groHeaderCardKey,
      card?.id,
      card?.card_id,
      card?.color,
      onBoardRefresh,
      patchCardColor,
    ]
  );

  const handleTopbarTitleCommit = useCallback(
    (newTitle) => {
      if (isAddMode) return;

      const trimmed = String(newTitle ?? "").trim();
      const previousTitle = topbarCard?.title || "";

      if (!trimmed) {
        notify("Card title cannot be empty.", "error");
        setFormValues((prev) => ({ ...prev, cardTitle: previousTitle }));
        return;
      }
      if (trimmed === previousTitle.trim()) {
        setFormValues((prev) => ({ ...prev, cardTitle: trimmed }));
        return;
      }

      const cardIdRaw = card?.id ?? card?.card_id;
      if (cardIdRaw == null || String(cardIdRaw).trim() === "") {
        notify("Cannot save card title: missing card id.", "error");
        setFormValues((prev) => ({ ...prev, cardTitle: previousTitle }));
        return;
      }

      const id = String(cardIdRaw).trim();
      setIsTitleSaving(true);
      kanbanBoardService
        .updateCardTitle({ card_id: id, title: trimmed })
        .then((res) => {
          const body = res?.data;
          if (body && typeof body === "object" && body.status === "error") {
            const msg =
              typeof body.message === "string" && body.message.trim()
                ? body.message
                : "Could not update card title.";
            throw new Error(msg);
          }
          patchCardTitle?.(id, trimmed);
          setGroHeaderMeta((prev) => (prev?.title ? { ...prev, title: trimmed } : prev));
          setFormValues((prev) => ({ ...prev, cardTitle: trimmed }));
          notify("Card title updated.", "success");
        })
        .catch((err) => {
          setFormValues((prev) => ({ ...prev, cardTitle: previousTitle }));
          const msg =
            err?.response?.data?.message ||
            err?.response?.data?.error ||
            err?.message ||
            "Could not update card title.";
          notify(typeof msg === "string" ? msg : "Could not update card title.", "error");
        })
        .finally(() => setIsTitleSaving(false));
    },
    [isAddMode, card?.id, card?.card_id, topbarCard?.title, patchCardTitle]
  );

  const ownerInitial = useMemo(
    () => formValues.owner?.[0]?.toUpperCase() || "N",
    [formValues.owner]
  );

  // Only the default tab body is gated by isFormRevealed; the specialised card views render immediately.
  const isDefaultCardBody =
    !isSubTaskCard &&
    !isTaxiBoatVariant &&
    !isDriverStyleView &&
    !isMWPVariant &&
    !isDecidingGroExportView &&
    !isGROStyleView;
  const showTemplateHint = isAddMode && isDefaultCardBody && !isFormRevealed;

  if (!show) return null;

  return (
    <CallDetailContext.Provider value={callDetailContextValue}>
    <div className="cardform-overlay">
      <div className={`cardform-panel ${isAddMode ? 'add-mode' : ''}`}>
        <TopBar
          card={topbarCard}
          topbarColor={topbarColor}
          onClose={handleClose}
          closeLoading={isClosing}
          isAddMode={isAddMode}
          isSubTaskCard={isSubTaskCard}
          onColorChange={handleTopbarColorChange}
          onTitleCommit={handleTopbarTitleCommit}
          titleSaving={isTitleSaving}
          formValues={formValues}
          handleChange={handleChange}
          boardId={boardId}
          onCardTypeChange={handleTopbarCardTypeChange}
          onCardTagChange={handleTopbarCardTagChange}
          onCardBlockerChange={handleTopbarCardBlockerChange}
          onCardStickerChange={handleTopbarCardStickerChange}
          onTemplateChange={handleTopbarTemplateChange}
          onRevealForm={handleRevealForm}
          onHideForm={handleHideForm}
          showTemplateHint={showTemplateHint}
        />
        {isSubTaskCard ? (
          <TaskCardDetailView card={card} onClose={handleClose} />
        ) : isTaxiBoatVariant ? (
          <TaxiBoatCardView card={card} userRoleId={userRoleId} />
        ) : isDriverStyleView ? (
          <DriverCardView card={card} variant={effectiveVariant} />
        ) : isMWPVariant ? (
          <MWPCardView card={card} />
        ) : isDecidingGroExportView ? (
          <GroCardViewSkeleton />
        ) : isGROStyleView ? (
          isCustomVariant ? (
            <CustomCardView
              ref={groCardViewRef}
              card={card}
              userRoleId={userRoleId}
              onHeaderMetaChange={handleGroHeaderMetaChange}
            />
          ) : isCoordinatorTransport ? (
            <CoordinatorTransportCardView
              key={card?.id ?? card?.card_id}
              cardData={card}
              cardColor={topbarColor}
            />
          ) : (
            <GROCardView
              ref={groCardViewRef}
              card={card}
              mode="gro"
              userRoleId={userRoleId}
              prefetchedDetail={groPrefetchedDetail}
              onHeaderMetaChange={handleGroHeaderMetaChange}
            />
          )
        ) : (
          <>
            {!isAddMode && !isMWPVariant && !isGROStyleView && !isTemplateTabsPending && (
              <TopTabs
                tabs={TOP_TABS}
                activeTab={activeTopTab}
                onTabChange={handleTopTabChange}
                enabledTabs={ENABLED_TABS}
                tabLabels={topTabLabels}
              />
            )}
            {templateTabLoadFailed && (
              <div
                className="cardform-template-error"
                role="alert"
                style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 16px", color: "#b42318", fontSize: 13 }}
              >
                <span>Couldn&apos;t load this card&apos;s template, so the default tabs are shown.</span>
                <button type="button" className="btn btn-sm btn-outline-danger" onClick={refetchCallDetailSnapshot}>
                  Retry
                </button>
              </div>
            )}
            {isTemplateTabsPending && (
              <CardFormLoadingSkeleton accentColor={accentColor} />
            )}
            {!isMWPVariant &&
              !isGROStyleView &&
              !isTemplateTabsPending &&
              (!isAddMode || isFormRevealed) &&
              renderTabContent(
                activeTopTab,
                card,
                formValues,
                handleChange,
                ownerInitial,
                isAddMode,
                isSimplifiedMode,
                isDAModule,
                addModeSaveProps,
                salesOrderApiLoading || (activeTopTab === "Sales Order" && isSalesOrderSourcePending),
                salesOrderApiError,
                refetchCallDetailSnapshot,
                daStatusRefreshToken,
                handleDaTimelineStepClick,
                isAdvancingStage,
                showLaunchHire,
                // Widened (vs. the narrow isDaCardContext used by the footer stepper/sticker
                // handlers above) so SalesOrderList's own isDaVerifyContext — which only gates
                // its own DA-specific table Action column, decision buttons, and email/invoice
                // modals — also picks up Port Operator's scoped Jubail DA access.
                isDaCardContext || isPortOperatorDAAccess,
                refreshSalesOrder,
                bumpDaStatusRefreshToken,
                boardId,
                currentStep,
                stepLabels,
                soActionStateResetToken,
                handleClose,
                templateTabById,
                callDetailSnapshot,
                { crewCoordinators, onCrewCoordinatorsChange: setCrewCoordinators }
              )}
          </>
        )}
        {!isAddMode && !isMWPVariant && !isSubTaskCard && (
          <CardFormFooter
            accentColor={accentColor}
            onUpdate={handleUpdate}
            activeStep={currentStep || 1}
            completedSteps={currentStep && currentStep > 1 ? currentStep - 1 : 0}
            activeTab={activeTopTab}
            onStepClick={handleStepClick}
            currentStep={currentStep}
            isSimplifiedMode={isSimplifiedMode}
            isDriverMode={isDriverStyleView}
            isGROMode={isGROStyleView}
            stepLabels={stepLabels}
            totalSteps={totalSteps}
          />
        )}
      </div>
    </div>
    </CallDetailContext.Provider>
  );
}

CardForm.propTypes = {
  show: PropTypes.bool.isRequired,
  close: PropTypes.func.isRequired,
  card: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    code: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    title: PropTypes.string,
    user: PropTypes.string,
    color: PropTypes.string,
    appointmentReceivedDate: PropTypes.string,
    appointmentAcceptanceDate: PropTypes.string,
    lastPort: PropTypes.string,
    etaDate: PropTypes.string,
    etaTime: PropTypes.string,
    customsStart: PropTypes.string,
    clearanceCompletion: PropTypes.string,
    lastMovedDate: PropTypes.string,
    lastMovedTime: PropTypes.string,
  }),
  moveCardToColumn: PropTypes.func,
  columns: PropTypes.object,
  columnOrder: PropTypes.arrayOf(PropTypes.string),
  currentColumn: PropTypes.shape({
    id: PropTypes.string,
    title: PropTypes.string,
    color: PropTypes.string,
    cardIds: PropTypes.array,
  }),
  isAddMode: PropTypes.bool,
  variant: PropTypes.oneOf(["default", "driver", "hotel", "mwp", "gro", "custom", "taxi-boat"]),
  boardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onBoardRefresh: PropTypes.func,
  patchCardColor: PropTypes.func,
  patchCardTitle: PropTypes.func,
  patchCardType: PropTypes.func,
  patchCardBlocker: PropTypes.func,
  patchCardSticker: PropTypes.func,
  patchCardTag: PropTypes.func,
  initialTab: PropTypes.string,
};

export default CardForm;
