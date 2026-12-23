const SUBMITTED_INVOICES_COLUMN_PATTERN = /^submitted\s+invoices$/i;

/* "Submitted Invoices" holds finished work: its batches start collapsed and have no header action, and
   its cards carry no checkbox. */
export const isSubmittedInvoicesColumnTitle = (title) =>
  SUBMITTED_INVOICES_COLUMN_PATTERN.test(String(title ?? "").trim());

const LAMPRELL_UAE_WORKFLOW_PATTERN = /lamprell\s*uae/i;
const PO_RECEIVED_SUBMITTED_TO_DA_COLUMN_PATTERN = /^po\W*rec(ei|ie)ved(\W+submitted\W*to\W*da)?$/i;

/* Lamprell UAE Operations "PO Received / Submitted to DA": its cards are ticked for "Upload PO" even though
   the backend does not flag them with da_board. */
export const isLamprellUaePoReceivedColumn = (workflowTitle, columnTitle) =>
  LAMPRELL_UAE_WORKFLOW_PATTERN.test(String(workflowTitle ?? "")) &&
  PO_RECEIVED_SUBMITTED_TO_DA_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

const LAMPRELL_ALGIHAZ_WORKFLOW_PATTERN = /lamprell\s*al[\s-]?gihaz/i;
const TO_BE_SENT_FOR_SO_APPROVAL_COLUMN_PATTERN = /^to\s+be\s+sent\s+for\s+so\s+approval\b/i;
const AWAITING_SO_COLUMN_PATTERN = /^awaiting\s+(for\s+)?so\b/i;

export const isLamprellAlgihazWorkflowTitle = (workflowTitle) =>
  LAMPRELL_ALGIHAZ_WORKFLOW_PATTERN.test(String(workflowTitle ?? ""));

/* Lamprell Algihaz batches: "Send SO" on "To be sent for SO Approval" (the live title may carry the
   category, e.g. "... Port Call"), "Upload approved SOs" on "Awaiting SO". */
export const isLamprellAlgihazSendSoColumn = (workflowTitle, columnTitle) =>
  isLamprellAlgihazWorkflowTitle(workflowTitle) &&
  TO_BE_SENT_FOR_SO_APPROVAL_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

export const isLamprellAlgihazAwaitingSoColumn = (workflowTitle, columnTitle) =>
  isLamprellAlgihazWorkflowTitle(workflowTitle) &&
  AWAITING_SO_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

const PO_RECEIVED_COLUMN_PATTERN = /^po\s+received$/i;

/* Lamprell Algihaz "PO Received": its cards are ticked for the bulk invoice upload even though the backend
   does not flag them with da_board. */
export const isLamprellAlgihazPoReceivedColumn = (workflowTitle, columnTitle) =>
  isLamprellAlgihazWorkflowTitle(workflowTitle) && PO_RECEIVED_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

const AR_INVOICES_ISSUED_COLUMN_PATTERN = /^ar\s+invoices?\s+issued$/i;

/* Lamprell Algihaz "AR Invoice Issued": its cards are ticked for "Create documents" for the same reason. */
export const isLamprellAlgihazArInvoiceIssuedColumn = (workflowTitle, columnTitle) =>
  isLamprellAlgihazWorkflowTitle(workflowTitle) && AR_INVOICES_ISSUED_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

const ARCHIVE_COLUMN_PATTERN = /archive/i;
const SRF_SOURCE_COLUMN_PATTERN = /^submitted\s+to\s+da$/i;
const SUBMIT_BY_EMAIL_COLUMN_PATTERN = /^submit\s+by\s+email$/i;

/* The last working column of a flow (the one right before "Ready to Archive") holds finished cards, so
   its cards carry no checkbox. "Submitted to DA" keeps its ticks because they drive Upload SRF, and BGP's
   "Submit by Email" because they drive Submit by Email. */
export const isColumnBeforeArchive = (workflow, colKey) => {
  const order = workflow?.columnOrder ?? [];
  const index = order.indexOf(colKey);
  if (index === -1 || index === order.length - 1) return false;
  const title = String(workflow.columns[colKey]?.title ?? "").trim();
  const nextTitle = String(workflow.columns[order[index + 1]]?.title ?? "");
  return (
    ARCHIVE_COLUMN_PATTERN.test(nextTitle) &&
    !ARCHIVE_COLUMN_PATTERN.test(title) &&
    !SRF_SOURCE_COLUMN_PATTERN.test(title) &&
    !SUBMIT_BY_EMAIL_COLUMN_PATTERN.test(title) &&
    !isLntSubmittedToDa(workflow?.title, title) &&
    !isLamprellUaePoReceivedColumn(workflow?.title, title) &&
    !isLamprellAlgihazPoReceivedColumn(workflow?.title, title) &&
    !isLamprellAlgihazArInvoiceIssuedColumn(workflow?.title, title)
  );
};

