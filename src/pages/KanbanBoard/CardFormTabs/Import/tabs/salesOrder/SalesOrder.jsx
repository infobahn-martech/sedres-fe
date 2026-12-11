import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { FiChevronRight, FiFileText, FiLayers } from "react-icons/fi";
import SalesOrderList from "./SalesOrderList";
import salesOrderService from "@/services/salesOrderService";
import useAuthReducer from "@/store/AuthReducer";
import { getFirstUserRoleId } from "@/shared/helpers/groUserRoles";
import { mapSalesOrderResponse, getCallDetailSalesOrderTab } from "@/shared/helpers/mapSalesOrderResponse";
import { useSharedCallDetail } from "@/pages/KanbanBoard/CardFormTabs/shared/callDetailContext";
import { SO_TYPE_OPTIONS } from "@/pages/KanbanBoard/utils/soItemsVerification";

// Header summary of one sales order, read from the mapped get_so_items_by_call shape.
const summarizeSalesOrder = (values) => {
  const items = Array.isArray(values?.salesOrderList) ? values.salesOrderList : [];
  const grandTotalRaw = values?.soGrandTotal;
  const hasGrandTotal = grandTotalRaw != null && String(grandTotalRaw).trim() !== "";
  return {
    soNo: values?.soSoNo || "",
    status: values?.soStatus || "",
    currency: values?.soBpCurrency || "SAR",
    itemCount: items.length,
    total: hasGrandTotal ? Number(grandTotalRaw) || 0 : Number(values?.lineItemTotal) || 0,
  };
};

const formatAmount = (amount, currency) => {
  const upper = String(currency || "SAR").toUpperCase();
  const code = upper === "EURO" ? "EUR" : upper;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: code, minimumFractionDigits: 2 }).format(amount);
  } catch {
    return `${code} ${(Number(amount) || 0).toFixed(2)}`;
  }
};

const statusTone = (status) => {
  const s = String(status).toLowerCase();
  if (/approv|complet|verif|clos|paid/.test(s)) return "success";
  if (/reject|cancel|fail/.test(s)) return "danger";
  if (/draft|pend|await|open/.test(s)) return "warning";
  return "neutral";
};

