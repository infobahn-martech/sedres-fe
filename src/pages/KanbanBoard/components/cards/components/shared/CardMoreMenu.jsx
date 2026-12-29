import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";
import { FiCopy, FiDroplet, FiHash, FiLink, FiMoreVertical, FiSmile, FiTag, FiTrash2 } from "react-icons/fi";
import { notify } from "@/components/Toaster";
import usePermissions from "@/shared/hooks/usePermissions";
import { PERMISSION_MODULES } from "@/shared/constants/permissions";
import { hasRole, ROLES } from "@/shared/constants/roles";
import { getFirstUserRoleId } from "@/shared/helpers/groUserRoles";
import useAuthReducer from "@/store/AuthReducer";
import useCardDiscardReducer from "@/store/CardDiscardReducer";
import SedresColorPicker from "@/components/SedresColorPicker/SedresColorPicker";
import { normalizeHexColor } from "@/components/SedresColorPicker/sedresColorPickerConstants";
import kanbanBoardService from "@/services/kanbanBoardService";
import {
  BOARD_META_PICKERS,
  CardMetaPickerPopover,
  META_PICKER_WIDTH,
  unwrapListFromApi,
} from "@/pages/KanbanBoard/utils/cardMetaPickers";
import { CardMenuContext } from "./cardMenuContext";
import "./CardMoreMenu.scss";

const MENU_WIDTH = 190;
const PANEL_HEIGHT = 320;

const META_UPDATES = {
  sticker: {
    manageType: "card_sticker",
    selectedId: (card) => card.card_sticker_id,
    update: (card_id, id) => kanbanBoardService.updateCardSticker({ card_id, card_sticker_id: id }),
  },
  tag: {
    manageType: "card_tag",
    selectedId: (card) => card.card_tag_id,
    update: (card_id, id) => kanbanBoardService.updateCardTag({ card_id, card_tag_id: id }),
  },
};

