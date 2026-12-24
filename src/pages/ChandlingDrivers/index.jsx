import { useEffect, useMemo, useState } from "react";
import { debounce } from "lodash";

import CommonHeader from "../../components/CommonHeader";
import CustomTable from "../../components/customTable";
import DeleteConfirmationModal from "../../components/DeleteConfirmationModal";
import { RenderAction } from "../HospitalServices/RenderCells";
import useChandlingDriverReducer from "../../store/ChandlingDriverReducer";
import { ChandlingDriverModal } from "./Modals/AddEditModal";

const col = (name, selector, width) => ({
  name,
  selector,
  width,
  thclass: "tb-head",
  contentClass: "table-content",
  sort: true,
});

const ChandlingDrivers = () => {
  const { getDrivers, drivers, totalCount, isLoading, isBeingUpdated, deleteDriver } =
    useChandlingDriverReducer((s) => s);

  const [params, setParams] = useState({ page: 1, limit: 10, searchTerm: "", sortBy: "driver_name" });
  const [showModal, setShowModal] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);

  const refresh = () => getDrivers({ params });

  useEffect(() => {
    getDrivers({ params });
  }, [params, getDrivers]);

  const debouncedSearch = useMemo(
    () => debounce((value) => setParams((p) => ({ ...p, searchTerm: value, page: 1 })), 500),
    [],
  );
  useEffect(() => () => debouncedSearch.cancel(), [debouncedSearch]);

  const cols = [
    col("Employee ID", "employee_no", "140"),
    col("Driver Name", "driver_name", "200"),
    col("Iqama No", "iqama_no", "160"),
    col("Mobile No", "contact_no", "150"),
    col("Profession", "profession", "160"),
    col("Vehicle", "plate_no", "140"),
    {
      name: "Actions",
      selector: "linksInfo",
      width: "120",
      thclass: "tb-head",
      contentClass: "table-content",
      cell: (props) =>
        RenderAction({ ...props, onEditClick: (row) => setShowModal(row), onDeleteClick: setSelectedRow }),
    },
  ];

  const handleDelete = () =>
    deleteDriver({
      id: selectedRow.chandling_driver_id,
      cb: () => {
        setSelectedRow(null);
        refresh();
      },
    });

  return (
    <div className="page-body">
      <div className="prospect employee">
        <div className="container-fluid">
          <CommonHeader
            tableTitle="Chandling Drivers"
            isAddEnabled
            addModalLabel="Add Chandling Driver"
            setSearch={debouncedSearch}
            onAddModalClick={() => setShowModal(true)}
            exportTitle="Export"
            exportLoader={false}
          />
        </div>

        <CustomTable
          Sl
          isLoading={isLoading}
          pagination={{ currentPage: params.page, limit: params.limit }}
          tableClasses="px-start"
          columns={cols}
          data={drivers}
          count={totalCount}
          onPageChange={(page) => setParams((p) => ({ ...p, page }))}
          setLimit={(limit) => setParams((p) => ({ ...p, limit, page: 1 }))}
          onSorting={(sortBy) => setParams((p) => ({ ...p, sortBy, page: 1 }))}
        />

        {!!showModal && (
          <ChandlingDriverModal
            showModal={showModal}
            closeModal={() => setShowModal(false)}
            onSuccess={refresh}
          />
        )}

        {!!selectedRow && (
          <DeleteConfirmationModal
            show
            onCancel={() => setSelectedRow(null)}
            onConfirm={handleDelete}
            isLoading={isBeingUpdated}
            deleteText={`Are you sure you want to delete driver ${selectedRow.driver_name || ""}?`}
          />
        )}
      </div>
    </div>
  );
};

export default ChandlingDrivers;
