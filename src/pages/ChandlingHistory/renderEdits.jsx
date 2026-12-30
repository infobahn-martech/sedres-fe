import { formatDateTime } from "../InhouseDriverPortal/tripRows";

// Every edit of every step, in the order the API returns them.
export const renderEdits = ({ row }) => {
  const edits = (row.steps || []).flatMap(({ step, edits: stepEdits }) => (stepEdits || []).map((edit) => ({ ...edit, step })));
  if (!edits.length) return "—";
  return edits.map((edit, index) => (
    <div key={index}>
      <span className="fw-semibold">{edit.step}</span> ({edit.action}): {formatDateTime(edit.old_datetime)} →{" "}
      {formatDateTime(edit.new_datetime)}
      <div className="small text-muted">
        {edit.reason || "—"} · {edit.edited_by_name || "—"} ({edit.edited_role || "—"}) · {formatDateTime(edit.edited_date)}
      </div>
    </div>
  ));
};
