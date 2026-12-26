import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { FiChevronDown, FiSend } from "react-icons/fi";
import CardItem from "../cards/components/shared/CardItem";
import useBatchMoveStore from "@/store/batchMoveStore";
import useKanbanCardViewStore from "@/store/kanbanCardViewStore";
import useLamprellAlgihazSoApprovalStore from "@/store/lamprellAlgihazSoApprovalStore";
import useAlertReducer from "@/store/AlertReducer";
import { MINIMAL_GRID_TEMPLATE, MINIMAL_TILE_GAP, getCardGap } from "../../utils/boardGridHelpers";
import {
  isSubmittedInvoicesColumnTitle,
  isLamprellAlgihazSendSoColumn,
  isLamprellAlgihazAwaitingSoColumn,
  isBgpReadyToSubmit,
  isAwaitingProofCard,
  isDaSupervisorWorkflow,
  isDaLaneBatchSwimlane,
} from "../../utils/columnTitles";
import "@/design/scss/pages/kanban-board/batch-group.scss";

const noop = () => {};
const EMPTY_SELECTED_IDS = [];
const AWAITING_SE_COLUMN_PATTERN = /^awaiting\s+(for\s+)?se$/i;
const SE_RECEIVED_COLUMN_PATTERN = /^se\s+received$/i;
/* McDermott, BGP, Zamil Crew, Lamprell Saudi and Lamprell Algihaz batches skip SAIPEM's SE steps, so their header
   has no SE actions. */
const MCDERMOTT_WORKFLOW_PATTERN = /mcdermott|bgp|zamil|lamprell\s*saudi|lamprell\s*al[\s-]?gihaz/i;
/* Compared on letters only, so stray spaces, punctuation or invisible characters in the live
   column title don't hide the "Request PO" button. */
const REQUESTED_PO_COLUMN_PATTERN = /^requested\s+po$/i;
/* BGP and Lamprell Saudi batches in "Submit by Email" send the invoice submission email from the header. */
const SUBMIT_BY_EMAIL_WORKFLOW_PATTERN = /bgp|lamprell\s*saudi/i;
const SUBMIT_BY_EMAIL_COLUMN_PATTERN = /^submit\s+by\s+email$/i;
/* Zamil Crew batches in "Convert to AR Invoice" upload their invoices from the header, for the batch's ticked cards. */
const ZAMIL_WORKFLOW_PATTERN = /zamil/i;
const CONVERT_TO_AR_INVOICE_COLUMN_PATTERN = /^convert\s+to\s+ar\s+invoices?$/i;
const READY_FOR_PO_REQUEST_COLUMN_KEY = "readyforporequest";
const isReadyForPoRequestColumn = (title) =>
  String(title ?? "").toLowerCase().replace(/[^a-z]/g, "") === READY_FOR_PO_REQUEST_COLUMN_KEY;

/**
 * Collapsible group of cards inside a column cell.
 * `startIndex` keeps Draggable indices contiguous across batches in the same Droppable.
 */
