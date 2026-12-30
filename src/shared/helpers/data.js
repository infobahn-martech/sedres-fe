// ============================================
// Kanban board normalization (API → FE workflow shape)
// ============================================
// Normalized workflow:
// { id, title, columnOrder, columns, swimlaneOrder, swimlanes, cards, boardId? }
// columns[colKey]: { id, title, color, wipLimit, cardsPerRow, stageId, stageTitle, backgroundColor }
// swimlanes[laneId]: { id, title, color?, cardMap: { [colKey]: cardId[] } }
// cards[cardId]: { id, laneId, columnId, ... }

const DEFAULT_CARDS_PER_ROW = 2;

/**
 * Accepts valid 3/6/8 digit hex (with #); otherwise returns fallback.
 * @param {unknown} value
 * @param {string} [fallback='#ffffff']
 * @returns {string}
 */
export function normalizeHexColor(value, fallback = "#ffffff") {
  if (value == null || typeof value !== "string") return fallback;
  const s = value.trim();
  if (!s.startsWith("#")) return fallback;
  const hex = s.slice(1);
  if (/^[0-9a-fA-F]{3}$/.test(hex) || /^[0-9a-fA-F]{6}$/.test(hex) || /^[0-9a-fA-F]{8}$/.test(hex)) {
    return `#${hex.toLowerCase()}`;
  }
  return fallback;
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * Picks the reference number shown on a card: first invoice no, then PO no from
 * `sales_orders`, falling back to the sales order no.
 * @param {object} card - raw API card
 * @returns {string}
 */
function resolveCardReferenceNo(card) {
  const salesOrders = safeArray(card.sales_orders);
  const pick = (key) => {
    const match = salesOrders.find((so) => so?.[key] != null && String(so[key]).trim() !== "");
    return match ? String(match[key]).trim() : "";
  };
  const fallbackSalesOrderNo =
    card.sales_order_no != null && String(card.sales_order_no).trim() !== ""
      ? String(card.sales_order_no).trim()
      : "";
  return pick("invoice_no") || pick("po_number") || fallbackSalesOrderNo || pick("sales_order_no");
}

/**
 * The first final invoice ready in `sales_orders` (DA board); `full_invoice` is null until one is.
 * @param {object} card - raw API card
 * @returns {{ url: string, name: string }}
 */
function resolveCardFullInvoice(card) {
  const invoice = safeArray(card.sales_orders).find(
    (so) => so?.full_invoice?.url != null && String(so.full_invoice.url).trim() !== ""
  )?.full_invoice;
  return {
    url: invoice ? String(invoice.url).trim() : "",
    name: invoice?.name ? String(invoice.name).trim() : "",
  };
}

/**
 * Flattens a stage's column tree into leaf columns (rendered as real board tracks).
 * A column with a non-empty `children` array is a pure header group: it is not rendered
 * itself, its children become the tracks, tagged with the parent's id/name for header grouping.
 * @param {object[]} cols - `stage.columns` or a column's `children`
 * @param {string|null} [parentColumnId]
 * @param {string|null} [parentTitle]
 * @returns {object[]} flat list of column nodes with `_parentColumnId` / `_parentTitle`
 */
function flattenStageColumns(cols, parentColumnId = null, parentTitle = null) {
  const result = [];
  for (const col of safeArray(cols)) {
    const children = safeArray(col?.children);
    if (children.length > 0) {
      const colId = col?.column_id != null ? String(col.column_id) : parentColumnId;
      result.push(...flattenStageColumns(children, colId, col?.column_name || parentTitle));
    } else {
      result.push({ ...col, _parentColumnId: parentColumnId, _parentTitle: parentTitle });
    }
  }
  return result;
}

/**
 * get_full_board's per-card `task_details` → document checklist counters, or null when the card
 * has no documents to track. `uploaded` includes verified docs, so "awaiting review" is derived.
 * @param {unknown} details
 * @returns {{ total: number, uploaded: number, verified: number, pending: number, rejected: number, awaiting: number, reuploaded: number, label: string } | null}
 */
function mapTaskDocsFromApi(details) {
  if (!details || typeof details !== "object") return null;
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const total = num(details.documents_total);
  if (total === 0) return null;
  const uploaded = num(details.documents_uploaded);
  const verified = Math.min(num(details.documents_verified), total);
  const rejected = Math.min(num(details.documents_rejected), total - verified);
  const pending = Math.min(
    details.documents_pending != null ? num(details.documents_pending) : Math.max(0, total - uploaded),
    total - verified - rejected
  );
  const awaiting = Math.max(0, total - verified - rejected - pending);
  const label = String(details.documents_label ?? "").trim() || `${uploaded}/${total}`;
  const reuploaded = num(details.documents_reuploaded);
  return { total, uploaded, verified, pending, rejected, awaiting, reuploaded, label };
}

/** Flattens get_full_board's per-card `child_cards` (grouped by card type) into one list of linked cards. */
function mapChildCardsFromApi(groups) {
  return safeArray(groups).flatMap((group) =>
    safeArray(group?.cards)
      .filter((c) => c?.card_id != null)
      .map((c) => ({
        id: String(c.card_id),
        boardId: c.board_id != null ? String(c.board_id) : "",
        title: String(c.title ?? "").trim() || `Card #${c.card_id}`,
        label: String(c.display_label ?? c.title ?? "").trim() || `Card #${c.card_id}`,
        columnName: String(c.column_name ?? "").trim(),
        stageName: String(c.stage_name ?? "").trim(),
        stageColor: String(c.stage_color ?? "").trim(),
        typeName: String(group.type_name ?? "").trim(),
        typeColor: String(group.color_code ?? "").trim(),
      }))
  );
}

/**
 * Flattens get_full_board's per-card `task_cards` (grouped by card type) into one list of
 * child task cards, oldest first, so the card can render them as a left→right task flow.
 * @param {unknown} groups
 * @returns {Array<{ id: string, title: string, boardId: string, workflowId: string, columnId: string, columnName: string, completedDate: string, dueDate: string, assignedToName: string, typeName: string, typeColor: string, typeIcon: string }>}
 */
function mapTaskCardsFromApi(groups) {
  if (!Array.isArray(groups)) return [];
  const str = (v) => (v != null && String(v).trim() !== "" ? String(v).trim() : "");
  const out = [];
  const seen = new Set();
  for (const group of groups) {
    for (const t of safeArray(group?.cards)) {
      const id = str(t?.card_id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        title: str(t.title) || str(t.task_name) || `Task #${id}`,
        boardId: str(t.board_id),
        workflowId: str(t.workflow_id),
        columnId: str(t.column_id),
        columnName: str(t.column_name),
        completedDate: str(t.completed_date),
        dueDate: str(t.due_date),
        createdDate: str(t.created_date),
        assignedToName: str(t.assigned_to_name),
        typeName: str(group?.type_name),
        typeColor: str(group?.color_code),
        typeIcon: str(group?.icon_name),
      });
    }
  }
  return out.sort(
    (a, b) => a.createdDate.localeCompare(b.createdDate) || Number(a.id) - Number(b.id)
  );
}

