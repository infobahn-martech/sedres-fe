import { useEffect } from "react";
import PropTypes from "prop-types";
import { FiCheckCircle, FiClock, FiTruck } from "react-icons/fi";
import useChandlingDeliveryDetailReducer from "@/store/ChandlingDeliveryDetailReducer";
import { formatDateTime } from "@/pages/InhouseDriverPortal/tripRows";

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

export function DeliveryTimeline({ cardId }) {
  const steps = useDeliveryDetail(cardId)?.steps;
  if (!steps?.length) return null;

  return (
    <section className="mt-3" aria-label="Delivery timeline">
      <h6 className="fw-semibold">Delivery Timeline</h6>
      <ol className="list-group">
        {steps.map(({ step, datetime }) => (
          <li key={step} className="list-group-item d-flex align-items-center gap-2">
            {datetime ? (
              <FiCheckCircle className="text-success flex-shrink-0" aria-hidden="true" />
            ) : (
              <FiClock className="text-muted flex-shrink-0" aria-hidden="true" />
            )}
            <span>{step}</span>
            <span className="ms-auto text-muted">{formatDateTime(datetime)}</span>
          </li>
        ))}
      </ol>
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
