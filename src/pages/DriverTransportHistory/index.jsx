import { useEffect, useState } from "react";

import CommonHeader from "../../components/CommonHeader";
import CustomTable from "../../components/customTable";
import useDriverTransportHistoryReducer from "../../store/DriverTransportHistoryReducer";
import { renderEdits } from "../ChandlingHistory/renderEdits";
import { toTripRow } from "../InhouseDriverPortal/tripRows";

const toColumn = (name, selector, width) => ({ name, selector, width, thclass: "tb-head", contentClass: "table-content" });

const toHistoryRow = (req) => ({ ...toTripRow(req), driverName: req.driver_name || "—", steps: req.steps || [] });

const COLUMNS = [
  toColumn("Trip No", "tripNo", "120"),
  toColumn("From", "from", "200"),
  toColumn("To", "to", "200"),
  toColumn("Driver", "driverName", "200"),
  toColumn("Vehicle", "vehicle", "200"),
  toColumn("Pickup", "pickup", "180"),
  toColumn("Drop-off", "dropOff", "180"),
  toColumn("Status", "status", "150"),
  { ...toColumn("Edit History", "steps", "360"), cell: renderEdits },
];

const DriverTransportHistory = () => {
  const { history, total, isLoading, getDriverHistory } = useDriverTransportHistoryReducer((s) => s);
  const [params, setParams] = useState({ page: 1, limit: 10 });

  useEffect(() => {
    getDriverHistory(params.page, params.limit);
  }, [params, getDriverHistory]);

  return (
    <div className="page-body">
      <div className="prospect employee">
        <div className="container-fluid">
          <CommonHeader tableTitle="Driver Transport History" isAddEnabled={false} hideSearch />
        </div>

        <CustomTable
          Sl
          isLoading={isLoading}
          pagination={{ currentPage: params.page, limit: params.limit }}
          tableClasses="px-start"
          columns={COLUMNS}
          data={history.map(toHistoryRow)}
          count={total}
          onPageChange={(page) => setParams((p) => ({ ...p, page }))}
          setLimit={(limit) => setParams({ page: 1, limit })}
        />
      </div>
    </div>
  );
};

export default DriverTransportHistory;
