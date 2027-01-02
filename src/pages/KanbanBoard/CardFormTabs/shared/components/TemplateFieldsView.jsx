import PropTypes from "prop-types";
import { useContext, useEffect, useMemo, useState } from "react";
import { FiEye } from "react-icons/fi";
import {
  DetailBox,
  DetailChips,
  DetailRow,
} from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/appointment/GeneralViewAppointmentDetails";
import TemplateStageForm from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/operation/TemplateStageForm";
import { CallDetailContext } from "@/pages/KanbanBoard/CardFormTabs/shared/callDetailContext";
import { isChandlingBoard } from "@/pages/KanbanBoard/CardFormTabs/shared/utils/isChandlingBoard";
import OperationTabs from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/operation/components/OperationTabs";
import {
  buildTemplateFieldDisplay,
  flattenTimeObjects,
  normalizeTemplateTabs,
  sortTemplateFields,
} from "../utils/callDetailTemplate";
import { DeliveryTimeline } from "@/pages/KanbanBoard/components/delivery/DeliveryTimes";
import useDependentFieldOptions from "../hooks/useDependentFieldOptions";

const openFile = (url) => {
  if (!url) return;
  window.open(url, "_blank", "noopener,noreferrer");
};

const renderDisplayValue = (display) => {
  switch (display.kind) {
    case "text":
      return display.text;
    case "list":
      return <DetailChips items={display.items.filter(Boolean)} />;
    case "file":
      return (
        <div className="detail-attachment-row">
          <span className="detail-attachment-name">{display.fileName}</span>
          <button
            type="button"
            className="detail-attachment-view-btn"
            onClick={() => openFile(display.fileUrl)}
            disabled={!display.fileUrl}
            title={display.fileUrl ? `View ${display.fileName}` : "File URL not available"}
          >
            <FiEye size={14} strokeWidth={2.2} aria-hidden />
          </button>
        </div>
      );
    case "unsupported":
      return <span className="detail-row-empty">Can&apos;t display this field type ({display.type})</span>;
    default:
      return null;
  }
};

// Read-only rendering of one template tab's configured fields, in row/column order,
// with values resolved from the call detail (field value → time object → documented fallback).
function TemplateFieldsView({ title, fields, detail }) {
  const timeObjects = useMemo(() => flattenTimeObjects(detail), [detail]);
  const dependentOptions = useDependentFieldOptions(
    fields,
    (id) => fields?.find((field) => String(field?.field_id) === String(id))?.value
  );
  const rows = useMemo(
    () =>
      sortTemplateFields(fields).map((field, index) => {
        const options = dependentOptions[field.field_id];
        const display = buildTemplateFieldDisplay(options ? { ...field, options } : field, { detail, timeObjects });
        return {
          key: field.field_id ?? `${field.field_key ?? "field"}-${index}`,
          label: String(field.field_label ?? field.field_key ?? "").trim() || "Untitled field",
          display,
          span: display.kind === "file" || display.kind === "list",
        };
      }),
    [fields, detail, timeObjects, dependentOptions]
  );

  if (!rows.length) return null;

  return (
    <DetailBox title={title}>
      {rows.map((row) => (
        <DetailRow key={row.key} label={row.label} span={row.span} value={renderDisplayValue(row.display)} />
      ))}
    </DetailBox>
  );
}

TemplateFieldsView.propTypes = {
  title: PropTypes.string.isRequired,
  fields: PropTypes.array,
  detail: PropTypes.object,
};

const UNAVAILABLE_TEXT = "This section isn't available in this version of the app yet.";

// Fallback for a configured tab/subtab whose tab_key has no existing component: shows its
// configured fields read-only, or an explanatory empty state. A tab with subtabs gets the
// same side menu as Operation, one subtab at a time. With `editable`, Chandling boards get
// the auto-saving stage form instead; every other workspace stays read-only.
export function TemplateTabPanel({ tab, detail, editable = false, boardId, cardColor, cardId }) {
  const sharedCall = useContext(CallDetailContext);
  const [isChandling, setIsChandling] = useState(false);
  useEffect(() => {
    let alive = true;
    setIsChandling(false);
    if (editable) {
      isChandlingBoard(boardId).then((value) => alive && setIsChandling(value));
    }
    return () => {
      alive = false;
    };
  }, [editable, boardId]);

  const subtabs = useMemo(() => normalizeTemplateTabs(tab?.rawSubtabs), [tab]);
  const [pickedId, setPickedId] = useState(null);

  if (!tab) return null;

  // The tab's own fields, if any, become the first menu entry.
  const sections = subtabs.length && tab.fields?.length ? [tab, ...subtabs] : subtabs;
  const active = sections.find((section) => section.id === pickedId) ?? sections[0] ?? tab;

  const canEdit = editable && isChandling && Boolean(sharedCall?.callId) && Boolean(active.fields?.length);
  const timeline = /logistic/i.test(`${tab.label} ${active.label}`) ? <DeliveryTimeline cardId={cardId} /> : null;
  const body = canEdit ? (
    <TemplateStageForm
      key={`${sharedCall.callId}:${active.tabId}`}
      stageKey={active.key}
      stage={active}
      detail={detail}
      callId={sharedCall.callId}
      refetchCallDetail={sharedCall.refetch}
      cardColor={cardColor}
      canPreviewEmail={false}
      canAddTimeObject={false}
      canDeleteTimeObject={false}
      narrowColumn
      footer={timeline}
    />
  ) : (
    <div className="cardform-body card-form-panel general-tab-body general-tab-body--view-mode">
      <div className="general-view-detail-boxes">
        {active.fields?.length ? (
          <TemplateFieldsView key={active.id} title={active.label} fields={active.fields} detail={detail} />
        ) : (
          <DetailBox key={active.id} title={active.label}>
            <span className="detail-row-empty">{UNAVAILABLE_TEXT}</span>
          </DetailBox>
        )}
        {timeline}
      </div>
    </div>
  );

  // The edit form is styled by the Operation wrapper, so it needs one even without a side menu.
  if (!sections.length && !canEdit) return body;

  return (
    <div className="operation-wrapper" style={{ "--card-color": "#00368c" }}>
      <div className="operation-content-container">
        {sections.length > 0 && <OperationTabs activeTab={active.id} onTabChange={setPickedId} tabs={sections} />}
        <div className="operation-right">{body}</div>
      </div>
    </div>
  );
}

TemplateTabPanel.propTypes = {
  editable: PropTypes.bool,
  boardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  cardColor: PropTypes.string,
  cardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  tab: PropTypes.shape({
    id: PropTypes.string,
    label: PropTypes.string,
    fields: PropTypes.array,
    rawSubtabs: PropTypes.array,
  }),
  detail: PropTypes.object,
};

export default TemplateFieldsView;