/**
 * Maps one workflow object from GET kanban_board/get_full_board/{board_id} into the FE board shape.
 * @param {object} workflow - single element of response.data
 * @returns {object|null}
 */
export function mapBoardWorkflowFromApi(workflow) {
  if (!workflow || typeof workflow !== "object") return null;

  const wfId = workflow.workflow_id != null ? String(workflow.workflow_id) : null;
  if (wfId == null) return null;

  const title = workflow.workflow_name || "Untitled Workflow";
  const isTaskWorkflow = title === "Task Workflow";
  const workflowRoleId = workflow.role_id ?? null;
  const boardId =
    workflow.board_id != null && workflow.board_id !== "" ? String(workflow.board_id) : undefined;

  const columnOrder = [];
  const columns = {};
  const stages = safeArray(workflow.stages);

  for (const stage of stages) {
    const stageId = stage?.stage_id != null ? String(stage.stage_id) : "";
    const stageTitle = stage?.stage_name || "";
    const stageColor = normalizeHexColor(stage?.color_code, "#cccccc");

    for (const col of flattenStageColumns(stage?.columns)) {
      const colId = col?.column_id;
      if (colId == null) continue;
      const colKey = String(colId);
      if (!columns[colKey]) {
        columnOrder.push(colKey);
      }
      columns[colKey] = {
        id: colKey,
        title: col?.column_name || "Column",
        description: col?.column_description?.trim() || "",
        color: stageColor,
        stageId,
        stageTitle,
        wipLimit: null,
        cardsPerRow: Number(col?.cards_per_row) || 1,
        backgroundColor: normalizeHexColor(col?.background_color, "#ffffff"),
        parentColumnId: col._parentColumnId ?? null,
        parentTitle: col._parentTitle ?? null,
      };
    }
  }

  const swimlaneList = safeArray(workflow.swimlanes);
  const swimlaneOrder = [...swimlaneList]
    .sort((a, b) => {
      const oa = Number(a?.swimlane_order);
      const ob = Number(b?.swimlane_order);
      const sa = Number.isFinite(oa) ? oa : 0;
      const sb = Number.isFinite(ob) ? ob : 0;
      if (sa !== sb) return sa - sb;
      return String(a?.swimlane_id ?? "").localeCompare(String(b?.swimlane_id ?? ""));
    })
    .map((sl) => (sl?.swimlane_id != null ? String(sl.swimlane_id) : ""))
    .filter((id) => id !== "");

  /** @type {Record<string, { id: string, title: string, color: string, cardMap: Record<string, string[]> }>} */
  const swimlanes = {};

  for (const swimlaneId of swimlaneOrder) {
    const sl = swimlaneList.find((s) => String(s?.swimlane_id) === swimlaneId);
    swimlanes[swimlaneId] = {
      id: swimlaneId,
      title: sl?.swimlane_name || `Swimlane ${swimlaneId}`,
      color: normalizeHexColor(sl?.color_code, "#ffffff"),
      users: safeArray(sl?.swimlane_users),
      cardMap: {},
    };
  }

  const emptyCardMap = () =>
    Object.fromEntries(columnOrder.map((k) => [k, []]));

  for (const id of swimlaneOrder) {
    swimlanes[id].cardMap = emptyCardMap();
  }

  if (swimlaneOrder.length === 0 && columnOrder.length > 0) {
    swimlaneOrder.push("default");
    swimlanes.default = {
      id: "default",
      title: "Default",
      color: normalizeHexColor(undefined, "#ffffff"),
      cardMap: emptyCardMap(),
    };
  }

  const cards = {};

  const ensureLane = (laneKey) => {
    if (swimlanes[laneKey]) return;
    swimlaneOrder.push(laneKey);
    swimlanes[laneKey] = {
      id: laneKey,
      title: `Swimlane ${laneKey}`,
      color: normalizeHexColor(undefined, "#ffffff"),
      cardMap: emptyCardMap(),
    };
  };

  for (const stage of stages) {
    const stageColor = normalizeHexColor(stage?.color_code, "#cccccc");

    for (const col of flattenStageColumns(stage?.columns)) {
      const colId = col?.column_id;
      if (colId == null) continue;
      const colKey = String(colId);
      if (!columns[colKey]) continue;

      const rawMap = col?.cards_by_swimlane;
      const byLane =
        rawMap && typeof rawMap === "object" && !Array.isArray(rawMap) ? rawMap : {};

      for (const swimlaneId of Object.keys(byLane)) {
        ensureLane(String(swimlaneId));
        const list = Array.isArray(byLane[swimlaneId]) ? byLane[swimlaneId] : [];

        for (const card of list) {
          const cardId = card?.card_id != null ? String(card.card_id) : null;
          if (!cardId) continue;
          const laneKey = String(swimlaneId);

          if (cards[cardId]) {
            continue;
          }

          const kpiRaw = card.kpi_percentage;
          let progress = null;
          if (kpiRaw != null && String(kpiRaw).trim() !== "") {
            const n = Number(kpiRaw);
            if (Number.isFinite(n) && n >= 0) progress = n;
          }
          const timelineRaw = card.timeline;
          const timeLeft =
            timelineRaw != null && String(timelineRaw).trim() !== ""
              ? String(timelineRaw).trim()
              : null;

          const perCardColor =
            card?.card_color != null && String(card.card_color).trim() !== ""
              ? normalizeHexColor(String(card.card_color).trim(), stageColor)
              : null;

          // FE display: vesselName / taskName / cardName / title, user (avatar), timeLeft, progress — see CardItem ApiKanbanCardFull.
          cards[cardId] = {
            id: cardId,
            laneId: laneKey,
            columnId: colKey,
            workflow_id: wfId,
            workflow_role_id: workflowRoleId,
            workflow_name: title,
            // get_full_board per-card flag: 1 marks a DA board card (see CardItem).
            // Carried through raw (backend sends 1 / "1") and interpreted at the use site.
            da_board: card.da_board ?? null,
            // get_full_board per-card flag: "missing" when the SCC signature check found no signature.
            signature_status: card.signature_status ?? null,
            // get_full_board per-card: { state: "client_rejected", reason, ... } on a card the client rejected.
            da_return: card.da_return ?? null,
            // get_full_board per-card flag: true while the card's export approval is pending (hides the batch tick).
            isExportApprovalCard:
              card.is_export_approval_card === true ||
              card.is_export_approval_card === 1 ||
              card.is_export_approval_card === "1",
            title: card.card_name || "",
            name: card.billing_entity || "",
            user: card.username || "",
            // get_full_board per-card assignees: [{ user_id, name }] — rendered as overlapping avatars on the card.
            assignees: Array.isArray(card.assignees)
              ? card.assignees
                  .filter((a) => a && a.name != null && String(a.name).trim() !== "")
                  .map((a) => ({
                    userId: a.user_id != null ? String(a.user_id) : "",
                    name: String(a.name).trim(),
                  }))
              : [],
            vesselName: card.vessel_name || "",
            deliveryDate: String(card.delivery_date ?? "").trim(),
            deliveryTime: String(card.delivery_time ?? "").trim(),
            taskName:
              card.task_name != null && String(card.task_name).trim() !== ""
                ? String(card.task_name).trim()
                : "",
            taskId:
              card.task_id != null && String(card.task_id).trim() !== ""
                ? String(card.task_id).trim()
                : "",
            port: card.port_id != null && String(card.port_id).trim() !== "" ? String(card.port_id) : "",
            callId: String(card.call_id || ""),
            vesselId: String(card.vessel_id || ""),
            hasLinkedCall: card.has_linked_call === true || card.has_linked_call === "1" || card.has_linked_call === 1,
            linkedCardIds: Array.isArray(card.linked_card_id)
              ? card.linked_card_id.map((id) => String(id)).filter((id) => id !== cardId)
              : [],
            userId: String(card.user_id || ""),
            entityLogo:
              card.entity_logo && String(card.entity_logo).trim()
                ? String(card.entity_logo).trim()
                : "",
            createdDate: card.created_date && String(card.created_date).trim() ? String(card.created_date).trim() : "",
            progress,
            timeLeft,
            color: perCardColor ?? stageColor,
            cardName: card.card_name || "",
            billingEntity: card.billing_entity || "",
            billingEntityColor: normalizeHexColor(card.billing_entity_color, ""),
            salesOrderNo:
              card.sales_order_no != null && String(card.sales_order_no).trim() !== ""
                ? String(card.sales_order_no).trim()
                : "",
            referenceNo: resolveCardReferenceNo(card),
            salesOrderNos: safeArray(card.sales_order_nos).length
              ? safeArray(card.sales_order_nos)
                  .filter((so) => so?.sales_order_no != null && String(so.sales_order_no).trim() !== "")
                  .map((so) => ({
                    no: String(so.sales_order_no).trim(),
                    color: normalizeHexColor(so.color_code, ""),
                  }))
              : // DA board sends `sales_orders` only: one number per SO (invoice, else PO, else SO no).
                safeArray(card.sales_orders)
                  .map((so) => ({
                    no: String(so?.invoice_no || so?.po_number || so?.sales_order_no || "").trim(),
                    color: normalizeHexColor(so?.color_code, ""),
                  }))
                  .filter((so) => so.no !== ""),
            fullInvoice: resolveCardFullInvoice(card),
            card_type_id:
              card.card_type_id != null && String(card.card_type_id).trim() !== ""
                ? String(card.card_type_id)
                : null,
            card_tag_id:
              card.card_tag_id != null && String(card.card_tag_id).trim() !== ""
                ? String(card.card_tag_id)
                : card.tag_id != null && String(card.tag_id).trim() !== ""
                  ? String(card.tag_id)
                  : null,
            // Same keys patchCardTag writes, so a tag change shows without a refetch.
            tag_name: String(card.tag_name ?? "").trim(),
            tag_color_code: normalizeHexColor(card.tag_color, ""),
            card_blocker_id:
              card.card_blocker_id != null && String(card.card_blocker_id).trim() !== ""
                ? String(card.card_blocker_id)
                : null,
            blockerIcon:
              card.blocker_icon != null && String(card.blocker_icon).trim() !== ""
                ? String(card.blocker_icon).trim()
                : null,
            blockerColor:
              card.blocker_color != null && String(card.blocker_color).trim() !== ""
                ? String(card.blocker_color).trim()
                : null,
            blockerName:
              card.blocker_name != null && String(card.blocker_name).trim() !== ""
                ? String(card.blocker_name).trim()
                : null,
            card_sticker_id:
              card.card_sticker_id != null && String(card.card_sticker_id).trim() !== ""
                ? String(card.card_sticker_id)
                : null,
            stickerIcon:
              card.sticker_icon != null && String(card.sticker_icon).trim() !== ""
                ? String(card.sticker_icon).trim()
                : null,
            stickerColor:
              card.sticker_color != null && String(card.sticker_color).trim() !== ""
                ? String(card.sticker_color).trim()
                : null,
            blinkColor:
              card.blink_color != null && String(card.blink_color).trim() !== ""
                ? String(card.blink_color).trim()
                : null,
            stickerName:
              card.sticker_name != null && String(card.sticker_name).trim() !== ""
                ? String(card.sticker_name).trim()
                : null,
            cardTypeIcon:
              card.card_type_icon != null && String(card.card_type_icon).trim() !== ""
                ? String(card.card_type_icon).trim()
                : null,
            cardTypeColor:
              card.card_type_color != null && String(card.card_type_color).trim() !== ""
                ? String(card.card_type_color).trim()
                : null,
            cardTypeName:
              card.card_type_name != null && String(card.card_type_name).trim() !== ""
                ? String(card.card_type_name).trim()
                : null,
            creditLimit:
              card.credit_limit != null && String(card.credit_limit).trim() !== ""
                ? Number(card.credit_limit)
                : null,
            transportCount:
              card.transport_count != null && String(card.transport_count).trim() !== ""
                ? Number(card.transport_count)
                : null,
            hotelCount:
              card.hotel_count != null && String(card.hotel_count).trim() !== ""
                ? Number(card.hotel_count)
                : null,
            medicalCount:
              card.medical_count != null && String(card.medical_count).trim() !== ""
                ? Number(card.medical_count)
                : null,
            materialManagementCount:
              card.material_management_count != null && String(card.material_management_count).trim() !== ""
                ? Number(card.material_management_count)
                : null,
            wasteDisposalCount:
              card.waste_disposal != null && String(card.waste_disposal).trim() !== ""
                ? Number(card.waste_disposal)
                : null,
            subtaskTotal:
              card.subtask_total != null && String(card.subtask_total).trim() !== ""
                ? Number(card.subtask_total)
                : null,
            subtaskCompleted:
              card.subtask_completed != null && String(card.subtask_completed).trim() !== ""
                ? Number(card.subtask_completed)
                : null,
            subtaskStatus:
              card.subtask_status != null && String(card.subtask_status).trim() !== ""
                ? String(card.subtask_status).trim()
                : null,
            // get_full_board: checklist_doc 1 + checklist_doc_rejected[] → documents that must be re-uploaded.
            checklistDocRejected:
              String(card.checklist_doc ?? "").trim() === "1" && Array.isArray(card.checklist_doc_rejected)
                ? card.checklist_doc_rejected.map((doc) => ({
                    id: String(doc?.call_task_document_id ?? doc?.document_id ?? ""),
                    documentName: String(doc?.document_name ?? "").trim(),
                    taskName: String(doc?.task_name ?? "").trim(),
                    remarks: String(doc?.remarks ?? "").trim(),
                    fileName: String(doc?.file_name ?? "").trim(),
                  }))
                : [],
            // get_full_board: task_card_docs flag + task_details document counters (task cards' checklist progress).
            taskCardDocs: String(card.task_card_docs ?? "").trim() === "1",
            taskDocs: mapTaskDocsFromApi(card.task_details),
            swimlaneTitle: swimlanes[laneKey]?.title,
            taskCards: mapTaskCardsFromApi(card.task_cards),
            childCards: mapChildCardsFromApi(card.child_cards),
            relativeCards: mapChildCardsFromApi(card.relative_cards),
            raw: card,
            cardSource: "api",
            // Task Card modal (kanban_card/create_task_card) cards always live under the
            // "Task Workflow" workflow name — that's the signal CardForm uses to show TaskCardDetailView.
            isSubTask: isTaskWorkflow,
            cardId: isTaskWorkflow ? cardId : undefined,
            dueDate: isTaskWorkflow
              ? (card.due_date != null && String(card.due_date).trim() !== "" ? String(card.due_date).trim() : "")
              : undefined,
          };

          if (swimlanes[laneKey]?.cardMap?.[colKey]) {
            swimlanes[laneKey].cardMap[colKey].push(cardId);
          }
        }
      }
    }
  }

  const raw = {
    id: wfId,
    workflow_id: wfId,
    workflow_name: title,
    role_id: workflow.role_id ?? null,
    description: workflow.description,
    boardId,
    title,
    columnOrder,
    columns,
    swimlaneOrder,
    swimlanes,
    cards,
    isPinned: workflow.is_pinned === "1" || workflow.is_pinned === 1 || workflow.is_pinned === true,
    isCollapsed:
      workflow.is_collapsed === "1" || workflow.is_collapsed === 1 || workflow.is_collapsed === true,
  };

  return normalizeWorkflowFromApi(raw);
}