const LNT_WORKFLOW_PATTERN = /l\s*&\s*t(?!\w)|larsen/i;
const SUBMITTED_TO_DA_COLUMN_PATTERN = /^submitted\s+to\s+f?da$/i;

export const isLntWorkflow = (workflow) => LNT_WORKFLOW_PATTERN.test(String(workflow?.title ?? ""));

const RECEIVED_FROM_OPS_COLUMN_PATTERN = /^received\s+from\s+ops$/i;

const DA_SUPERVISOR_WORKFLOW_PATTERN = /da\s+supervisor/i;
const DA_ONLY_WORKFLOW_PATTERN = /^\s*da\s*$/i;

/* The DA Supervisor "Received from Ops" column: the cards of its L&T swimlane are ticked for the bulk SAP invoice upload and review. */
export const isLntReceivedFromOps = (workflowTitle, columnTitle) =>
  isDaSupervisorWorkflow(workflowTitle) &&
  RECEIVED_FROM_OPS_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

/* The L&T "Submitted to DA" (Operations board: "Submitted to FDA") column, whose cards get the SCC signature check. */
export const isLntSubmittedToDa = (workflowTitle, columnTitle) =>
  LNT_WORKFLOW_PATTERN.test(String(workflowTitle ?? "")) &&
  SUBMITTED_TO_DA_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

const APPROVAL_REQUESTED_COLUMN_PATTERN = /^approval\s+requested$/i;

export const isApprovalRequestedColumnTitle = (columnTitle) =>
  APPROVAL_REQUESTED_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

/* Operator board: L&T is a swimlane of the shared Operator workflow. */
export const isLntSwimlane = (lane) => LNT_WORKFLOW_PATTERN.test(String(lane?.title ?? ""));

const APPROVAL_RECEIVED_COLUMN_PATTERN = /^approval\s+received$/i;

export const isApprovalReceivedColumnTitle = (columnTitle) =>
  APPROVAL_RECEIVED_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

const REJECTED_BY_DA_COLUMN_PATTERN = /^rejected\s+by\s+da$/i;

/* Operator board "Rejected by DA": cards the DA moved back, or that were still missing details before the DA board. */
export const isRejectedByDaColumnTitle = (columnTitle) =>
  REJECTED_BY_DA_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

const SENT_TO_DA_COLUMN_PATTERN = /^sent\s+to\s+f?da$/i;

export const isSentToDaColumnTitle = (columnTitle) =>
  SENT_TO_DA_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

/* Operator board L&T "Approval Requested": its cards are ticked for the bulk "Upload SCC Documents" (signed
   SCCs and an optional approval email); the cards with a signed SCC then move on to "Approval Received". */
export const isLntApprovalRequestedCell = (laneTitle, columnTitle) =>
  isLntSwimlane({ title: laneTitle }) && isApprovalRequestedColumnTitle(columnTitle);

const SAILED_COLUMN_PATTERN = /\bsailed\b/i;

export const isSailedColumnTitle = (columnTitle) => SAILED_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

/* Operator board L&T "Sailed": its cards are ticked for "Send SCC for approval"; the backend then moves them to
   "Approval Requested" with the "Awaiting approval" sticker (L&T has no Approve / Reject). */
export const isLntSailedCell = (laneTitle, columnTitle) =>
  isLntSwimlane({ title: laneTitle }) && isSailedColumnTitle(columnTitle);

const INVOICE_ISSUED_COLUMN_PATTERN = /^invoice\s+issued$/i;

/* The DA board's workflow is titled "DA Supervisor" or just "DA". */
export const isDaSupervisorWorkflow = (workflowTitle) =>
  DA_SUPERVISOR_WORKFLOW_PATTERN.test(String(workflowTitle ?? "")) ||
  DA_ONLY_WORKFLOW_PATTERN.test(String(workflowTitle ?? ""));

/* The L&T DA "Invoice Issued" column (an L&T workflow, or the L&T swimlane of the DA Supervisor workflow):
   "Download portal files" downloads the ticked cards' portal files as a zip and the backend moves the cards
   to the next column. */
export const isLntInvoiceIssued = (workflowTitle, columnTitle) =>
  (LNT_WORKFLOW_PATTERN.test(String(workflowTitle ?? "")) || isDaSupervisorWorkflow(workflowTitle)) &&
  INVOICE_ISSUED_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

