import { FiArrowRight, FiArrowUp, FiLayers } from 'react-icons/fi';
import { TbArrowsLeftRight } from 'react-icons/tb';

// Groups of get_card_links, in the order the Links tab draws them.
export const CARD_LINK_GROUPS = [
  { key: 'parent', arrow: FiArrowUp, title: 'Parent', empty: 'No parent card.' },
  { key: 'children', arrow: FiArrowRight, title: 'Children', empty: 'No child cards.' },
  { key: 'relatives', arrow: TbArrowsLeftRight, title: 'Relatives', empty: 'No related cards.' },
  { key: 'same_call', arrow: FiLayers, title: 'Same call on other boards', empty: 'No other cards on this call.' },
];

export const NO_ACCESS_TOOLTIP = 'No access to this board';

// The board has no archived cards to open, so an archived link is shown but cannot be opened.
export const canOpenLink = (link) => Number(link?.can_open) === 1 && Number(link?.is_archived) !== 1;

export const isSplitLink = (link) => String(link?.custom_link_type ?? '').trim().toLowerCase() === 'split';

const formatLinkDate = (value) => {
  const date = new Date(String(value ?? '').replace(' ', 'T'));
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

// Line under a relative row, e.g. "Split on 23 Dec 2026 by R. Khan: SO-1002, SO-1003".
export const getLinkNote = (link) => {
  const description = String(link?.description ?? '').trim();
  if (!isSplitLink(link)) return description;
  const date = formatLinkDate(link.created_date);
  const detail = description.replace(/^split:\s*/i, '');
  return `Split${date ? ` on ${date}` : ''}${link.created_by_name ? ` by ${link.created_by_name}` : ''}${detail ? `: ${detail}` : ''}`;
};

// Same board and loaded: scroll to the card and flash it. Returns false when the card is not on screen.
export const flashBoardCard = (cardId) => {
  const el = document.querySelector(`[data-rfd-draggable-id="${String(cardId)}"]`);
  if (!el) return false;
  // Instant: a smooth scroll left off-screen cards where they were on the board.
  el.scrollIntoView({ block: 'center', inline: 'center' });
  el.classList.add('card-link-flash');
  setTimeout(() => el.classList.remove('card-link-flash'), 2000);
  return true;
};

// Opens a linked card: in place when it is loaded on this board (cardsById), else through the board's ?card= link.
export const openLinkedCard = (link, { navigate, cardsById, onDone }) => {
  if (!canOpenLink(link)) return;
  onDone?.();
  const isLoaded = cardsById?.[String(link.card_id)];
  if (isLoaded && flashBoardCard(link.card_id)) return;
  navigate(`/kanban-board/${link.board_id}?card=${link.card_id}`);
};
