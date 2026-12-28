import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Spinner } from "react-bootstrap";
import SearchableSelect from "../../components/form/SearchableSelect";
import useFormTemplateReducer from "../../store/FormTemplateReducer";
import useKanbanManagementReducer from "../../store/KanbanManagementReducer";
import useBillingEntityReducer from "../../store/BillingEntityReducer";
import usePortReducer from "../../store/PortReducer";
import { mapBillingEntitiesToOptions, mapCallTypesToOptions, mapPortsToOptions } from "../../shared/helpers/callFileFormOptions";
import "../../design/scss/pages/customTemplateList.scss";

// Only templates of this workspace are tied to a call type, billing entity and port.
const CALL_WORKSPACE_ID = "1";
const toIdString = (v) => (v === null || v === undefined ? "" : String(v));
const callKey = (f) => [f.callTypeId, f.billingEntityId, f.portId].join("|");

function CopySelect({ label, ...props }) {
    return (
        <div className="col-12">
            <label className="form-label">{label}</label>
            <SearchableSelect placeholder={`Select ${label.toLowerCase()}`} menuPortalTarget={document.body} {...props} />
        </div>
    );
}

CopySelect.propTypes = { label: PropTypes.string.isRequired };

function TemplateCopyPanel({ template, onClose, onCopied }) {
    const { getTemplateById, copyTemplate, isCopying, getCallTypes, callTypes } = useFormTemplateReducer((s) => s);
    const workspaces = useKanbanManagementReducer((s) => s.workspaceBoardOptions);
    const getWorkspaces = useKanbanManagementReducer((s) => s.fetchWorkspaceBoardPickerOptions);
    const { getBillingEntities, billingEntities } = useBillingEntityReducer((s) => s);
    const { getPorts, ports } = usePortReducer((s) => s);
    // null until the source template's detail has loaded.
    const [form, setForm] = useState(null);
    const panelRef = useRef(null);

    // The panel can open below the list's visible area, and grows once loaded.
    useEffect(() => {
        panelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, [form === null]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        getWorkspaces();
        if (callTypes === null) getCallTypes();
        if (billingEntities === null) getBillingEntities({ params: { page: 1, limit: 1000 } });
        if (ports === null) getPorts({ params: { limit: 1000 } });
        getTemplateById({
            templateId: template.id,
            cb: (detail) => {
                if (!detail) return;
                const source = {
                    name: `${template.name} - Copy`,
                    workspaceId: toIdString(detail.workspace_id),
                    boardIds: (detail.board_ids ?? detail.boards?.map((b) => b.board_id) ?? []).map(String),
                    callTypeId: toIdString(detail.call_type_id),
                    billingEntityId: toIdString(detail.billing_entity_id),
                    portId: toIdString(detail.port_id),
                };
                setForm({ ...source, sourceCallKey: callKey(source) });
            },
        });
        // Loads once per opened template.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [template.id]);

    const isCallWorkspace = form?.workspaceId === CALL_WORKSPACE_ID;
    // The backend allows one template per call type, billing entity and port.
    const isSameCombination = isCallWorkspace && callKey(form) === form.sourceCallKey;
    const canCopy = Boolean(form?.name.trim() && form.workspaceId && form.boardIds.length
        && (!isCallWorkspace || form.callTypeId)) && !isSameCombination && !isCopying;
    const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
    const boardOptions = (workspaces?.find((w) => String(w.workspace_id) === form?.workspaceId)?.boards ?? [])
        .map((b) => ({ value: String(b.board_id), label: b.board_name }));

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!canCopy) return;
        const payload = {
            template_name: form.name.trim(),
            workspace_id: Number(form.workspaceId),
            board_ids: form.boardIds.map(Number),
        };
        if (isCallWorkspace) {
            payload.call_type_id = Number(form.callTypeId);
            if (form.billingEntityId) payload.billing_entity_id = Number(form.billingEntityId);
            if (form.portId) payload.port_id = Number(form.portId);
        }
        copyTemplate({ templateId: template.id, payload, cb: onCopied });
    };

    return (
        <div className="ctl-copy-panel" ref={panelRef}>
            {!form ? (
                <div className="text-center py-3"><Spinner animation="border" size="sm" /></div>
            ) : (
                <form className="row g-2" onSubmit={handleSubmit}>
                    <div className="col-12">
                        <label className="form-label" htmlFor="ctl-copy-name">Template name</label>
                        <input id="ctl-copy-name" className="form-control" value={form.name} onChange={set("name")} />
                    </div>
                    <CopySelect
                        label="Workspace"
                        value={form.workspaceId}
                        options={(workspaces ?? []).map((w) => ({ value: String(w.workspace_id), label: w.workspace_name }))}
                        onChange={(e) => setForm((prev) => ({ ...prev, workspaceId: String(e.target.value), boardIds: [] }))}
                    />
                    <CopySelect label="Boards" isMulti value={form.boardIds} options={boardOptions} onChange={set("boardIds")} />
                    {isCallWorkspace && (
                        <>
                            <CopySelect label="Call type" value={form.callTypeId} options={mapCallTypesToOptions(callTypes)} onChange={set("callTypeId")} />
                            <CopySelect label="Billing entity" value={form.billingEntityId} options={mapBillingEntitiesToOptions(billingEntities)} onChange={set("billingEntityId")} />
                            <CopySelect label="Port" value={form.portId} options={mapPortsToOptions(Array.isArray(ports) ? ports : [])} onChange={set("portId")} />
                        </>
                    )}
                    {isSameCombination && (
                        <div className="col-12">
                            <div className="alert alert-warning py-2 small mb-0" role="status">
                                Only one template is allowed per call type, billing entity and port. Change one of them to copy.
                            </div>
                        </div>
                    )}
                    <div className="col-12 ctl-copy-actions">
                        <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
                        <button type="submit" className="btn btn-primary" disabled={!canCopy}>
                            {isCopying ? <Spinner animation="border" size="sm" /> : "Copy"}
                        </button>
                    </div>
                </form>
            )}
        </div>
    );
}

TemplateCopyPanel.propTypes = {
    template: PropTypes.shape({ id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), name: PropTypes.string }).isRequired,
    onClose: PropTypes.func.isRequired,
    onCopied: PropTypes.func.isRequired,
};

export default TemplateCopyPanel;
