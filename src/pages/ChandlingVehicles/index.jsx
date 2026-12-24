import { useEffect, useMemo, useState } from "react";
import { debounce } from "lodash";

import CommonHeader from "../../components/CommonHeader";
import CustomTable from "../../components/customTable";
import DeleteConfirmationModal from "../../components/DeleteConfirmationModal";
import { RenderAction } from "../HospitalServices/RenderCells";
import useChandlingVehicleReducer from "../../store/ChandlingVehicleReducer";
import { ChandlingVehicleModal } from "./Modals/AddEditModal";

const col = (name, selector, width) => ({
  name,
  selector,
  width,
  thclass: "tb-head",
  contentClass: "table-content",
  sort: true,
});

const ChandlingVehicles = () => {
  const { getVehicles, vehicles, totalCount, isLoading, isBeingUpdated, deleteVehicle } =
    useChandlingVehicleReducer((s) => s);

  const [params, setParams] = useState({ page: 1, limit: 10, searchTerm: "", sortBy: "plate_no" });
  const [showModal, setShowModal] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);

  const refresh = () => getVehicles({ params });

  useEffect(() => {
    getVehicles({ params });
  }, [params, getVehicles]);

  const debouncedSearch = useMemo(
    () => debounce((value) => setParams((p) => ({ ...p, searchTerm: value, page: 1 })), 500),
    [],
  );
  useEffect(() => () => debouncedSearch.cancel(), [debouncedSearch]);

  const cols = [
    col("Truck No", "plate_no", "180"),
    col("Vehicle Make", "make_name", "200"),
    col("Model Year", "model_year", "140"),
    col("Vehicle Type", "vehicle_type", "200"),
    col("Vehicle Color", "color", "160"),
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
    deleteVehicle({
      id: selectedRow.chandling_vehicle_id,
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
            tableTitle="Chandling Vehicles"
            isAddEnabled
            addModalLabel="Add Chandling Vehicle"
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
          data={vehicles}
          count={totalCount}
          onPageChange={(page) => setParams((p) => ({ ...p, page }))}
          setLimit={(limit) => setParams((p) => ({ ...p, limit, page: 1 }))}
          onSorting={(sortBy) => setParams((p) => ({ ...p, sortBy, page: 1 }))}
        />

        {!!showModal && (
          <ChandlingVehicleModal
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
            deleteText={`Are you sure you want to delete vehicle ${selectedRow.plate_no || ""}?`}
          />
        )}
      </div>
    </div>
  );
};

export default ChandlingVehicles;