function CardMoreMenu({ card }) {
  const context = useContext(CardMenuContext);
  const { hasModule } = usePermissions();
  const userProfile = useAuthReducer((state) => state.userProfile);
  const canDiscard = hasRole(getFirstUserRoleId(userProfile), ROLES.PORT_MANAGER);
  const triggerRef = useRef(null);
  /* null = closed, else "menu" | "sticker" | "tag" | "color" | "discard" */
  const [view, setView] = useState(null);
  const [position, setPosition] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reason, setReason] = useState("");
  const discardCard = useCardDiscardReducer((state) => state.discardCard);

  useEffect(() => {
    if (!view) return undefined;
    const onKeyDown = (e) => e.key === "Escape" && setView(null);
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [view]);

  if (!context || !hasModule(PERMISSION_MODULES.KANBAN_CARD)) return null;

  const open = (nextView) => {
    const rect = triggerRef.current.getBoundingClientRect();
    const width = nextView === "menu" ? MENU_WIDTH : META_PICKER_WIDTH;
    /* Beside the card, never over it; flips to the left when the right side has no room. */
    const cardRect = triggerRef.current.closest(".kanban-card")?.getBoundingClientRect() ?? rect;
    const fitsRight = cardRect.right + 8 + width <= window.innerWidth;
    setPosition({
      position: "fixed",
      top: Math.max(8, Math.min(rect.top, window.innerHeight - PANEL_HEIGHT)),
      left: fitsRight ? cardRect.right + 8 : Math.max(8, cardRect.left - width - 8),
      zIndex: 13040,
    });
    setView(nextView);
  };

  const openMetaPicker = async (key) => {
    const config = BOARD_META_PICKERS[key];
    setItems([]);
    setLoading(true);
    open(key);
    try {
      const res = await config.fetchByBoard(context.boardId);
      setItems(unwrapListFromApi(res?.data, config.listKeys).map(config.normalizeRow));
    } catch (err) {
      notify(err?.response?.data?.message || config.loadError, "error");
    } finally {
      setLoading(false);
    }
  };

  const save = async (request, successMessage) => {
    setSaving(true);
    try {
      const res = await request();
      if (res?.data?.status === "error") throw new Error(res.data.message);
      notify(successMessage, "success");
      setView(null);
      context.onChanged();
    } catch (err) {
      notify(err?.response?.data?.message || err?.message || "Could not update the card.", "error");
    } finally {
      setSaving(false);
    }
  };

  const copy = (text, successMessage) => {
    setView(null);
    navigator.clipboard.writeText(text).then(
      () => notify(successMessage, "success"),
      () => notify("Could not copy to the clipboard.", "error")
    );
  };

  const cardLink = `${window.location.origin}${window.location.pathname}?card=${encodeURIComponent(card.id)}`;

  const options = [
    { label: "Stickers", icon: <FiSmile size={15} aria-hidden />, onClick: () => openMetaPicker("sticker") },
    { label: "Tags", icon: <FiTag size={15} aria-hidden />, onClick: () => openMetaPicker("tag") },
    { label: "Color", icon: <FiDroplet size={15} aria-hidden />, onClick: () => open("color") },
    { label: "Copy Link", icon: <FiLink size={15} aria-hidden />, onClick: () => copy(cardLink, "Card link copied.") },
    { label: "Copy ID", icon: <FiHash size={15} aria-hidden />, onClick: () => copy(String(card.id), "Card ID copied.") },
    {
      label: "Discard",
      icon: <FiTrash2 size={15} aria-hidden />,
      disabled: !canDiscard,
      onClick: () => {
        setReason("");
        open("discard");
      },
    },
  ];

  const metaConfig = BOARD_META_PICKERS[view];
  const meta = META_UPDATES[view];
  const selectedId = meta ? String(meta.selectedId(card) ?? "") : "";

  /* React events bubble through portals, so keep them away from the card's click and drag handlers. */
  const stop = (e) => e.stopPropagation();

  return (
    <span className="card-more" onClick={stop} onMouseDown={stop} onTouchStart={stop} onKeyDown={stop}>
      <button
        ref={triggerRef}
        type="button"
        className="card-more__trigger"
        onClick={() => (view ? setView(null) : open("menu"))}
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={Boolean(view)}
        title="More options"
      >
        <FiMoreVertical size={15} aria-hidden />
      </button>
      {view &&
        createPortal(
          <>
            <div className="card-more__overlay" onClick={() => setView(null)} />
            {view === "menu" && (
              <ul className="card-more__menu" style={{ ...position, width: MENU_WIDTH }} role="menu">
                {options.map(({ label, onClick, disabled, icon }) => (
                  <li key={label} role="none">
                    <button type="button" role="menuitem" onClick={onClick} disabled={disabled}>
                      {icon}
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {meta && (
              <CardMetaPickerPopover
                header={metaConfig.header}
                floaterStyle={position}
                loading={loading}
                items={items}
                selectedId={selectedId}
                saving={saving}
                emptyLabel={metaConfig.emptyLabel}
                hasBoardId
                showRowIcon={metaConfig.showRowIcon}
                onSelect={(row) => save(() => meta.update(card.id, row.id), `${metaConfig.header} updated.`)}
                hasSelection={Boolean(selectedId)}
                removeLabel={`Remove ${view}`}
                onRemove={() =>
                  save(
                    () => kanbanBoardService.removeCardManagementItem({ card_id: card.id, manage_type: meta.manageType }),
                    `${metaConfig.header} removed.`
                  )
                }
              />
            )}
            {view === "discard" && (
              <form
                className="card-more__discard"
                style={{ ...position, width: META_PICKER_WIDTH }}
                onSubmit={(e) => {
                  e.preventDefault();
                  save(
                    () => discardCard({ card_id: Number(card.id), reason: reason.trim() }),
                    "Card discarded."
                  );
                }}
              >
                <label htmlFor={`discard-reason-${card.id}`}>Discard card ID {card.id}?</label>
                <textarea
                  id={`discard-reason-${card.id}`}
                  className="form-control form-control-sm"
                  rows={3}
                  placeholder="Discard Reason"
                  aria-label="Discard Reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  autoFocus
                />
                <div className="d-flex justify-content-end gap-2">
                  <button type="button" className="btn btn-sm btn-light" onClick={() => setView(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-sm btn-danger" disabled={saving || !reason.trim()}>
                    {saving ? "Discarding..." : "Discard"}
                  </button>
                </div>
              </form>
            )}
            {view === "color" && (
              <div style={position}>
                <SedresColorPicker
                  ariaLabel="Pick card color"
                  initialHex={normalizeHexColor(card.color || "#2A00FF")}
                  className="kanban-dashboard-color-picker-popover--floating"
                  onApply={(hex) =>
                    save(
                      () => kanbanBoardService.updateCardColor({ card_id: card.id, card_color: hex }),
                      "Card color updated."
                    )
                  }
                  onCancel={() => setView(null)}
                />
              </div>
            )}
          </>,
          document.body
        )}
    </span>
  );
}

CardMoreMenu.propTypes = {
  card: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    color: PropTypes.string,
    card_tag_id: PropTypes.string,
    card_sticker_id: PropTypes.string,
  }).isRequired,
};

export default CardMoreMenu;