/* The live header may carry a suffix, e.g. "Ready to Submit / Upload Dispatch Proof". */
const READY_TO_SUBMIT_COLUMN_PATTERN = /^ready\s+to\s+submit\b/i;

/* The L&T DA "Ready to Submit" column (an L&T workflow, or the L&T swimlane of the DA Supervisor workflow): its
   ticked cards take the bulk portal submission proof upload. */
export const isLntReadyToSubmit = (workflowTitle, columnTitle) =>
  (LNT_WORKFLOW_PATTERN.test(String(workflowTitle ?? "")) || isDaSupervisorWorkflow(workflowTitle)) &&
  READY_TO_SUBMIT_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

const EMAIL_PROOF_WORKFLOW_PATTERN = /bgp|lamprell\s*saudi/i;
const AWAITING_PROOF_STICKER_PATTERN = /^awaiting\s+proof$/i;

/* The BGP and Lamprell Saudi DA "Ready to Submit" column (their own workflow, or their swimlane of the DA Supervisor workflow): a batch's "Submit" sends the invoice submission email, the sent cards stay
   here with the "Awaiting proof" sticker, and "Upload Dispatch Proof" then takes the proofs for those cards. */
export const isBgpReadyToSubmit = (workflowTitle, columnTitle, laneTitle) =>
  (EMAIL_PROOF_WORKFLOW_PATTERN.test(String(workflowTitle ?? "")) ||
    (isDaSupervisorWorkflow(workflowTitle) && EMAIL_PROOF_WORKFLOW_PATTERN.test(String(laneTitle ?? "")))) &&
  READY_TO_SUBMIT_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

/* A card whose invoice submission email is sent and whose dispatch proof is still to come. */
export const isAwaitingProofCard = (card) =>
  AWAITING_PROOF_STICKER_PATTERN.test(String(card?.stickerName ?? "").trim());

const MCDERMOTT_WORKFLOW = "MCDERMOTT";

export const isMcDermottWorkflow = (workflow) =>
  String(workflow?.title ?? "").trim().toUpperCase().includes(MCDERMOTT_WORKFLOW);

const ZAMIL_WORKFLOW = "ZAMIL";

export const isZamilWorkflow = (workflow) =>
  String(workflow?.title ?? "").trim().toUpperCase().includes(ZAMIL_WORKFLOW);

const UPLOADED_TO_PORTAL_COLUMN_PATTERN =
  /^((uploaded|invoice\s+submitted)\s+to\s+(the\s+)?portal|dispatch\s+the\s+hard\s+copies|consolidated\s+invoice\s+uploaded\s+to\s+i-?portal)$/i;

/* "Uploaded to Portal" / "Invoice Submitted to Portal" / BGP's "Dispatch the Hard Copies" take one dispatch
   proof for one ticked card. */
export const isUploadedToPortalColumnTitle = (title) =>
  UPLOADED_TO_PORTAL_COLUMN_PATTERN.test(String(title ?? "").trim());

const HARD_COPIES_DISPATCH_WORKFLOW_PATTERN = /bgp|lamprell\s*saudi/i;
const DISPATCH_HARD_COPIES_COLUMN_PATTERN = /^dispatch\s+the\s+hard\s+copies$/i;

const CONSOLIDATED_INVOICE_UPLOADED_COLUMN_PATTERN = /^consolidated\s+invoice\s+uploaded\s+to\s+i-?portal$/i;

/* Lamprell Algihaz "Consolidated Invoice Uploaded to I-Portal": one dispatch proof file is saved to every ticked card
   of the batch, with no review. */
export const isLamprellAlgihazDispatchProofColumn = (workflow, columnTitle) =>
  isLamprellAlgihazWorkflowTitle(workflow?.title) &&
  CONSOLIDATED_INVOICE_UPLOADED_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

/* BGP's and Lamprell Saudi's "Dispatch the Hard Copies" and Lamprell Algihaz's consolidated invoice column keep
   multi-select: one dispatch proof is attached to every ticked card. */
export const isMultiCardDispatchProofColumn = (workflow, columnTitle) =>
  (HARD_COPIES_DISPATCH_WORKFLOW_PATTERN.test(String(workflow?.title ?? "")) &&
    DISPATCH_HARD_COPIES_COLUMN_PATTERN.test(String(columnTitle ?? "").trim())) ||
  isLamprellAlgihazDispatchProofColumn(workflow, columnTitle);

const POSH_WORKFLOW_PATTERN = /posh/i;
const POSH_ONE_CARD_COLUMN_PATTERN = /^(ar\s+invoices?\s+issued|po\s+received)$/i;

