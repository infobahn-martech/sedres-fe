import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { FiAlertTriangle, FiCheck, FiFileText, FiLayers, FiX } from "react-icons/fi";
import CustomModal from "@/components/CustomModal";
import useSccReviewStore from "@/store/sccReviewStore";
import { notify } from "@/components/Toaster";
import { isApprovalRequestedColumnTitle } from "../../utils/columnTitles";
import MaterialTablePagination from "../../CardFormTabs/Import/tabs/husbandry/components/MaterialTablePagination";
import "@/design/scss/blockers-modal.scss";
import "@/design/scss/pages/kanban-board/seReviewMoveModal.scss";
import "@/design/scss/pages/kanban-board/arInvoiceReviewModal.scss";
import "@/design/scss/pages/kanban-board/poReviewModal.scss";
import "@/design/scss/pages/kanban-board/sccReviewModal.scss";

/* Review table columns, in display order. */
const COLUMNS = [
  { name: "sales_orders", label: "Sales Order" },
  { name: "signed_so", label: "Signed SO" },
  { name: "scc", label: "SCC" },
  { name: "approval_email", label: "Approval Email" },
];

/* Approved-SCC review (Operator board L&T "Approval Requested"): one row per card, each sales order with the SCC
   found for it and its signature status. */
const APPROVED_COLUMNS = [
  { name: "sales_orders", label: "Sales Order" },
  { name: "scc", label: "SCC" },
  { name: "signature", label: "Signature" },
];

const REVIEW_PAGE_SIZE = 20;

const getSalesOrderObjects = (card) =>
  (card.sales_orders ?? []).map((salesOrder) =>
    typeof salesOrder === "object" ? salesOrder : { sales_order_no: salesOrder }
  );

const hasSccDocument = (card) => getSalesOrderObjects(card).some((salesOrder) => salesOrder.scc?.document_id != null);

/* One option per card + sales order a candidate list offers. */
const getCandidateKey = (candidate) => `${candidate.card_id}:${candidate.sales_order_no}`;

