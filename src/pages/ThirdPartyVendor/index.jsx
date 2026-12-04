import { useEffect, useMemo, useState } from "react";
import CommonHeader from "../../components/CommonHeader";
import CustomTable from "../../components/customTable";
import DeleteConfirmationModal from "../../components/DeleteConfirmationModal";
import { AddEditThirdPartyVendorModal } from "./Modals/AddEditModal";
import { RenderAction, RenderStatus, RenderText } from "./RenderCells";
import useThirdPartyVendorReducer from "../../store/ThirdPartyVendorReducer";
import "../../design/scss/pages/third-party-service/ThirdPartyService.scss";

const ThirdPartyVendor = () => {
    const getAllVendors = useThirdPartyVendorReducer((state) => state.getAllVendors);
    const vendors = useThirdPartyVendorReducer((state) => state.vendors);
    const isLoadingGet = useThirdPartyVendorReducer((state) => state.isLoadingGet);
    const totalCount = useThirdPartyVendorReducer((state) => state.totalCount);
    const deleteVendor = useThirdPartyVendorReducer((state) => state.deleteVendor);
    const isLoadingDelete = useThirdPartyVendorReducer((state) => state.isLoadingDelete);

    const [params, setParams] = useState({ page: 1, searchTerm: "", limit: 10 });
    const [showModal, setShowModal] = useState(false);
    const [selectedRow, setSelectedRow] = useState(null);
    const [showDeleteModal, setShowDeleteModal] = useState(false);

    const apiParams = useMemo(
        () => ({ search: params.searchTerm || "", page: params.page, limit: params.limit }),
        [params]
    );

    useEffect(() => {
        getAllVendors(apiParams);
    }, [getAllVendors, apiParams]);

    const list = Array.isArray(vendors) ? vendors : [];

    const closeModal = () => {
        setShowModal(false);
        setSelectedRow(null);
    };

    const closeDeleteModal = () => {
        if (isLoadingDelete) return;
        setShowDeleteModal(false);
        setSelectedRow(null);
    };

    const handleConfirmDelete = () => {
        const third_party_vendor_id = selectedRow?.third_party_vendor_id;
        if (!third_party_vendor_id || isLoadingDelete) return;
        deleteVendor({
            third_party_vendor_id,
            cb: () => {
                setShowDeleteModal(false);
                setSelectedRow(null);
                // Step back a page if this removed the last row on it.
                if (list.length === 1 && params.page > 1) {
                    setParams((prev) => ({ ...prev, page: prev.page - 1 }));
                } else {
                    getAllVendors(apiParams);
                }
            },
        });
    };

    const cols = [
        { name: "Vendor code", selector: "vendor_code", width: "120", thclass: "tb-head", contentClass: "table-content" },
        { name: "Vendor name", selector: "vendor_name", width: "200", thclass: "tb-head", contentClass: "table-content" },
        { name: "Contact person", selector: "contact_person", width: "160", thclass: "tb-head", contentClass: "table-content", cell: RenderText },
        { name: "Contact no", selector: "contact_no", width: "140", thclass: "tb-head", contentClass: "table-content", cell: RenderText },
        { name: "Email", selector: "email", width: "200", thclass: "tb-head", contentClass: "table-content", cell: RenderText },
        { name: "Status", selector: "is_active", width: "100", thclass: "tb-head", contentClass: "table-content", cell: RenderStatus },
        {
            name: "Actions",
            selector: "linksInfo",
            contentClass: "table-content",
            thclass: "tb-head",
            onEditClick: (row) => {
                setSelectedRow(row);
                setShowModal(true);
            },
            onDeleteClick: (row) => {
                setSelectedRow(row);
                setShowDeleteModal(true);
            },
            cell: RenderAction,
            width: "100",
        },
    ];

    return (
        <div className="page-body">
            <div className="prospect employee">
                <div className="container-fluid">
                    <CommonHeader
                        tableTitle="Third Party Vendors"
                        isAddEnabled
                        addModalLabel="Add Vendor"
                        setSearch={(e) => setParams((prev) => ({ ...prev, searchTerm: e, page: 1 }))}
                        onAddModalClick={() => {
                            setSelectedRow(null);
                            setShowModal(true);
                        }}
                        exportTitle="Export"
                        exportLoader={false}
                    />
                </div>

                <CustomTable
                    Sl
                    isLoading={isLoadingGet}
                    pagination={{ currentPage: params.page, limit: params.limit }}
                    tableClasses="px-start"
                    count={totalCount}
                    columns={cols}
                    data={list}
                    onPageChange={(currentPage) => setParams((prev) => ({ ...prev, page: currentPage }))}
                    setLimit={(newLimit) => setParams((prev) => ({ ...prev, limit: newLimit, page: 1 }))}
                />

                {showModal && (
                    <AddEditThirdPartyVendorModal
                        vendor={selectedRow}
                        closeModal={closeModal}
                        onSuccess={() => {
                            closeModal();
                            getAllVendors(apiParams);
                        }}
                    />
                )}

                {showDeleteModal && (
                    <DeleteConfirmationModal
                        show={showDeleteModal}
                        isLoading={isLoadingDelete}
                        onCancel={closeDeleteModal}
                        onConfirm={handleConfirmDelete}
                        deleteText={`Are you sure you want to delete ${selectedRow?.vendor_name || "this vendor"}?`}
                    />
                )}
            </div>
        </div>
    );
};

export default ThirdPartyVendor;
