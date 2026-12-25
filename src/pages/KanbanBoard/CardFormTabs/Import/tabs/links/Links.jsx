import { useEffect } from 'react';
import PropTypes from 'prop-types';
import { useNavigate } from 'react-router-dom';
import useCardLinksReducer from '@/store/CardLinksReducer';
import CardLinkRow from '@/pages/KanbanBoard/components/cards/components/shared/cardLinks/CardLinkRow';
import { CARD_LINK_GROUPS, openLinkedCard } from '@/pages/KanbanBoard/components/cards/components/shared/cardLinks/cardLinkUtils';
import '@/design/scss/pages/kanban-board/cardLinks.scss';

// "Links" tab of the card popup: every card linked to this one, by group. Read only (adding / removing links is phase 2).
function Links({ card }) {
  const navigate = useNavigate();
  const cardId = card?.id ?? card?.card_id;
  const links = useCardLinksReducer((s) => s.linksByCardId[String(cardId)]);
  const isLoading = useCardLinksReducer((s) => s.loadingByCardId[String(cardId)]);
  const getCardLinks = useCardLinksReducer((s) => s.getCardLinks);

  useEffect(() => {
    if (cardId != null) getCardLinks(cardId, { force: true });
  }, [cardId, getCardLinks]);

  if (!links) return <div className="card-links-tab"><div className="card-links-empty">{isLoading ? 'Loading...' : 'No link data.'}</div></div>;

  return (
    <div className="card-links-tab">
      {CARD_LINK_GROUPS.map((group) => {
        const list = links[group.key] ?? [];
        // Standalone task cards have no call, so the same-call group is left out for them.
        if (group.key === 'same_call' && links.call_id == null && list.length === 0) return null;
        return (
          <section key={group.key} className="card-links-group">
            <h4 className="card-links-group-title">
              <span className={`card-link-arrow card-link-arrow--${group.key}`} aria-hidden>
                <group.arrow size={13} />
              </span>
              {group.title}
              <span className="card-links-group-count">{list.length}</span>
            </h4>
            {list.length === 0 && <div className="card-links-empty">{group.empty}</div>}
            {list.map((link) => (
              <CardLinkRow
                key={link.card_id}
                link={link}
                arrow={group.arrow}
                onOpen={(l) => openLinkedCard(l, { navigate })}
              />
            ))}
          </section>
        );
      })}
    </div>
  );
}

Links.propTypes = {
  card: PropTypes.object,
};

export default Links;