export default function BatchGroup({
  batch,
  startIndex,
  perRow,
  cardWidth,
  columnTitle,
  workflowTitle,
  selectedActionCardIds = EMPTY_SELECTED_IDS,
  hideCardSelect = false,
  onToggleCardSelect,
  onCardSelectDragStart,
  onCardSelectDragEnter,
  setSelectedCard,
  onSendSeRequest,
  onUploadSeApproval,
  onUploadInvoice,
  onIssueArInvoice,
  onRequestPo,
  onUploadPos,
  onSubmitByEmail,
}) {
  /* Submitted Invoices holds many batches, so there they start collapsed and the header opens one;
     every other column starts expanded. */
  const [isExpanded, setIsExpanded] = useState(() => !isSubmittedInvoicesColumnTitle(columnTitle));
  const cardViewLevel = useKanbanCardViewStore((state) => state.level);
  const isMinimalView = cardViewLevel === 4;

  /* Loose cards render as a plain grid: no header, never collapsed. */
  const isUngrouped = Boolean(batch.isUngrouped);
  /* "Other batch" batches (Chandling boards) show name, number and card count only: no DA actions or ticks. */
  const ownBatch = batch.ownBatch ?? null;
  /* BGP "Ready to Submit": the same invoice submission email, for the ticked cards not yet sent (no Awaiting proof sticker). */
  const isBgpReadyToSubmitBatch =
    !isUngrouped && isBgpReadyToSubmit(workflowTitle, columnTitle, batch.cards[0]?.swimlaneTitle);
  const isSupervisorLaneBatch =
    isDaSupervisorWorkflow(workflowTitle) && isDaLaneBatchSwimlane({ title: batch.cards[0]?.swimlaneTitle });
  /* The DA Supervisor's BGP and Lamprell Saudi lanes have no SE steps either, and their ticks must reach the board-wide selection. */
  const isSeFlowBatch =
    !isUngrouped &&
    !ownBatch &&
    !isBgpReadyToSubmitBatch &&
    !isSupervisorLaneBatch &&
    !MCDERMOTT_WORKFLOW_PATTERN.test(workflowTitle ?? "");
  /* McDermott batches in "Ready for PO Request" send the PO request email from the header. */
  const isPoRequestBatch =
    !isUngrouped &&
    !isSeFlowBatch &&
    isReadyForPoRequestColumn(columnTitle);
  /* McDermott batches in "Requested PO" upload their POs from the header, for the batch's ticked cards. */
  const isUploadPosBatch =
    !isUngrouped && !isSeFlowBatch && REQUESTED_PO_COLUMN_PATTERN.test((columnTitle ?? "").trim());
  /* Lamprell Algihaz: "Send SO" and "Upload approved SOs" work on the ticked cards, or on the whole batch when
     none is ticked. */
  const isSendSoBatch = !isUngrouped && !ownBatch && isLamprellAlgihazSendSoColumn(workflowTitle, columnTitle);
  const isUploadApprovedSosBatch = !isUngrouped && !ownBatch && isLamprellAlgihazAwaitingSoColumn(workflowTitle, columnTitle);
  const isIssueArInvoiceBatch =
    !isUngrouped &&
    !ownBatch &&
    ZAMIL_WORKFLOW_PATTERN.test(workflowTitle ?? "") &&
    CONVERT_TO_AR_INVOICE_COLUMN_PATTERN.test((columnTitle ?? "").trim());
  const isSubmitByEmailBatch =
    isBgpReadyToSubmitBatch ||
    (!isUngrouped &&
      !ownBatch &&
      SUBMIT_BY_EMAIL_WORKFLOW_PATTERN.test(workflowTitle ?? "") &&
      SUBMIT_BY_EMAIL_COLUMN_PATTERN.test((columnTitle ?? "").trim()));
  /* Batches already emailed for SE creation sit in "Awaiting SE" (live title "Awaiting for SE"). */
  const isAwaitingSeColumn = AWAITING_SE_COLUMN_PATTERN.test((columnTitle ?? "").trim());
  /* Batches whose SE approval is back sit in "SE Received" and move on to invoicing. */
  const isSeReceivedColumn = SE_RECEIVED_COLUMN_PATTERN.test((columnTitle ?? "").trim());
  const isSubmittedInvoicesColumn = isSubmittedInvoicesColumnTitle(columnTitle);
  /* Batches still to be sent for SE creation start with no card ticked. Ticks are kept per
     batch, apart from the board-wide selection used to create batches in Backlog. */
  const isSendSeBatch = isSeFlowBatch && !isAwaitingSeColumn && !isSeReceivedColumn;
  const [seTickedCardIds, setSeTickedCardIds] = useState([]);
  /* "Awaiting SE" batches start with no card ticked. The user ticks the cards to confirm; once the SE
     upload is done, ticked cards the SE approval covers turn green. */
  const seApprovedByCardId = useBatchMoveStore((state) => state.seApprovedByCardId);
  const seTickedByCardId = useBatchMoveStore((state) => state.seTickedByCardId);
  const seUntickedByCardId = useBatchMoveStore((state) => state.seUntickedByCardId);
  const toggleSeReviewCard = useBatchMoveStore((state) => state.toggleSeReviewCard);
  const isSeReviewBatch = isSeFlowBatch && isAwaitingSeColumn;
  /* Once the batch's SE upload is done, "Review and Move" replaces "Upload SE Approval". */
  const batchId = useBatchMoveStore((state) => state.batchIdByNumber[batch.title]);
  const isSeUploadDone = useBatchMoveStore((state) => Boolean(state.seReviewByBatchId[batchId]));
  const openSeReviewMoveModal = useBatchMoveStore((state) => state.openSeReviewMoveModal);
  const loadSeReview = useBatchMoveStore((state) => state.loadSeReview);

  /* The SE upload's result only lives in memory, so after a reload it is read back per batch. */
  useEffect(() => {
    if (!isSeReviewBatch || batchId == null || isSeUploadDone) return;
    loadSeReview(batchId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSeReviewBatch, batchId, loadSeReview]);

  /* A batch of one card has nothing to choose between: its card counts as ticked and shows no checkbox. */
  const isSingleCardBatch = !isUngrouped && batch.cards.length === 1;
  const isSingleCardSeBatch = isSendSeBatch && batch.cards.length === 1;
  const singleReviewCardId = isSeReviewBatch && batch.cards.length === 1 ? batch.cards[0].id : null;

  /* In "Awaiting SE" the lone card starts ticked, but the user can untick and tick it again. */
  useEffect(() => {
    if (singleReviewCardId == null) return;
    const key = String(singleReviewCardId);
    if (seTickedByCardId[key] || seUntickedByCardId[key]) return;
    toggleSeReviewCard(singleReviewCardId, { isSeUploadDone });
  }, [singleReviewCardId, seTickedByCardId, seUntickedByCardId, isSeUploadDone, toggleSeReviewCard]);

  const getIsSelectedForAction = (card) => {
    if (isSendSeBatch) return isSingleCardSeBatch || seTickedCardIds.includes(card.id);
    if (isSeReviewBatch) {
      const isSeTicked = Boolean(seTickedByCardId[String(card.id)]);
      if (!isSeUploadDone) return isSeTicked;
      return Boolean(seApprovedByCardId[String(card.id)]) && isSeTicked;
    }
    /* A lone card in a batch always counts as ticked for the batch actions. */
    if (isSingleCardBatch) return true;
    return selectedActionCardIds.includes(card.id);
  };

  const getToggleSelectForAction = () => {
    if (isSubmittedInvoicesColumn || hideCardSelect) return undefined;
    /* A lone card in a batch has nothing to choose, so it carries no checkbox. */
    if (isSingleCardBatch) return undefined;
    if (isSendSeBatch) return toggleSeCardTick;
    if (isSeReviewBatch) return (card) => toggleSeReviewCard(card.id, { isSeUploadDone });
    return onToggleCardSelect;
  };

  /* Drag-select only drives the board-wide selection; the per-batch SE ticks stay click-only. */
  const isBoardSelection = !isSendSeBatch && !isSeReviewBatch;

  const toggleSeCardTick = (card) =>
    setSeTickedCardIds((prev) =>
      prev.includes(card.id) ? prev.filter((id) => id !== card.id) : [...prev, card.id]
    );

  /* "Upload SE Approval" applies to the ticked cards only; before the SE upload the ticks live in the store. */
  const seReviewTickedCards = batch.cards.filter((card) => getIsSelectedForAction(card));
  const seReviewUntickedCards = batch.cards.filter((card) => !seReviewTickedCards.includes(card));

  const tickedSeCards = batch.cards.filter(
    (card) => isSingleCardSeBatch || seTickedCardIds.includes(card.id)
  );

  /* Select all covers every batch whose cards have their own checkbox: the per-batch SE ticks
     (before the SE upload) and the board-wide selection. */
  const canSelectAll = Boolean(getToggleSelectForAction()) && !(isSeReviewBatch && isSeUploadDone);
  const showSelectAll = canSelectAll && batch.cards.length > 1;
  const selectedCount = batch.cards.filter((card) => getIsSelectedForAction(card)).length;
  const isAllSelected = batch.cards.length > 0 && selectedCount === batch.cards.length;
  const isSomeSelected = selectedCount > 0 && !isAllSelected;

  const handleToggleSelectAll = () => {
    if (isSendSeBatch) {
      setSeTickedCardIds(isAllSelected ? [] : batch.cards.map((card) => card.id));
      return;
    }
    const toggleCard = getToggleSelectForAction();
    batch.cards
      .filter((card) => getIsSelectedForAction(card) === isAllSelected)
      .forEach((card) => toggleCard(card));
  };

  /* "Request PO" and "Upload POs" apply to the ticked cards only; a lone card always counts. */
  const tickedActionCards = isSingleCardBatch
    ? batch.cards
    : batch.cards.filter((card) => selectedActionCardIds.includes(card.id));

  const submitCards = isBgpReadyToSubmitBatch
    ? tickedActionCards.filter((card) => !isAwaitingProofCard(card))
    : tickedActionCards;

  const openSoEmailModal = useLamprellAlgihazSoApprovalStore((state) => state.openSoEmailModal);
  const openSoUploadModal = useLamprellAlgihazSoApprovalStore((state) => state.openSoUploadModal);
  const isSoDraftLoading = useLamprellAlgihazSoApprovalStore((state) => state.isSoDraftLoading);

  const getSoActionBatch = () => ({
    batchId,
    title: batch.title,
    cards: tickedActionCards.length ? tickedActionCards : batch.cards,
    isPartial: tickedActionCards.length > 0 && tickedActionCards.length < batch.cards.length,
  });

  const handleSendSo = async () => {
    const { ok, message } = await openSoEmailModal(getSoActionBatch());
    if (!ok) useAlertReducer.getState().error(message);
  };

  const handleUploadApprovedSos = () => {
    const { ok, message } = openSoUploadModal(getSoActionBatch());
    if (!ok) useAlertReducer.getState().error(message);
  };

  const handleSendSeRequest =() => onSendSeRequest?.({ ...batch, cards: tickedSeCards });

  return (
    <div
      className={`batch-group ${isUngrouped ? "batch-group--loose" : ""} ${
        isExpanded ? "" : "batch-group--collapsed"
      } ${isSeReviewBatch && isSeUploadDone ? "batch-group--se-review" : ""}`}
    >
      {!isUngrouped && (
        <div className="batch-group__header">
          <button
            type="button"
            className="batch-group__toggle"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-expanded={isExpanded}
          >
            <FiChevronDown className="batch-group__chevron" size={18} aria-hidden />
            <span className="batch-group__title">{batch.title}</span>
          </button>

          {ownBatch ? (
            <span className="batch-group__info" title={ownBatch.closedDate ? "Batch closed" : "Batch open"}>
              {[ownBatch.name, `${batch.cards.length} card${batch.cards.length === 1 ? "" : "s"}`, ownBatch.closedDate ? "Closed" : null]
                .filter(Boolean)
                .join(" · ")}
            </span>
          ) : isSendSoBatch ? (
            <button type="button" className="batch-group__action" onClick={handleSendSo} disabled={isSoDraftLoading}>
              Send SO
            </button>
          ) : isUploadApprovedSosBatch ? (
            <button type="button" className="batch-group__action" onClick={handleUploadApprovedSos}>
              Upload approved SOs
            </button>
          ) : isIssueArInvoiceBatch ? (
            <button
              type="button"
              className="batch-group__action"
              onClick={() => onIssueArInvoice?.(tickedActionCards)}
              disabled={!tickedActionCards.length}
            >
              Upload Invoices
            </button>
          ) : isSubmitByEmailBatch ? (
            <button
              type="button"
              className="batch-group__action batch-group__action--icon"
              onClick={() => onSubmitByEmail?.(submitCards)}
              disabled={!submitCards.length}
              aria-label={isBgpReadyToSubmitBatch ? "Submit" : "Submit by Email"}
              title={isBgpReadyToSubmitBatch ? "Submit" : "Submit by Email"}
            >
              <FiSend size={16} aria-hidden />
            </button>
          ) : isUploadPosBatch ? (
            <button
              type="button"
              className="batch-group__action"
              onClick={() => onUploadPos?.(tickedActionCards)}
              disabled={!tickedActionCards.length}
            >
              Upload POs
            </button>
          ) : isPoRequestBatch ? (
            <button
              type="button"
              className="batch-group__action"
              onClick={() => onRequestPo?.({ ...batch, cards: tickedActionCards })}
              disabled={!tickedActionCards.length}
            >
              Request PO
            </button>
          ) : !isSeFlowBatch || isSubmittedInvoicesColumn ? null : isAwaitingSeColumn && isSeUploadDone && seReviewTickedCards.length ? (
            <button
              type="button"
              className="batch-group__action"
              onClick={() => openSeReviewMoveModal({ ...batch, batchId })}
            >
              Review and Move
            </button>
          ) : isAwaitingSeColumn ? (
            <button
              type="button"
              className="batch-group__action"
              onClick={() =>
                onUploadSeApproval?.({ ...batch, cards: seReviewTickedCards, untickedCards: seReviewUntickedCards })
              }
              disabled={!seReviewTickedCards.length}
            >
              Upload SE Approval
            </button>
          ) : isSeReceivedColumn ? (
            <button
              type="button"
              className="batch-group__action"
              onClick={() => onUploadInvoice?.(batch)}
            >
              Upload Invoice
            </button>
          ) : (
            <button
              type="button"
              className="batch-group__action"
              onClick={handleSendSeRequest}
              disabled={!tickedSeCards.length}
            >
              Send For SE creation
            </button>
          )}

          {showSelectAll && (
            <button
              type="button"
              className={`kanban-card-select-toggle batch-group__select-all ${
                isAllSelected ? "is-selected" : ""
              } ${isSomeSelected ? "is-partial" : ""}`}
              onClick={handleToggleSelectAll}
              aria-pressed={isAllSelected}
              aria-label={isAllSelected ? "Deselect all cards" : "Select all cards"}
              title={isAllSelected ? "Deselect all" : "Select all"}
            >
              <span className="kanban-card-select-toggle-box" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {(isUngrouped || isExpanded) && (
        <div
          className="batch-group__cards"
          style={
            isMinimalView
              ? { gridTemplateColumns: MINIMAL_GRID_TEMPLATE, gap: `${MINIMAL_TILE_GAP}px` }
              : cardViewLevel >= 2
                ? { gridTemplateColumns: `repeat(${perRow}, ${cardWidth}px)`, gap: `${getCardGap(cardViewLevel)}px` }
                : { gridTemplateColumns: `repeat(${perRow}, ${cardWidth}px)` }
          }
        >
          {batch.cards.map((card, i) => (
            <CardItem
              key={card.id}
              card={card}
              index={startIndex + i}
              setSelectedCard={setSelectedCard ?? noop}
              columnTitle={columnTitle}
              workflowTitle={workflowTitle}
              fixedDimensions={{ width: cardWidth }}
              isSelectedForAction={getIsSelectedForAction(card)}
              onToggleSelectForAction={getToggleSelectForAction()}
              onSelectDragStart={isBoardSelection ? onCardSelectDragStart : undefined}
              onSelectDragEnter={isBoardSelection ? onCardSelectDragEnter : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}

BatchGroup.propTypes = {
  batch: PropTypes.shape({
    id: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired,
    cards: PropTypes.arrayOf(PropTypes.object).isRequired,
    isUngrouped: PropTypes.bool,
  }).isRequired,
  startIndex: PropTypes.number.isRequired,
  perRow: PropTypes.number.isRequired,
  cardWidth: PropTypes.number.isRequired,
  columnTitle: PropTypes.string,
  workflowTitle: PropTypes.string,
  selectedActionCardIds: PropTypes.arrayOf(PropTypes.string),
  hideCardSelect: PropTypes.bool,
  onToggleCardSelect: PropTypes.func,
  onCardSelectDragStart: PropTypes.func,
  onCardSelectDragEnter: PropTypes.func,
  setSelectedCard: PropTypes.func,
  onSendSeRequest: PropTypes.func,
  onUploadSeApproval: PropTypes.func,
  onUploadInvoice: PropTypes.func,
  onIssueArInvoice: PropTypes.func,
  onRequestPo: PropTypes.func,
  onUploadPos: PropTypes.func,
  onSubmitByEmail: PropTypes.func,
};
