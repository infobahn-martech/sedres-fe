import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { notify } from "@/components/Toaster";
import DateTimePickerField from "@/pages/KanbanBoard/CardFormTabs/shared/components/DateTimePickerField";
import { FiTruck } from "react-icons/fi";
import "@/design/scss/pages/kanban-board/deliveryTimeline.scss";
import useChandlingDeliveryDetailReducer from "@/store/ChandlingDeliveryDetailReducer";
import { formatDateTime } from "@/pages/InhouseDriverPortal/tripRows";
import { FormField } from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/operation/components/OperationCommon";

// Column titles that show their own step time on the card.
const STEP_NAMES = new Set([
  "ready for loading",
  "arrived at loading bay",
  "truck departed",
  "truck at port",
  "delivered",
]);
const normalize = (name) => String(name ?? "").trim().toLowerCase();

const useDeliveryDetail = (cardId) => {
  const getDeliveryDetail = useChandlingDeliveryDetailReducer((s) => s.getDeliveryDetail);
  useEffect(() => {
    if (cardId) getDeliveryDetail(cardId);
  }, [cardId, getDeliveryDetail]);
  return useChandlingDeliveryDetailReducer((s) => s.byCardId[cardId]);
};

// A reached step: its time can be corrected, with a reason. Unreached steps are set by the driver's tap.
function StepTimeField({ step, datetime, logisticsCardId, onSaved }) {
  const isSavingStep = useChandlingDeliveryDetailReducer((s) => s.isSavingStep);
  const editStepTime = useChandlingDeliveryDetailReducer((s) => s.editStepTime);
  const [draft, setDraft] = useState(null);
  const [reason, setReason] = useState("");
  const [savedDate, savedTime = ""] = datetime.split(" ");
  const value = draft ?? { date: savedDate, time: savedTime.slice(0, 5) };

  const cancel = () => {
    setDraft(null);
    setReason("");
  };

  const save = async () => {
    if (!value.date || !value.time || !reason.trim()) {
      notify("Enter the date, time and reason", "error");
      return;
    }
    const payload = { card_id: logisticsCardId, driver_status: step, datetime: `${value.date} ${value.time}`, reason: reason.trim() };
    if (await editStepTime(payload)) {
      notify("Time updated", "success");
      await onSaved();
      cancel();
    }
  };

  return (
    <FormField label={step}>
      <DateTimePickerField dateValue={value.date} timeValue={value.time} onDateTimeChange={setDraft} />
      {draft ? (
        <>
          <input
            className="cf-input w-100 mt-2"
            aria-label={`Reason for changing ${step}`}
            placeholder="Reason for the change"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="d-flex gap-2 mt-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={isSavingStep}>
              {isSavingStep ? "Saving..." : "Save"}
            </button>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={cancel} disabled={isSavingStep}>
              Cancel
            </button>
          </div>
        </>
      ) : null}
    </FormField>
  );
}

StepTimeField.propTypes = {
  step: PropTypes.string.isRequired,
  datetime: PropTypes.string.isRequired,
  logisticsCardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onSaved: PropTypes.func.isRequired,
};

export function DeliveryTimeline({ cardId }) {
  const detail = useDeliveryDetail(cardId);
  const getDeliveryDetail = useChandlingDeliveryDetailReducer((s) => s.getDeliveryDetail);
  const steps = detail?.steps;
  if (!steps?.length) return null;

  return (
    <section className="delivery-timeline mt-3 pt-3 border-top" aria-label="Delivery timeline">
      <h6 className="fs-5 fw-bold mb-3">Delivery Timeline</h6>
      {steps.map(({ step, datetime }) =>
        datetime ? (
          <StepTimeField
            key={`${cardId}-${step}`}
            step={step}
            datetime={datetime}
            logisticsCardId={detail.card_id}
            onSaved={() => getDeliveryDetail(cardId)}
          />
        ) : (
          <FormField key={step} label={step}>
            <input className="cf-input w-100" aria-label={step} value="—" readOnly />
          </FormField>
        )
      )}
    </section>
  );
}

DeliveryTimeline.propTypes = {
  cardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
};

function StepTime({ cardId, columnTitle }) {
  const steps = useDeliveryDetail(cardId)?.steps;
  const match = steps?.find(({ step }) => normalize(step) === normalize(columnTitle));
  if (!match?.datetime) return null;

  return (
    <p className="card-api-secondary" title={`${match.step} time`}>
      <span className="card-api-secondary-text d-flex align-items-center gap-1">
        <FiTruck className="flex-shrink-0" aria-label={`${match.step} time`} />
        {formatDateTime(match.datetime)}
      </span>
    </p>
  );
}

StepTime.propTypes = {
  cardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  columnTitle: PropTypes.string,
};

// shortcut: one delivery_detail request per card in a step column; move to get_full_board fields if boards get large.
export function CardStepTime({ cardId, columnTitle }) {
  return STEP_NAMES.has(normalize(columnTitle)) ? <StepTime cardId={cardId} columnTitle={columnTitle} /> : null;
}

CardStepTime.propTypes = StepTime.propTypes;