function SalesOrder({
  card,
  formValues,
  handleChange,
  isSimplifiedMode = false,
  isDAModule = false,
  isDaCardContext = false,
  salesOrderApiLoading = false,
  salesOrderApiError = null,
  refreshSalesOrder,
  daStatusRefreshToken,
  onAdvanceDaStage,
  isAdvancingDaStage,
  onDaStatusRefresh,
  currentStep,
  stepLabels,
  soActionStateResetToken,
  onCloseCard,
}) {
  const cardColor = "#e2e6ff";

  const callIdRaw = card?.call_id ?? card?.callId;
  const callId = callIdRaw == null ? "" : String(callIdRaw).trim();

  // Source of the sales orders (decided the same way as CardForm): calls whose get_call_detail
  // carries them (sales_order tab → one subtab per sales order) list every sales order of the
  // call; CardForm binds the open one into formValues and their summaries into soSalesOrders.
  // Other calls keep the role-based Marine / Husbandry split over get_so_items_by_call.
  const sharedCallDetail = useSharedCallDetail(callId);
  const isSourcePending = Boolean(sharedCallDetail?.loading && !sharedCallDetail?.detail);
  const isDetailMode = Boolean(getCallDetailSalesOrderTab(sharedCallDetail?.detail));

  // Same rule CardForm uses to send so_type: only Port Manager (1) / Port Operator (2) get
  // separate Marine and Husbandry sales orders; everyone else sees the call's single SO.
  const userProfile = useAuthReducer((state) => state.userProfile);
  const canSelectSoType = ["1", "2"].includes(String(getFirstUserRoleId(userProfile) ?? ""));
  const activeType = canSelectSoType ? formValues?.soType || "Marine" : null;

  const detailOrders = Array.isArray(formValues?.soSalesOrders) ? formValues.soSalesOrders : [];
  // Panels: { key, label, soType, summary }. A call with no sales order yet still gets one panel
  // so the list (and its Add Item flow) stays reachable.
  const panels = isDetailMode
    ? detailOrders.length
      ? detailOrders.map((order, index) => ({
        key: order.key,
        label: order.label || `Sales Order ${index + 1}`,
        soType: order.soType,
        summary: order,
      }))
      : [{ key: "", label: "Sales Order 1", soType: "", summary: null }]
    : (canSelectSoType ? SO_TYPE_OPTIONS : [null]).map((type, index) => ({
      key: type ?? "",
      label: `Sales Order ${index + 1}`,
      soType: type ?? "",
      summary: null,
    }));
  const activeKey = isDetailMode ? formValues?.soActiveKey ?? "" : activeType ?? "";

  const [isActiveExpanded, setIsActiveExpanded] = useState(true);
  // Legacy mode: summaries of the panels that are not open (formValues only holds the open one).
  const [cachedSummaries, setCachedSummaries] = useState({});

  // Legacy mode: which SO type formValues currently holds — after a switch, formValues still
  // carries the previous type's data until CardForm's fetch for the new so_type finishes.
  const activeTypeRef = useRef(activeType);
  activeTypeRef.current = activeType;
  const [loadedType, setLoadedType] = useState(salesOrderApiLoading ? undefined : activeType);
  useEffect(() => {
    if (!salesOrderApiLoading) setLoadedType(activeTypeRef.current);
  }, [salesOrderApiLoading]);

  // In detail mode formValues is bound from the snapshot together with soActiveKey, so it is
  // never another sales order's data.
  const activeSummary =
    !salesOrderApiLoading && !salesOrderApiError && (isDetailMode || loadedType === activeType)
      ? summarizeSalesOrder(formValues)
      : null;

  // Legacy mode only: one read of each closed SO type so its header can show SO No / items / total.
  const isLegacyMode = !isSourcePending && !isDetailMode;
  useEffect(() => {
    if (!isLegacyMode || !canSelectSoType || !callId) return undefined;
    let cancelled = false;
    SO_TYPE_OPTIONS.filter((type) => type !== activeTypeRef.current).forEach((type) => {
      salesOrderService
        .getSoItemsByCall(callId, type)
        .then((response) => {
          const body = response?.data;
          if (cancelled || body?.status !== "success" || !body?.data) return;
          const summary = summarizeSalesOrder(mapSalesOrderResponse(body.data));
          setCachedSummaries((prev) => (prev[type] ? prev : { ...prev, [type]: summary }));
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [isLegacyMode, canSelectSoType, callId]);

  const handlePanelClick = (key) => {
    if (key === activeKey) {
      setIsActiveExpanded((open) => !open);
      return;
    }
    if (salesOrderApiLoading) return;
    setIsActiveExpanded(true);
    if (isDetailMode) {
      handleChange?.("soActiveKey")(key);
      return;
    }
    if (activeSummary) setCachedSummaries((prev) => ({ ...prev, [activeType]: activeSummary }));
    handleChange?.("soType")(key);
  };

  const renderMeta = (panel, isActive) => {
    if (isActive && salesOrderApiLoading) {
      return <span className="so-acc-meta-muted">Loading…</span>;
    }
    if (isActive && salesOrderApiError) {
      return <span className="so-acc-meta-muted is-error">Unable to load</span>;
    }
    const summary = isActive ? activeSummary : panel.summary ?? cachedSummaries[panel.key];
    if (!summary) {
      return <span className="so-acc-meta-muted">{isActive ? "" : "Click to open"}</span>;
    }
    const isEmpty = summary.itemCount === 0;
    return (
      <>
        <span className="so-acc-cell so-acc-cell--so" title={summary.soNo ? `SO No ${summary.soNo}` : undefined}>
          <FiFileText className="so-acc-cell-icon" aria-hidden="true" />
          <span className="so-acc-cell-text">{summary.soNo || "No SO number"}</span>
        </span>
        <span className={`so-acc-cell so-acc-cell--items${isEmpty ? " is-muted" : ""}`}>
          <FiLayers className="so-acc-cell-icon" aria-hidden="true" />
          {isEmpty ? "No items" : `${summary.itemCount} ${summary.itemCount === 1 ? "item" : "items"}`}
        </span>
        <span className={`so-acc-cell so-acc-cell--total${isEmpty ? " is-muted" : ""}`}>
          {formatAmount(summary.total, summary.currency)}
        </span>
        <span className="so-acc-cell so-acc-cell--status">
          {summary.status && (
            <span className={`so-acc-status so-acc-status--${statusTone(summary.status)}`}>
              <span className="so-acc-status-dot" aria-hidden="true" />
              {summary.status}
            </span>
          )}
        </span>
      </>
    );
  };

  // Rendered as one flat keyed list so the single SalesOrderList instance is moved (not
  // remounted) when the open panel changes — it keeps its state and fetches exactly as before.
  const panelNodes = panels.flatMap((panel, index) => {
    const isActive = panel.key === activeKey;
    const isOpen = isActive && isActiveExpanded;
    const headKey = `so-acc-head-${panel.key || "default"}`;
    const nodes = [
      <button
        key={headKey}
        type="button"
        className={`so-acc-head${isActive ? " is-active" : ""}${isOpen ? " is-open" : ""}`}
        aria-expanded={isOpen}
        aria-controls={isActive ? "so-acc-body" : undefined}
        disabled={!isActive && salesOrderApiLoading}
        onClick={() => handlePanelClick(panel.key)}
      >
        <span className="so-acc-chevron" aria-hidden="true">
          <FiChevronRight />
        </span>
        <span className="so-acc-index">{index + 1}</span>
        <span className="so-acc-title-group">
          <span className="so-acc-title">{panel.label}</span>
          {panel.soType && (
            <span className={`so-acc-type so-acc-type--${panel.soType.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
              {panel.soType}
            </span>
          )}
        </span>
        <span className="so-acc-meta">{renderMeta(panel, isActive)}</span>
      </button>,
    ];
    if (isActive) {
      nodes.push(
        <div key="so-acc-body" id="so-acc-body" className="so-acc-body" hidden={!isOpen}>
          <SalesOrderList
            card={card}
            formValues={formValues}
            handleChange={handleChange}
            cardColor={cardColor}
            readOnly={isSimplifiedMode}
            showPOStatus={isDAModule}
            isDAModule={isDAModule}
            isDaCardContext={isDaCardContext}
            isLoadingSalesOrder={salesOrderApiLoading}
            salesOrderError={salesOrderApiError}
            refreshSalesOrder={refreshSalesOrder}
            daStatusRefreshToken={daStatusRefreshToken}
            onAdvanceDaStage={onAdvanceDaStage}
            isAdvancingDaStage={isAdvancingDaStage}
            onDaStatusRefresh={onDaStatusRefresh}
            currentStep={currentStep}
            stepLabels={stepLabels}
            soActionStateResetToken={soActionStateResetToken}
            onCloseCard={onCloseCard}
            embedded
          />
        </div>
      );
    }
    return nodes;
  });

  return (
    <div className="operation-wrapper" style={{ "--card-color": cardColor }}>
      <div className="operation-content-container">
        <div className="operation-right">
          <div className="so-accordion">{panelNodes}</div>
        </div>
      </div>
    </div>
  );
}

SalesOrder.propTypes = {
  card: PropTypes.object,
  formValues: PropTypes.object,
  handleChange: PropTypes.func,
  isSimplifiedMode: PropTypes.bool,
  isDAModule: PropTypes.bool,
  isDaCardContext: PropTypes.bool,
  salesOrderApiLoading: PropTypes.bool,
  salesOrderApiError: PropTypes.oneOfType([PropTypes.string, PropTypes.oneOf([null])]),
  refreshSalesOrder: PropTypes.func,
  daStatusRefreshToken: PropTypes.number,
  onAdvanceDaStage: PropTypes.func,
  isAdvancingDaStage: PropTypes.bool,
  onDaStatusRefresh: PropTypes.func,
  currentStep: PropTypes.number,
  stepLabels: PropTypes.arrayOf(PropTypes.string),
  soActionStateResetToken: PropTypes.number,
  onCloseCard: PropTypes.func,
};

export default SalesOrder;