/**
 * Ensures columnOrder, cardMap arrays, and defaults are applied to a normalized-ish payload.
 * @param {object} payload
 * @returns {object|null}
 */
export function normalizeWorkflowFromApi(payload) {
  if (!payload || typeof payload !== "object") return null;

  const columnOrder = Array.isArray(payload.columnOrder)
    ? payload.columnOrder
    : Object.keys(payload.columns || {});

  const columns = {};
  for (const key of columnOrder) {
    const c = payload.columns?.[key];
    if (!c) continue;
    columns[key] = {
      ...c,
      id: c.id ?? key,
      title: c.title ?? key,
      color: c.color,
      wipLimit: c.wipLimit ?? null,
      cardsPerRow: c.cardsPerRow ?? DEFAULT_CARDS_PER_ROW,
    };
  }

  const swimlaneOrder = Array.isArray(payload.swimlaneOrder)
    ? payload.swimlaneOrder
    : Object.keys(payload.swimlanes || {});

  const swimlanes = {};
  for (const laneId of swimlaneOrder) {
    const lane = payload.swimlanes?.[laneId];
    if (!lane) continue;
    const cardMap = { ...lane.cardMap };
    for (const colKey of columnOrder) {
      if (!Array.isArray(cardMap[colKey])) {
        cardMap[colKey] = [];
      }
    }
    swimlanes[laneId] = {
      ...lane,
      id: lane.id ?? laneId,
      title: lane.title ?? laneId,
      cardMap,
    };
  }

  const cards = { ...payload.cards };
  return {
    ...payload,
    columnOrder,
    columns,
    swimlaneOrder,
    swimlanes,
    cards,
  };
}

/** Empty initial state for the Kanban board before a board id is selected or after a failed load. */
export const initialData = [];

