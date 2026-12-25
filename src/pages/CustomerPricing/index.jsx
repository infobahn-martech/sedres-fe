import { useState, useEffect, useCallback } from "react";
import CommonHeader from "../../components/CommonHeader";
import CustomTable from "../../components/customTable";
import DeleteConfirmationModal from "../../components/DeleteConfirmationModal";
import { AddEditCustomerPricing } from "./Modals/AddEditCustomerPricing";
import useCustomerPricingReducer from "../../store/CustomerPricingReducer";
import "../../design/scss/customer-pricing-listing.scss";

const CustomerPricing = () => {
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
    } = useCustomerPricingReducer((state) => state);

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
    }, [params.page, params.limit, params.searchTerm]);

    const getRowKey = useCallback((row, idx) => row?.customer_code ?? idx, []);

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

    const renderExpandedRow = useCallback((row) => {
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
                                <th>Item Code</th>
                                <th>Item Name</th>
                                <th>Default Price</th>
                                <th>Custom Price</th>
                            </tr>
                        </thead>
                        <tbody>
                            {tariffs.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="cpt-tariff-empty">
                                        No client pricing found
                                    </td>
                                </tr>
                            ) : (
                                tariffs.map((t, i) => (
                                    <tr key={t.client_tariff_id ?? i}>
                                        <td>
                                            <div className="cpt-service-code-cell">
                                                <span className="cpt-service-code-name">
                                                    {t.service_code_name || t.service_code || "—"}
                                                </span>
                                                {t.service_code_name && t.service_code && (
                                                    <span className="cpt-service-code-badge">{t.service_code}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td>{t.port_name || "—"}</td>
                                        <td>{t.item_code || "—"}</td>
                                        <td>{t.item_name || "—"}</td>
                                        <td>{t.default_price ?? "—"}</td>
                                        <td>{t.price ?? "—"}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    }, []);

    const cols = [
        {
            name: "Customer Code",
            selector: "customer_code",
            contentClass: "table-content",
            thclass: "tb-head",
            width: "200",
        },
        {
            name: "Billing Entity",
            selector: "billing_entity",
            contentClass: "table-content",
            thclass: "tb-head",
        },
    ];

    return (
        <>
            <div className="page-body">
                <div className="prospect employee">
                    <div className="container-fluid">
                        <CommonHeader
                            tableTitle="Client Tariff"
                            isAddEnabled={false}
                            addModalLabel="Add Client Tariff"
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
                        data={customerPriceList}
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
                    />

                    {!!showCustomerPricingModal && (
                        <AddEditCustomerPricing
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
                            deleteText="Are you sure you want to delete this client tariff?"
                        />
                    )}
                </div>
            </div>
        </>
    );
};

export default CustomerPricing;
