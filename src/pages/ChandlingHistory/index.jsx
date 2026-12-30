import { useEffect, useState } from "react";

import CommonHeader from "../../components/CommonHeader";
import CustomTable from "../../components/customTable";
import useChandlingHistoryReducer from "../../store/ChandlingHistoryReducer";
import { toJobRow } from "../ChandlingDriverPortal/jobRows";
import { formatDateTime } from "../InhouseDriverPortal/tripRows";

const toColumn = (name, selector, width) => ({ name, selector, width, thclass: "tb-head", contentClass: "table-content" });

// Every edit of every step, in the order the API returns them.
const renderEdits = ({ row }) => {
  const edits = row.steps.flatMap(({ step, edits: stepEdits }) => (stepEdits || []).map((edit) => ({ ...edit, step })));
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

const COLUMNS = [
  toColumn("Job", "title", "280"),
  toColumn("Delivery Location", "location", "200"),
  toColumn("Driver", "driverName", "200"),
  toColumn("Vehicle", "vehicle", "200"),
  toColumn("Delivered At", "deliveredAt", "180"),
  toColumn("Status", "status", "150"),
  { ...toColumn("Edit History", "steps", "360"), cell: renderEdits },
];

const ChandlingHistory = () => {
  const { history, total, isLoading, getDeliveryHistory } = useChandlingHistoryReducer((s) => s);
  const [params, setParams] = useState({ page: 1, limit: 10 });

  useEffect(() => {
    getDeliveryHistory(params.page, params.limit);
  }, [params, getDeliveryHistory]);

  return (
    <div className="page-body">
      <div className="prospect employee">
        <div className="container-fluid">
          <CommonHeader tableTitle="Chandling History" isAddEnabled={false} hideSearch />
        </div>

        <CustomTable
          Sl
          isLoading={isLoading}
          pagination={{ currentPage: params.page, limit: params.limit }}
          tableClasses="px-start"
          columns={COLUMNS}
          data={history.map(toJobRow)}
          count={total}
          onPageChange={(page) => setParams((p) => ({ ...p, page }))}
          setLimit={(limit) => setParams({ page: 1, limit })}
        />
      </div>
    </div>
  );
};

export default ChandlingHistory;