// Opened after an L&T "SCC Received" bulk upload. One row per card with the signed SO, SCC and
// approval email placed on it; cards with everything placed start ticked. Confirm sends the ticked
// cards to da/confirm_scc_documents, which moves them on (moved_to_da).
const SccReviewModal = ({ onConfirmed }) => {
  const show = useSccReviewStore((state) => state.showSccReviewModal);
  const cards = useSccReviewStore((state) => state.selectedSccReviewCards);
  const notPlacedFiles = useSccReviewStore((state) => state.selectedSccReviewNotPlacedFiles);
  const unassignedSccs = useSccReviewStore((state) => state.selectedSccReviewUnassignedSccs);
  const onClose = useSccReviewStore((state) => state.closeSccReviewModal);
  const isApproved = useSccReviewStore((state) => state.isApprovedSccReview);
  const isConfirming = useSccReviewStore((state) => state.isConfirmingScc);
  const confirmSccDocuments = useSccReviewStore((state) => state.confirmSccDocuments);
  const isLoading = useSccReviewStore((state) => state.isSccReviewLoading);
  const fetchSccReview = useSccReviewStore((state) => state.fetchSccReview);

  const [uncheckedCardIds, setUncheckedCardIds] = useState({});
  const markCardsUnsigned = useSccReviewStore((state) => state.markCardsUnsigned);
  const [currentPage, setCurrentPage] = useState(1);
  /* { [document_id]: candidateKey } - the sales order the user picked for each unassigned SCC. */
  const [pickedCandidateKeys, setPickedCandidateKeys] = useState({});

  useEffect(() => {
    if (!show) return;
    setUncheckedCardIds({});
    setPickedCandidateKeys({});
    setCurrentPage(1);
    fetchSccReview().then((errorMessage) => {
      if (errorMessage) notify(errorMessage, "error");
    });
  }, [show, fetchSccReview]);

  /* The approved-SCC review lets every card with an SCC be confirmed: the backend moves only the signed ones
     and answers not_moved for the rest. The DA-board review needs every document placed first (ready). */
  /* The sales order picked for an unassigned SCC; with one candidate only, it is picked until the user changes it. */
  const getPickedCandidateKey = (scc) => {
    const candidates = scc.candidates ?? [];
    return pickedCandidateKeys[scc.document_id] ?? (candidates.length === 1 ? getCandidateKey(candidates[0]) : "");
  };

  const getPickedCandidate = (scc) =>
    (scc.candidates ?? []).find((candidate) => getCandidateKey(candidate) === getPickedCandidateKey(scc));

  /* The unassigned SCCs the user has placed on one of this card's sales orders. */
  const getPickedSccs = (card) =>
    unassignedSccs
      .map((scc) => ({ scc, candidate: getPickedCandidate(scc) }))
      .filter(({ candidate }) => candidate && String(candidate.card_id) === String(card.card_id));

  const isCardSelectable = (card) =>
    isApproved ? hasSccDocument(card) || getPickedSccs(card).length > 0 : Boolean(card.ready);

  const isCardChecked = (card) => isCardSelectable(card) && !uncheckedCardIds[card.card_id];

  const toggleCard = (card) =>
    setUncheckedCardIds((prev) => ({ ...prev, [card.card_id]: !prev[card.card_id] }));

  const checkedCards = cards.filter(isCardChecked);

  const totalPages = Math.max(1, Math.ceil(cards.length / REVIEW_PAGE_SIZE));
  const page = Math.min(currentPage, totalPages);
  const pageCards = cards.slice((page - 1) * REVIEW_PAGE_SIZE, page * REVIEW_PAGE_SIZE);

  const readyCards = cards.filter(isCardSelectable);
  const isAllChecked = readyCards.length > 0 && checkedCards.length === readyCards.length;
  const isSomeChecked = checkedCards.length > 0 && !isAllChecked;

  const toggleAllCards = () =>
    setUncheckedCardIds(
      isAllChecked ? Object.fromEntries(readyCards.map((card) => [card.card_id, true])) : {}
    );

  /* The card's SCCs by sales order; an SCC the user picked for a sales order replaces the one read for it. */
  const getApprovedSalesOrders = (card) => {
    const sccIdBySalesOrderNo = new Map();
    getSalesOrderObjects(card).forEach((salesOrder) => {
      if (salesOrder.scc?.document_id != null) {
        sccIdBySalesOrderNo.set(salesOrder.sales_order_no, salesOrder.scc.document_id);
      }
    });
    getPickedSccs(card).forEach(({ scc, candidate }) => {
      sccIdBySalesOrderNo.set(candidate.sales_order_no, scc.document_id);
    });
    return [...sccIdBySalesOrderNo].map(([salesOrderNo, sccId]) => ({
      sales_order_no: salesOrderNo,
      scc_id: sccId,
    }));
  };

  const handleConfirm = async () => {
    if (isConfirming || !checkedCards.length) return;
    const payload = checkedCards.map((card) => ({
      call_id: card.call_id,
      card_id: card.card_id,
      ...(isApproved && { sales_orders: getApprovedSalesOrders(card) }),
    }));
    const { errorMessage, result } = await confirmSccDocuments(payload);
    if (errorMessage) {
      notify(errorMessage, "error");
      return;
    }
    const notMoved = result?.not_moved ?? [];
    // card_positions also lists the old card that stayed behind in Approval Requested; only cards that moved on count.
    const movedCount = result?.card_positions
      ? result.card_positions.filter((p) => !isApprovalRequestedColumnTitle(p.column_name)).length
      : result?.moved_to_da?.length ?? payload.length - notMoved.length;
    if (movedCount > 0) {
      notify(`${movedCount} ${movedCount === 1 ? "card" : "cards"} confirmed and moved on`, "success");
    }
    if (notMoved.length) {
      notify(`${notMoved.length} ${notMoved.length === 1 ? "card was" : "cards were"} not moved`, "error");
      notMoved.forEach((card) => card.reason && notify(card.reason, "error"));
    }
    if (isApproved) markCardsUnsigned(notMoved.map((card) => card.card_id), payload.map((card) => card.card_id));
    onClose();
    onConfirmed?.();
  };

  /* The document name, linked to the file when there is one. */
  const renderDocument = (document) => {
    if (!document) return <span className="ar-invoice-review__missing">Not uploaded</span>;
    const label = document.name || "View";
    if (!document.url) return label;
    return (
      <a href={document.url} target="_blank" rel="noopener noreferrer" className="po-review__file-link">
        <FiFileText size={14} aria-hidden />
        {label}
      </a>
    );
  };

  const renderSalesOrders = (card) => {
    const salesOrders = (card.sales_orders ?? []).map((salesOrder) =>
      typeof salesOrder === "object" ? salesOrder.sales_order_no : salesOrder
    );
    return salesOrders.length ? salesOrders.join(", ") : "-";
  };

  /* One line per sales order in each cell, so the SCC and its signature status stay level with their sales order. */
  const renderApprovedCardRow = (card) => {
    const salesOrders = getSalesOrderObjects(card);
    return (
      <tr key={card.card_id ?? card.call_id}>
        <td className="ar-invoice-review__card-cell">
          <input
            type="checkbox"
            className="form-check-input ar-invoice-review__checkbox"
            checked={isCardChecked(card)}
            onChange={() => toggleCard(card)}
            disabled={!isCardSelectable(card) || isConfirming}
            title={isCardSelectable(card) ? undefined : "No SCC was placed on this card"}
            aria-label={`Select card ${card.card_id}`}
          />
        </td>
        <td>
          {salesOrders.length
            ? salesOrders.map((salesOrder) => <div key={salesOrder.sales_order_no}>{salesOrder.sales_order_no}</div>)
            : "-"}
        </td>
        <td>
          {salesOrders.length
            ? salesOrders.map((salesOrder) => <div key={salesOrder.sales_order_no}>{renderDocument(salesOrder.scc)}</div>)
            : renderDocument(null)}
        </td>
        <td>
          {salesOrders.map((salesOrder) => (
            <div key={salesOrder.sales_order_no} className={salesOrder.scc ? (salesOrder.scc.signed ? "text-success" : "text-danger") : undefined}>
              {salesOrder.scc ? (salesOrder.scc.signed ? "Signed" : "Not signed") : "-"}
            </div>
          ))}
        </td>
      </tr>
    );
  };

  /* An SCC the backend could not place: its sales order is chosen here from the candidates. */
  const renderUnassignedSccRow = (scc) => (
    <tr key={`unassigned-${scc.document_id}`}>
      <td className="ar-invoice-review__card-cell" />
      <td>
        <select
          className="form-select form-select-sm scc-review__so-select"
          value={getPickedCandidateKey(scc)}
          onChange={(e) =>
            setPickedCandidateKeys((prev) => ({ ...prev, [scc.document_id]: e.target.value }))
          }
          disabled={isConfirming}
          aria-label={`Sales order for ${scc.name}`}
        >
          <option value="">Select SO</option>
          {(scc.candidates ?? []).map((candidate) => (
            <option key={getCandidateKey(candidate)} value={getCandidateKey(candidate)}>
              {candidate.sales_order_no}
            </option>
          ))}
        </select>
      </td>
      <td>{renderDocument(scc)}</td>
      <td className={scc.signed ? "text-success" : "text-danger"}>{scc.signed ? "Signed" : "Not signed"}</td>
    </tr>
  );

  const renderCardRow = (card) => (
    <tr key={card.card_id ?? card.call_id}>
      <td className="ar-invoice-review__card-cell">
        <input
          type="checkbox"
          className="form-check-input ar-invoice-review__checkbox"
          checked={isCardChecked(card)}
          onChange={() => toggleCard(card)}
          disabled={!card.ready || isConfirming}
          title={
            card.ready ? undefined : "The signed SO, SCC and approval email are needed before this card can be confirmed"
          }
          aria-label={`Select card ${card.card_id}`}
        />
      </td>
      <td>{renderSalesOrders(card)}</td>
      <td>{renderDocument(card.documents?.signed_so)}</td>
      <td>{renderDocument(card.documents?.scc)}</td>
      <td>{renderDocument(card.documents?.approval_email)}</td>
    </tr>
  );

  const renderBody = () => (
    <>
      <div className="blockers-toolbar-section">
        <div className="se-review-move-batch">
          <FiLayers className="se-review-move-batch__icon" />
          <span className="se-review-move-batch__caption">Cards:</span>
          <span className="se-review-move-batch__title">{cards.length}</span>
          <span className="se-review-move-batch__count">
            {checkedCards.length} selected
            {isLoading ? " (refreshing...)" : ""}
          </span>
        </div>
      </div>

      {notPlacedFiles.length > 0 && (
        <div className="po-review__not-placed">
          <div className="po-review__not-placed-title">
            <FiAlertTriangle size={14} aria-hidden />
            {notPlacedFiles.length} {notPlacedFiles.length === 1 ? "file was" : "files were"} not placed
          </div>
          <ul className="po-review__not-placed-list">
            {notPlacedFiles.map((file, index) => {
              const fileName = typeof file === "object" ? file.file_name : file;
              return (
                <li key={`${fileName}-${index}`}>
                  <strong>{fileName}</strong>
                  {file?.reason ? ` - ${file.reason}` : ""}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="blockers-table-section">
        <div className="blockers-table-wrapper">
          <table className="blockers-table ar-invoice-review__grid">
            <thead>
              <tr>
                <th className="ar-invoice-review__card-head">
                  <input
                    type="checkbox"
                    className="form-check-input ar-invoice-review__checkbox"
                    checked={isAllChecked}
                    ref={(element) => {
                      if (element) element.indeterminate = isSomeChecked;
                    }}
                    onChange={toggleAllCards}
                    disabled={!readyCards.length || isConfirming}
                    aria-label="Select all cards"
                  />
                </th>
                {(isApproved ? APPROVED_COLUMNS : COLUMNS).map((column) => (
                  <th key={column.name}>{column.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cards.length ? (
                <>
                  {pageCards.map(isApproved ? renderApprovedCardRow : renderCardRow)}
                  {isApproved && unassignedSccs.map(renderUnassignedSccRow)}
                </>
              ) : (
                <tr>
                  <td colSpan={(isApproved ? APPROVED_COLUMNS : COLUMNS).length + 1} className="ar-invoice-review__empty">
                    {isLoading ? "Loading..." : "No cards to review"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="ar-invoice-review__pagination">
          <MaterialTablePagination
            page={page}
            total={cards.length}
            limit={REVIEW_PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </div>
      </div>
    </>
  );

  const renderHeader = () => (
    <div className="blockers-modal-header">
      <div className="blockers-modal-header-text">
        <h5 className="blockers-modal-title">SCC Review</h5>
        <p className="blockers-modal-subtitle">Check the documents, then confirm the ticked cards</p>
      </div>
      <button
        type="button"
        className="blockers-modal-close"
        onClick={onClose}
        disabled={isConfirming}
        aria-label="Close"
      >
        <FiX size={20} />
      </button>
    </div>
  );

  const renderFooter = () => (
    <div className="modal-footer se-review-move-footer">
      <button type="button" className="btn btn-outline" onClick={onClose} disabled={isConfirming}>
        Close
      </button>
      <button
        type="button"
        className="btn btn-primary"
        onClick={handleConfirm}
        disabled={isConfirming || isLoading || !checkedCards.length}
      >
        <FiCheck className="me-2" />
        {isConfirming ? "Confirming..." : `Confirm (${checkedCards.length})`}
      </button>
    </div>
  );

  return (
    <CustomModal
      show={show}
      closeModal={onClose}
      className="blockers-modal se-review-move-modal ar-invoice-review-modal po-review-modal"
      backdropClassName="blockers-modal-backdrop"
      createModal
      bodyClassname="blockers-modal-body"
      header={renderHeader()}
      body={renderBody()}
      footer={renderFooter()}
    />
  );
};

SccReviewModal.propTypes = {
  onConfirmed: PropTypes.func,
};

export default SccReviewModal;
