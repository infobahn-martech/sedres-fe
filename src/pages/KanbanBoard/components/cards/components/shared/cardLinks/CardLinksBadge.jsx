import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { FiLink } from 'react-icons/fi';
import useCardLinksReducer from '@/store/CardLinksReducer';
import CardLinkRow from './CardLinkRow';
import { CARD_LINK_GROUPS, openLinkedCard } from './cardLinkUtils';
import '@/design/scss/pages/kanban-board/cardLinks.scss';

// "link N" badge on the card face; hover (or tap) lists the linked cards. link_count comes from get_full_board.
function CardLinksBadge({ card, cardsById, setSelectedCard }) {
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const popoverRef = useRef(null);
  // Where the list is drawn on the screen; null = closed.
  const [position, setPosition] = useState(null);
  const open = position !== null;
  const close = () => setPosition(null);
  const count = Number(card.linkCount);
  const cardId = card.id;
  const links = useCardLinksReducer((s) => s.linksByCardId[String(cardId)]);
  const isLoading = useCardLinksReducer((s) => s.loadingByCardId[String(cardId)]);
  const getCardLinks = useCardLinksReducer((s) => s.getCardLinks);

  const show = () => {
    const rect = wrapRef.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 288));
    // Opens upwards when there is more room above the badge than below it.
    setPosition(rect.top > window.innerHeight - rect.bottom
      ? { left, bottom: window.innerHeight - rect.top }
      : { left, top: rect.bottom });
    // card.raw is a new object after every board reload, which drops the cached list.
    getCardLinks(cardId, { source: card.raw });
  };

  // A tap outside closes it on touch screens, where there is no mouse leave. Scrolling the board
  // closes it too, because the list does not move with the card.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (!wrapRef.current?.contains(e.target) && !popoverRef.current?.contains(e.target)) close();
    };
    const onScroll = (e) => {
      if (!popoverRef.current?.contains(e.target)) close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  if (!Number.isFinite(count) || count <= 0) return null;

  const rows = CARD_LINK_GROUPS.flatMap((group) => (links?.[group.key] ?? []).map((link) => ({ link, arrow: group.arrow })));

  return (
    <span
      ref={wrapRef}
      className="card-links-badge-wrap"
      onMouseEnter={show}
      onMouseLeave={close}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className={`card-links-badge${open ? ' card-links-badge--open' : ''}`}
        onClick={show}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Links: ${count}`}
      >
        <FiLink size={12} aria-hidden />
        <span>{count}</span>
      </button>
      {open && createPortal(
        <div ref={popoverRef} className="card-links-popover" style={position}>
          <div className="card-links-popover-title">Links of this card</div>
          {isLoading && !links && <div className="card-links-popover-empty">Loading...</div>}
          {links && rows.length === 0 && <div className="card-links-popover-empty">No linked cards.</div>}
          {rows.map(({ link, arrow }) => (
            <CardLinkRow
              key={`${arrow}-${link.card_id}`}
              link={link}
              arrow={arrow}
              compact
              onOpen={(l) => openLinkedCard(l, { navigate, cardsById, onDone: close })}
            />
          ))}
          <div className="card-links-popover-footer">
            Click a card to open it &middot;{' '}
            <button
              type="button"
              className="card-links-see-all"
              onClick={() => {
                close();
                setSelectedCard({ ...card, openTab: 'Links' });
              }}
            >
              See all
            </button>
          </div>
        </div>,
        document.body
      )}
    </span>
  );
}

CardLinksBadge.propTypes = {
  card: PropTypes.shape({ id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), linkCount: PropTypes.number }).isRequired,
  cardsById: PropTypes.object,
  setSelectedCard: PropTypes.func.isRequired,
};

export default CardLinksBadge;
