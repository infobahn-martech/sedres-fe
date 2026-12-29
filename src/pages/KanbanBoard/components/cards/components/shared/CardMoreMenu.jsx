import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";
import { FiChevronRight, FiDroplet, FiHash, FiLink, FiMoreVertical, FiSmile, FiTag, FiTrash2 } from "react-icons/fi";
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

const MENU_WIDTH = 290;
const PANEL_HEIGHT = 320;
const GAP = 4;
const SUB_WIDTH = 200;
const COLOR_WIDTH = 240;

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
  const [subPosition, setSubPosition] = useState(null);
  /* The menu stays open beside a submenu, so a slow list must not land in the next one. */
  const latestPicker = useRef(null);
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

  const floatAt = (top, left) => ({
    position: "fixed",
    top: Math.max(8, Math.min(top, window.innerHeight - PANEL_HEIGHT)),
    left: Math.max(8, left),
    zIndex: 13040,
  });

  const openMenu = () => {
    const rect = triggerRef.current.getBoundingClientRect();
    /* Beside the card, never over it; flips left when the menu plus a submenu would not fit on the right. */
    const cardRect = triggerRef.current.closest(".kanban-card")?.getBoundingClientRect() ?? rect;
    const fitsRight = cardRect.right + 8 + MENU_WIDTH + GAP + META_PICKER_WIDTH <= window.innerWidth;
    setPosition({
      ...floatAt(rect.top, fitsRight ? cardRect.right + 8 : cardRect.left - MENU_WIDTH - 8),
      opensRight: fitsRight,
    });
    setView("menu");
  };

  /* Flyout next to the menu, level with the clicked row, on the side away from the card. */
  const openSub = (nextView, e) => {
    const row = e.currentTarget.getBoundingClientRect();
    const menu = e.currentTarget.closest(".card-more__menu").getBoundingClientRect();
    const width = nextView === "color" ? COLOR_WIDTH : SUB_WIDTH;
    const left = position.opensRight ? menu.right + GAP : menu.left - width - GAP;
    setSubPosition(floatAt(row.top, left));
    setView(nextView);
  };

  const openMetaPicker = async (key, e) => {
    const config = BOARD_META_PICKERS[key];
    latestPicker.current = key;
    setItems([]);
    setLoading(true);
    openSub(key, e);
    try {
      const res = await config.fetchByBoard(context.boardId);
      if (latestPicker.current !== key) return;
      setItems(unwrapListFromApi(res?.data, config.listKeys).map(config.normalizeRow));
    } catch (err) {
      notify(err?.response?.data?.message || config.loadError, "error");
    } finally {
      if (latestPicker.current === key) setLoading(false);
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

  /* Two per row; "divided" starts the group under the line. */
  const options = [
    { label: "Stickers", icon: <FiSmile size={13} aria-hidden />, submenu: "sticker", onClick: (e) => openMetaPicker("sticker", e) },
    { label: "Tags", icon: <FiTag size={13} aria-hidden />, submenu: "tag", onClick: (e) => openMetaPicker("tag", e) },
    { label: "Color", icon: <FiDroplet size={13} aria-hidden />, submenu: "color", onClick: (e) => openSub("color", e) },
    {
      label: "Discard",
      icon: <FiTrash2 size={13} aria-hidden />,
      submenu: "discard",
      disabled: !canDiscard,
      onClick: (e) => {
        setReason("");
        openSub("discard", e);
      },
    },
    { divided: true, label: "Copy ID", icon: <FiHash size={13} aria-hidden />, onClick: () => copy(String(card.id), "Card ID copied.") },
    { divided: true, label: "Copy Link", icon: <FiLink size={13} aria-hidden />, onClick: () => copy(cardLink, "Card link copied.") },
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
        onClick={() => (view ? setView(null) : openMenu())}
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
            <ul
              className="card-more__menu"
              style={{ ...position, opensRight: undefined, width: MENU_WIDTH }}
              role="menu"
            >
              {options.map(({ label, onClick, disabled, icon, submenu, divided }) => (
                <li key={label} role="none" className={divided ? "is-divided" : undefined}>
                  <button
                    type="button"
                    role="menuitem"
                    className={submenu && view === submenu ? "is-open" : undefined}
                    aria-haspopup={submenu ? "true" : undefined}
                    aria-expanded={submenu ? view === submenu : undefined}
                    onClick={onClick}
                    disabled={disabled}
                  >
                    {icon}
                    {label}
                    {submenu ? <FiChevronRight size={12} className="ms-auto" aria-hidden /> : null}
                  </button>
                </li>
              ))}
            </ul>
            {meta && (
              <CardMetaPickerPopover
                key={view}
                filterable
                width={SUB_WIDTH}
                header={metaConfig.header}
                floaterStyle={subPosition}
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
                style={{ ...subPosition, width: SUB_WIDTH }}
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
              <div style={subPosition}>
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
