import { useState, useEffect, useMemo, useCallback } from "react";
import { RenderAction } from "./RenderCells";
import CommonHeader from "../../components/CommonHeader";
import CustomTable from "../../components/customTable";
import DeleteConfirmationModal from "../../components/DeleteConfirmationModal";
import { AddEditCustomerPricingInfobhan } from "./Modals/AddEditCustomerPricingInfobhan";
import useCustomerPricingInfobhanReducer from "../../store/CustomerPricingInfobhanReducer";
import "../../design/scss/customer-pricing-listing.scss";

const CustomerPricingInfobhan = () => {
    const [params, setParams] = useState({
        page: 1,
        limit: 10,
        searchTerm: "",
        sortOrder: -1,
        sortBy: "item_code",
    });

    const [showCustomerPricingModal, setShowCustomerPricingModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [expandedKeys, setExpandedKeys] = useState(() => new Set());

    const {
        getCustomerPriceList,
        customerPriceList,
        totalCount,
        isLoading,
        getPricingDetail,
    } = useCustomerPricingInfobhanReducer((state) => state);

    const fetchList = () => {
        const apiParams = {
            page: params.page,
            limit: params.limit,
            ...(params.searchTerm && { searchTerm: params.searchTerm }),
            ...(params.sortBy && { sortBy: params.sortBy }),
            ...(params.sortOrder != null && { sortOrder: params.sortOrder }),
        };
        getCustomerPriceList({ params: apiParams });
    };

    useEffect(() => {
        fetchList();
    }, [params.page, params.limit, params.searchTerm, params.sortBy, params.sortOrder]);

    const pagedData = useMemo(() => {
        const list = customerPriceList ?? [];
        // More rows than one page means the backend did not paginate, so slice here.
        if (list.length <= params.limit) return list;
        const start = (params.page - 1) * params.limit;
        return list.slice(start, start + params.limit);
    }, [customerPriceList, params.page, params.limit]);

    const getRowKey = useCallback((row, idx) => row?.item_code ?? idx, []);

    const isRowExpanded = useCallback(
        (_row, rowKey) => expandedKeys.has(rowKey),
        [expandedKeys]
    );

    const onExpandToggle = useCallback((_row, rowKey) => {
        setExpandedKeys((prev) => {
            const next = new Set(prev);
            if (next.has(rowKey)) next.delete(rowKey);
            else next.add(rowKey);
            return next;
        });
    }, []);

    const openEdit = (tariff) => {
        getPricingDetail({
            tariffId: tariff.tariff_id,
            cb: (detail) => {
                setShowCustomerPricingModal({
                    ...detail,
                    tariff_id: detail?.tariff_id ?? tariff.tariff_id,
                });
            },
        });
    };

    const renderExpandedRow = (row) => {
        const tariffs = Array.isArray(row.tariffs) ? row.tariffs : [];
        return (
            <div className="cpt-tariff-panel">
                <div className="cpt-tariff-title">Client pricing</div>
                <div className="table-responsive cpt-tariff-table-wrap">
                    <table className="table table-sm table-bordered cpt-tariff-table mb-0">
                        <thead>
                            <tr>
                                <th>Service Code</th>
                                <th>Port</th>
                                <th>Default Price</th>
                                <th>Billing Entity</th>
                                <th>Customer Code</th>
                                <th>Custom Price</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {tariffs.length === 0 && (
                                <tr>
                                    <td colSpan={7} className="cpt-tariff-empty">
                                        No client pricing found
                                    </td>
                                </tr>
                            )}
                            {tariffs.map((tariff) => {
                                // A tariff with no client pricing still needs its own row.
                                const clients = tariff.client_tariffs?.length ? tariff.client_tariffs : [{}];
                                return clients.map((ct, i) => (
                                    <tr key={`${tariff.tariff_id}-${ct.client_tariff_id ?? i}`}>
                                        {i === 0 && (
                                            <>
                                                <td rowSpan={clients.length}>
                                                    <div className="cpt-service-code-cell">
                                                        <span className="cpt-service-code-name">
                                                            {tariff.service_code_name || tariff.service_code || "—"}
                                                        </span>
                                                        {tariff.service_code_name && tariff.service_code && (
                                                            <span className="cpt-service-code-badge">{tariff.service_code}</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td rowSpan={clients.length}>{tariff.port_name || "—"}</td>
                                                <td rowSpan={clients.length}>{tariff.default_price ?? "—"}</td>
                                            </>
                                        )}
                                        <td>{ct.billing_entity ?? "—"}</td>
                                        <td>{ct.customer_code ?? "—"}</td>
                                        <td>{ct.price ?? "—"}</td>
                                        {i === 0 && (
                                            <td rowSpan={clients.length}>
                                                <RenderAction
                                                    row={tariff}
                                                    onEditClick={openEdit}
                                                    onDeleteClick={() => setShowDeleteModal(true)}
                                                />
                                            </td>
                                        )}
                                    </tr>
                                ));
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    };

    const cols = [
        {
            name: "Item Code",
            selector: "item_code",
            contentClass: "table-content",
            sort: true,
            thclass: "tb-head",
            width: "150",
        },
        {
            name: "Item Name",
            selector: "item_name",
            contentClass: "table-content",
            sort: true,
            thclass: "tb-head",
        },
    ];

    return (
        <>
            <div className="page-body">
                <div className="prospect employee">
                    <div className="container-fluid">
                        <CommonHeader
                            tableTitle="Customer Pricing Infobhan"
                            isAddEnabled={true}
                            addModalLabel="Add Customer Pricing"
                            setSearch={(e) =>
                                setParams({ ...params, searchTerm: e, page: 1 })
                            }
                            onAddModalClick={() => {
                                setShowCustomerPricingModal(true);
                            }}
                            exportTitle="Export"
                            exportLoader={false}
                        />
                    </div>

                    <CustomTable
                        Sl
                        pagination={{ currentPage: params.page, limit: params.limit }}
                        tableClasses="px-start"
                        count={totalCount}
                        columns={cols}
                        isLoading={isLoading}
                        data={pagedData}
                        expandable
                        getRowKey={getRowKey}
                        isRowExpanded={isRowExpanded}
                        onExpandToggle={onExpandToggle}
                        renderExpandedRow={renderExpandedRow}
                        onPageChange={(currentPage) =>
                            setParams({ ...params, page: currentPage })
                        }
                        setLimit={(newlimit) =>
                            setParams({ ...params, limit: newlimit, page: 1 })
                        }
                        onSorting={(sortBy) => {
                            setParams({
                                ...params,
                                sortBy,
                                sortOrder: params.sortOrder === -1 ? 1 : -1,
                                page: 1,
                            });
                        }}
                    />

                    {!!showCustomerPricingModal && (
                        <AddEditCustomerPricingInfobhan
                            showModal={showCustomerPricingModal}
                            closeModal={() => setShowCustomerPricingModal(false)}
                            onSuccess={() => fetchList()}
                        />
                    )}

                    {!!showDeleteModal && (
                        <DeleteConfirmationModal
                            show={showDeleteModal}
                            onCancel={() => setShowDeleteModal(false)}
                            onConfirm={() => { }}
                            deleteText="Are you sure you want to delete this customer pricing?"
                        />
                    )}
                </div>
            </div>
        </>
    );
};

export default CustomerPricingInfobhan;