const SUBSEA_WORKFLOW_PATTERN = /subsea/i;
const SUBSEA_ONE_CARD_COLUMN_PATTERN = /^ar\s+invoices?\s+issued$/i;

const ZAMIL_ONE_CARD_COLUMN_PATTERN = /^ar\s+invoices?\s+issued$/i;
const ZAMIL_MARINE_WORKFLOW_PATTERN = /zamil.*marine/i;

export const isSubseaWorkflow = (workflow) => SUBSEA_WORKFLOW_PATTERN.test(String(workflow?.title ?? ""));

/* Operator board: Subsea 7 is a swimlane of the shared Operator workflow, not a workflow of its own. */
export const isSubseaSwimlane = (lane) => SUBSEA_WORKFLOW_PATTERN.test(String(lane?.title ?? ""));

const BGP_SWIMLANE_PATTERN = /bgp/i;

/* Operator board: BGP is a swimlane of the shared Operator workflow. Its cards on "Approval Requested" send the
   SO approval email and record the client's Approved / Rejected from the card (the backend moves approved cards on). */
export const isBgpSwimlane = (lane) => BGP_SWIMLANE_PATTERN.test(String(lane?.title ?? ""));

const LAMPRELL_SAUDI_SWIMLANE_PATTERN = /lamprell\s*saudi/i;

/* Operator board: Lamprell Saudi is a swimlane too, and its "Approval Requested" runs the same SO approval flow as BGP. */
export const isLamprellSaudiSwimlane = (lane) => LAMPRELL_SAUDI_SWIMLANE_PATTERN.test(String(lane?.title ?? ""));

/* DA workflow lanes that batch from Backlog and go on to "Ready to Submit", with no SE steps. */
export const isDaLaneBatchSwimlane = (lane) => isBgpSwimlane(lane) || isLamprellSaudiSwimlane(lane);

const POSH_SAUDI_SWIMLANE_PATTERN = /posh\s*saudi/i;

/* Operator board: POSH Saudi is a swimlane too, with the same SO approval flow on "Approval Requested". */
export const isPoshSaudiSwimlane = (lane) => POSH_SAUDI_SWIMLANE_PATTERN.test(String(lane?.title ?? ""));

const PO_PENDING_COLUMN_PATTERN = /^po\s+pending$/i;

/* DA workflow "PO Pending": the POSH Saudi swimlane's cards are ticked for the bulk "Upload POs". */
export const isPoPendingColumnTitle = (columnTitle) => PO_PENDING_COLUMN_PATTERN.test(String(columnTitle ?? "").trim());

const DEFAULT_DA_ONE_CARD_COLUMN_PATTERN = /^(ar\s+invoices?\s+issued|ready\s+for\s+submission|submit\s+invoice)$/i;

const DA_DEFAULT_WORKFLOW_PATTERN = /default.*\bda\b|\bda\b.*default/i;

export const isDaDefaultWorkflow = (workflow) => DA_DEFAULT_WORKFLOW_PATTERN.test(String(workflow?.title ?? ""));

/* POSH DA requests the PO and sends the invoice one card at a time, so only one card in
   "AR Invoices Issued" or "PO Received" can stay ticked. The POs are uploaded in bulk, so
   "Requested/ Awaiting for PO" takes several. Subsea 7 DA sends the invoice one card at a time
   from "AR Invoices Issued", and so does Zamil Marine DA (Zamil Crew DA takes several). The Default DA workflow checks the invoice of one
   card at a time from "AR Invoice Issued", and submits one card at a time from "Ready for Submission". */
export const isPoshOneCardColumn = (workflow, columnTitle) => {
  const title = String(columnTitle ?? "").trim();
  return (
    (POSH_WORKFLOW_PATTERN.test(String(workflow?.title ?? "")) && POSH_ONE_CARD_COLUMN_PATTERN.test(title)) ||
    (isSubseaWorkflow(workflow) && SUBSEA_ONE_CARD_COLUMN_PATTERN.test(title)) ||
    (isZamilWorkflow(workflow) &&
      ZAMIL_MARINE_WORKFLOW_PATTERN.test(String(workflow?.title ?? "")) &&
      ZAMIL_ONE_CARD_COLUMN_PATTERN.test(title)) ||
    (isDaDefaultWorkflow(workflow) && DEFAULT_DA_ONE_CARD_COLUMN_PATTERN.test(title))
  );
};

// Centralized DA board id (kanban_board/get_full_board board_id). Any other board is an Operations board.
export const DA_BOARD_ID = "29";
