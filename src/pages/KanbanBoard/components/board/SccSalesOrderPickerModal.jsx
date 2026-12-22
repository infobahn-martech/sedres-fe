import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { FiSend, FiX } from "react-icons/fi";
import CustomModal from "@/components/CustomModal";
import "@/design/scss/blockers-modal.scss";
import "@/design/scss/pages/kanban-board/seReviewMoveModal.scss";

/* A SO can be sent only when all its lines are verified and it has not been sent already. */
const isSendable = (so) => so.lines_verified !== false && !so.sent;

/* Step before the SCC approval email: staff tick which sales orders of each ticked card to send. */
const SccSalesOrderPickerModal = ({ show, cards, isLoading, onClose, onConfirm }) => {
  // { [card_id]: number[] } of ticked sales_order_ids.
  const [selected, setSelected] = useState({});

  useEffect(() => {
    if (!show) return;
    const initial = {};
    cards.forEach((card) => {
      initial[card.card_id] = card.sales_orders.filter(isSendable).map((so) => so.sales_order_id);
    });
    setSelected(initial);
  }, [show, cards]);

  const toggle = (cardId, soId) =>
    setSelected((prev) => {
      const current = prev[cardId] || [];
      return { ...prev, [cardId]: current.includes(soId) ? current.filter((id) => id !== soId) : [...current, soId] };
    });

  const canContinue = cards.some((card) => (selected[card.card_id] || []).length > 0);

  const header = (
    <div className="blockers-modal-header">
      <div className="blockers-modal-header-text">
        <h5 className="blockers-modal-title">Select Sales Orders</h5>
        <p className="blockers-modal-subtitle">Tick the sales orders to send for SCC approval</p>
      </div>
      <button type="button" className="blockers-modal-close" onClick={onClose} disabled={isLoading} aria-label="Close">
        <FiX size={20} />
      </button>
    </div>
  );

  // Same markup as the shared CustomTable (table-common.scss): one row per sales order, so the striping stays even.
  const body = (
    <div className="custom-table">
      <div className="table-wrapper table-responsive">
        <table className="table table-striped">
          <thead>
            <tr>
              <th>Card name</th>
              <th>SO no</th>
              <th>Verified</th>
            </tr>
          </thead>
          <tbody>
            {cards.map((card) =>
              card.sales_orders.map((so) => (
                <tr key={so.sales_order_id}>
                  <td>
                    <div className="table-content">{card.title}</div>
                  </td>
                  <td>
                    <label className="table-content gap-2 mb-0">
                      <input
                        type="checkbox"
                        disabled={!isSendable(so)}
                        checked={(selected[card.card_id] || []).includes(so.sales_order_id)}
                        onChange={() => toggle(card.card_id, so.sales_order_id)}
                      />
                      <span>{so.sales_order_no}</span>
                    </label>
                  </td>
                  <td>
                    <div className="table-content">
                      {so.sent ? (
                        <span className="text-muted">Already sent</span>
                      ) : so.lines_verified === false ? (
                        <span className="text-danger">Not verified</span>
                      ) : (
                        <span className="text-success">Verified</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const footer = (
    <div className="modal-footer se-review-move-footer">
      <button type="button" className="btn btn-outline" onClick={onClose} disabled={isLoading}>
        Close
      </button>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => onConfirm(selected)}
        disabled={isLoading || !canContinue}
      >
        <FiSend className="me-2" />
        {isLoading ? "Loading..." : "Continue"}
      </button>
    </div>
  );

  return (
    <CustomModal
      show={show}
      closeModal={onClose}
      className="blockers-modal se-review-move-modal"
      backdropClassName="blockers-modal-backdrop"
      createModal
      bodyClassname="blockers-modal-body"
      header={header}
      body={body}
      footer={footer}
    />
  );
};

SccSalesOrderPickerModal.propTypes = {
  show: PropTypes.bool.isRequired,
  cards: PropTypes.arrayOf(
    PropTypes.shape({
      card_id: PropTypes.number.isRequired,
      title: PropTypes.string,
      sales_orders: PropTypes.arrayOf(PropTypes.object).isRequired,
    })
  ).isRequired,
  isLoading: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
};

export default SccSalesOrderPickerModal;
