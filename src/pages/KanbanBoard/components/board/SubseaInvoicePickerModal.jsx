import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { FiSend, FiX } from "react-icons/fi";
import CustomModal from "@/components/CustomModal";
import "@/design/scss/pages/kanban-board/seApprovalUploadModal.scss";

/* Step before the invoice email: pending invoices start ticked, sent ones cannot be picked again. */
const SubseaInvoicePickerModal = ({ show, invoices, isLoading, onClose, onConfirm }) => {
  const [selected, setSelected] = useState([]);

  useEffect(() => {
    if (show) setSelected(invoices.filter((invoice) => !invoice.sent).map((invoice) => invoice.invoice_no));
  }, [show, invoices]);

  const toggle = (invoiceNo) =>
    setSelected((prev) =>
      prev.includes(invoiceNo) ? prev.filter((no) => no !== invoiceNo) : [...prev, invoiceNo]
    );

  const header = (
    <div className="se-approval-header">
      <span className="se-approval-header__icon">
        <FiSend />
      </span>
      <div className="se-approval-header__text">
        <h5 className="se-approval-header__title">Select Invoices</h5>
        <p className="se-approval-header__subtitle">Tick the invoices to send to the client</p>
      </div>
      <button type="button" className="se-approval-header__close" onClick={onClose} disabled={isLoading} aria-label="Close">
        <FiX />
      </button>
    </div>
  );

  const body = (
    <div className="modal-body se-approval-body">
      <div className="custom-table">
        <div className="table-wrapper table-responsive">
          <table className="table table-striped">
            <thead>
              <tr>
                <th>Invoice no</th>
                <th>SO no</th>
                <th>Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((invoice) => (
                <tr key={invoice.invoice_no}>
                  <td>
                    <label className="table-content gap-2 mb-0">
                      <input
                        type="checkbox"
                        disabled={invoice.sent || isLoading}
                        checked={selected.includes(invoice.invoice_no)}
                        onChange={() => toggle(invoice.invoice_no)}
                      />
                      <span>{invoice.invoice_no}</span>
                    </label>
                  </td>
                  <td>
                    <div className="table-content">{invoice.sales_order_no}</div>
                  </td>
                  <td>
                    <div className="table-content">{invoice.amount}</div>
                  </td>
                  <td>
                    <div className="table-content">
                      {invoice.sent ? (
                        <span className="text-muted">Sent {invoice.sent_date}</span>
                      ) : (
                        <span>Pending</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const footer = (
    <div className="modal-footer se-approval-footer">
      <button type="button" className="se-approval-footer__cancel" onClick={onClose} disabled={isLoading}>
        Close
      </button>
      <button
        type="button"
        className="se-approval-footer__upload"
        onClick={() => onConfirm(selected)}
        disabled={isLoading || !selected.length}
      >
        <FiSend />
        {isLoading ? "Loading..." : "Continue"}
      </button>
    </div>
  );

  return (
    <CustomModal
      show={show}
      closeModal={onClose}
      className="se-approval-modal-root"
      dialgName="se-approval-dialog se-approval-dialog--wide"
      header={header}
      body={body}
      footer={footer}
    />
  );
};

SubseaInvoicePickerModal.propTypes = {
  show: PropTypes.bool.isRequired,
  invoices: PropTypes.arrayOf(
    PropTypes.shape({
      invoice_no: PropTypes.string.isRequired,
      sales_order_no: PropTypes.string,
      amount: PropTypes.string,
      sent: PropTypes.bool,
      sent_date: PropTypes.string,
    })
  ).isRequired,
  isLoading: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
};

export default SubseaInvoicePickerModal;
