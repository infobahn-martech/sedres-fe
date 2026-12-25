import PropTypes from 'prop-types';
import { NO_ACCESS_TOOLTIP, canOpenLink, getLinkNote, isSplitLink } from './cardLinkUtils';
import '@/design/scss/pages/kanban-board/cardLinks.scss';

// One linked card. compact = the badge popover row (whole row opens it); otherwise the Links tab row with an Open button.
function CardLinkRow({ link, arrow, compact = false, onOpen }) {
  const canOpen = canOpenLink(link);
  const isArchived = Number(link.is_archived) === 1;
  let blockedReason;
  if (!canOpen) blockedReason = Number(link.can_open) === 1 ? 'Archived card' : NO_ACCESS_TOOLTIP;
  const note = compact ? '' : getLinkNote(link);

  const open = (e) => {
    e.stopPropagation();
    if (canOpen) onOpen(link);
  };

  return (
    <div
      className={`card-link-row${compact ? ' card-link-row--compact' : ''}${isArchived ? ' card-link-row--archived' : ''}${canOpen ? '' : ' card-link-row--locked'}`}
      onClick={compact ? open : undefined}
      title={blockedReason}
    >
      <span className="card-link-row-arrow" aria-hidden>{arrow}</span>
      <div className="card-link-row-main">
        <div className="card-link-row-title">
          <span className="card-link-row-id">#{link.card_id}</span> {link.title}
          {isSplitLink(link) && <span className="card-link-tag">Split</span>}
          {isArchived && <span className="card-link-tag card-link-tag--archived">Archived</span>}
        </div>
        <div className="card-link-row-meta">
          {link.board_name}
          {link.column_name && (
            <>
              {' \u00b7 '}
              {link.column_color && link.column_color.toLowerCase() !== '#ffffff' && (
                <span className="card-link-column-dot" style={{ backgroundColor: link.column_color }} aria-hidden />
              )}
              {link.column_name}
            </>
          )}
        </div>
        {note && <div className="card-link-row-note">{note}</div>}
      </div>
      {!compact && (
        <button type="button" className="card-link-open-btn" disabled={!canOpen} title={blockedReason} onClick={open}>
          Open &rsaquo;
        </button>
      )}
    </div>
  );
}

CardLinkRow.propTypes = {
  link: PropTypes.object.isRequired,
  arrow: PropTypes.string.isRequired,
  compact: PropTypes.bool,
  onOpen: PropTypes.func.isRequired,
};

export default CardLinkRow;
