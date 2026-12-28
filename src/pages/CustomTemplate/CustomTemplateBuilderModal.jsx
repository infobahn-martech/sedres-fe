import { useEffect, useMemo, useRef, useState } from "react";
import { FiPlus, FiTrash2, FiEdit2, FiCheck, FiX, FiMenu, FiChevronDown, FiRotateCcw, FiLayout, FiAlertCircle } from "react-icons/fi";
import TemplatePreviewSkeleton from "./TemplatePreviewSkeleton";
import SearchableSelect from "../../components/form/SearchableSelect";
import DeleteConfirmationModal from "../../components/DeleteConfirmationModal";
import TemplateFieldPreview from "./TemplateFieldPreview";
import TemplateEmailPreview from "./TemplateEmailPreview";
import { getEmailPreviewSubject } from "./emailPreviewSubjects";
import TemplateFeaturePreview from "./TemplateFeaturePreview";
import TemplateSectionsPreview, { TemplateSectionsSummary } from "./TemplateSectionsPreview";
import { getFeaturePreviewKind } from "./templateFeaturePreviews";
import { alignLayoutToOrder, buildFieldGrid, getReadingOrder, placeFieldsAfterLayout, resolveFieldLayout, sortFieldsByLayout } from "./templateFieldGrid";
import useFormTemplateReducer from "../../store/FormTemplateReducer";
import useBillingEntityReducer from "../../store/BillingEntityReducer";
import usePortReducer from "../../store/PortReducer";
import useKanbanManagementReducer from "../../store/KanbanManagementReducer";
import useTimeObjectReducer from "../../store/TimeObjectReducer";
import { mapBillingEntitiesToOptions, mapPortsToOptions } from "../../shared/helpers/callFileFormOptions";
import "../../design/css/common/CardForm.css";
import "../../design/scss/general.scss";
import "../../design/scss/operations.scss";
import "../../design/scss/pages/callTypeBuilder.scss";
import "../../design/scss/pages/customTemplateBuilder.scss";

const OPTIONS_SOURCE_CARDS = [
    { value: "manual", title: "Manual", desc: "Add your own options for this field" },
    { value: "dependency", title: "Dependency", desc: "Use master module options filtered by another field's value" },
    { value: "master", title: "Master Data", desc: "Use options from an existing master module" },
];

// Both of these source options from a master module (option_source "master");
// "dependency" additionally sends depends_on_field_label.
const isMasterBackedSource = (source) => source === "master" || source === "dependency";

const getOptionsSourceFromApi = (f) => {
    if (f.depends_on_field_label) return "dependency";
    return f.option_source === "master" ? "master" : "manual";
};

const TIME_OBJECT_SOURCE_CARDS = [
    { value: "manual", title: "Manual", desc: "Enter the time manually" },
    { value: "master", title: "Master Data", desc: "Link to an existing time object" },
];

// master_key sent for a Time Object field that is linked to a master time object.
const TIME_OBJECT_MASTER_KEY = "time_object";

const makeId = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// The API sends flags like is_active/has_options/is_required as "0"/"1" strings
// (not booleans), where Boolean("0") is true — so they must be compared against
// the string/number forms rather than coerced with Boolean().
const isFlagTrue = (v) => v === true || v === 1 || v === "1";

// What the user may change on a field is decided by the API, per field, via
// these flags. The FE never locks anything on its own: a flag the API doesn't
// send means "allowed".
const FIELD_PERMISSION_FLAGS = {
    delete: "is_deletable",
    label: "is_label_editable",
    type: "is_type_editable",
    required: "is_required_editable",
    source: "is_source_editable",
};
const isFlagAllowed = (v) => v === undefined || v === null || v === "" || isFlagTrue(v);
const readFieldPermissions = (raw) => Object.fromEntries(
    Object.entries(FIELD_PERMISSION_FLAGS).map(([perm, flag]) => [perm, isFlagAllowed(raw?.[flag])]),
);
const canEditField = (field, perm) => field?.permissions?.[perm] !== false;

const createBlankField = () => ({
    id: makeId("field"),
    label: "",
    type: "text",
    required: false,
    options: [],
    optionsSource: "manual",
    masterModule: "",
    dependsOnFieldLabel: "",
    timeObjectId: "",
    systemBindingKey: null,
    permissions: readFieldPermissions(null),
    gridRow: null,
    gridCol: null,
});

// Accepts either this file's own internal field shape (label/type/required/
// options/optionsSource/masterModule) or the raw form_template API shape
// (field_label/type_key/is_required/option_source/master_key/options as
// {option_label, ...} objects), so a template fetched straight from the API
// can be handed to the builder as-is.
const mapTemplateField = (f) => {
    const rawOptions = f.options ?? [];
    return {
        id: makeId("field"),
        fieldId: f.fieldId ?? f.field_id ?? null,
        customFieldId: f.customFieldId ?? f.custom_field_id ?? null,
        label: f.label ?? f.field_label ?? "",
        type: f.type ?? f.type_key ?? "text",
        required: isFlagTrue(f.required ?? f.is_required),
        options: rawOptions.map((opt) => (typeof opt === "string" ? opt : (opt?.option_label ?? ""))),
        // Parallel to `options` (which stay plain strings for the editor/preview);
        // carries each saved option's option_id so an update edits it in place.
        optionIds: f.optionIds ?? rawOptions.map((opt) => opt?.option_id ?? null),
        optionsSource: f.optionsSource ?? getOptionsSourceFromApi(f),
        masterModule: f.masterModule ?? f.master_key ?? "",
        dependsOnFieldLabel: f.dependsOnFieldLabel ?? f.depends_on_field_label ?? "",
        timeObjectId: toIdString(f.timeObjectId ?? f.time_object_id),
        // field_key only identifies a system binding on system fields.
        systemBindingKey: f.systemBindingKey ?? f.system_binding_key
            ?? (isFlagTrue(f.is_system) ? f.field_key : null) ?? null,
        permissions: f.permissions ?? readFieldPermissions(f),
        gridRow: f.gridRow ?? f.row_no ?? f.grid_row ?? null,
        gridCol: f.gridCol ?? f.col_no ?? f.grid_col ?? null,
    };
};

// initialTemplate may be this file's own shape (name/callTypeId/...) or the
// raw form_template/{id} API detail response (template_name/call_type_id/...).
const toIdString = (v) => (v === null || v === undefined ? "" : String(v));
// Only templates of this workspace are tied to a call type, billing entity and port.
const CALL_WORKSPACE_ID = "1";
const getTemplateSeed = (template) => ({
    workspaceId: toIdString(template?.workspace_id),
    boardIds: (template?.board_ids ?? template?.boards?.map((b) => b.board_id) ?? []).map(String),
    name: template?.name ?? template?.template_name ?? "",
    callTypeId: toIdString(template?.callTypeId ?? template?.call_type_id),
    billingEntityId: toIdString(template?.billingEntityId ?? template?.billing_entity_id),
    portId: toIdString(template?.portId ?? template?.port_id),
    templateId: template?.templateId ?? template?.template_id ?? null,
});

// ---------------------------------------------------------------------------
// Template structure — driven entirely by form_template/system_bindings.
// The API returns the card's tabs in display order; each tab carries its locked
// system fields, optional fixed sections (e.g. Export Approval) and sub_tabs
// (e.g. Operation > Pre Arrival). Nothing about the tab layout is hardcoded.
// ---------------------------------------------------------------------------

// Operation subtabs (Pre Arrival, Arrival, Departure, ...) lay their fields out in a single column.
const isOperationTab = (tab) =>
    String(tab?.tabKey ?? "").trim().toLowerCase() === "operation" ||
    String(tab?.name ?? "").trim().toLowerCase() === "operation";

const byDisplayOrder = (a, b) => (Number(a.display_order ?? a.displayOrder) || 0) - (Number(b.display_order ?? b.displayOrder) || 0);

// Loose name comparison so "Check List" / "Checklist" / "check_list" all match.
const compactName = (v) => String(v ?? "").toLowerCase().replace(/[\s_-]+/g, "");

// API field position (row_no, then col_no); fields without one keep their array order at the end.
const toPositionOr = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : fallback;
};
const byBindingPosition = (a, b) =>
    toPositionOr(a.row_no, Number.MAX_SAFE_INTEGER) - toPositionOr(b.row_no, Number.MAX_SAFE_INTEGER) ||
    toPositionOr(a.col_no, Number.MAX_SAFE_INTEGER) - toPositionOr(b.col_no, Number.MAX_SAFE_INTEGER);

const normalizeStructureTab = (tab) => ({
    key: tab.tab_key ?? compactName(tab.tab_name),
    name: tab.tab_name ?? tab.tab_key ?? "",
    displayOrder: tab.display_order ?? 0,
    callTypeIds: (tab.call_type_ids ?? []).map(String),
    fields: [...(tab.fields ?? [])].sort(byBindingPosition),
    sections: [...(tab.sections ?? [])].sort(byDisplayOrder),
    subTabs: [...(tab.sub_tabs ?? [])].sort(byDisplayOrder).map(normalizeStructureTab),
});

// Accepts the tabbed system_bindings response. An older flat list of binding
// fields is treated as the Appointment Details tab's fields.
const normalizeTemplateStructure = (data) => {
    if (!Array.isArray(data) || !data.length) return [];
    const isTabbed = data.some((d) => d && ("tab_name" in d || "tab_key" in d));
    const tabs = isTabbed
        ? data
        : [{ tab_key: "appointment_details", tab_name: "Appointment Details", display_order: 1, fields: data }];
    return [...tabs].sort(byDisplayOrder).map(normalizeStructureTab);
};

// Every tab/subtab key in a structure — used to tell the previous call type's
// system tabs apart from tabs the user added.
const collectStructureTabKeys = (structure) => {
    const keys = new Set();
    const walk = (tabs) => tabs.forEach((t) => { keys.add(t.key); walk(t.subTabs); });
    walk(structure);
    return keys;
};

// A system_bindings field as a builder field. Its values and what may be
// edited/deleted (FIELD_PERMISSION_FLAGS) all come from the binding.
// system_bindings now identifies each field by field_key (older responses used system_binding_key).
const getBindingKey = (binding) => binding?.field_key ?? binding?.system_binding_key ?? null;

const mapSystemBindingField = (binding) => ({
    ...createBlankField(),
    label: binding.label ?? "",
    type: String(binding.field_type ?? "text").toLowerCase(),
    required: isFlagTrue(binding.is_required),
    options: (binding.options ?? []).map((opt) => opt?.option_label ?? ""),
    optionIds: (binding.options ?? []).map(() => null),
    optionsSource: binding.option_source === "master" ? "master" : "manual",
    masterModule: binding.master_key ?? "",
    dependsOnFieldLabel: binding.depends_on_field_label ?? "",
    systemBindingKey: getBindingKey(binding),
    permissions: readFieldPermissions(binding),
    gridRow: binding.row_no ?? null,
    gridCol: binding.col_no ?? null,
});

// Keeps one tab/subtab's fields in step with its system bindings: fields
// matching a binding (by key, else by label for templates saved before fields
// carried a key) take the API's value for every property the API marks as not
// editable, and keep their own value for the rest (plus their saved id and
// layout); fields bound to keys this scope no longer has are dropped; bindings
// not yet present are appended (auto-placed into the grid), except ones the
// user deleted (removedKeys).
const syncSystemBindingFields = (fields, bindings, removedKeys = []) => {
    const byKey = new Map(bindings.map((b) => [getBindingKey(b), b]));
    const keyByLabel = new Map(bindings.map((b) => [String(b.label ?? "").trim().toLowerCase(), getBindingKey(b)]));
    const seen = new Set();
    const synced = fields.flatMap((field) => {
        const key = field.systemBindingKey && byKey.has(field.systemBindingKey)
            ? field.systemBindingKey
            : keyByLabel.get(field.label.trim().toLowerCase());
        if (!key || seen.has(key)) {
            return field.systemBindingKey ? [] : [field];
        }
        seen.add(key);
        const fromApi = mapSystemBindingField(byKey.get(key));
        const can = (perm) => canEditField(fromApi, perm);
        const keepOwnSource = can("source");
        const keepSavedOptions = keepOwnSource || (fromApi.optionsSource === "manual" && field.options?.length);
        return [{
            ...field,
            label: can("label") ? field.label : fromApi.label,
            type: can("type") ? field.type : fromApi.type,
            required: can("required") ? field.required : fromApi.required,
            optionsSource: keepOwnSource ? field.optionsSource : fromApi.optionsSource,
            masterModule: keepOwnSource ? field.masterModule : fromApi.masterModule,
            systemBindingKey: key,
            permissions: fromApi.permissions,
            options: keepSavedOptions ? field.options : fromApi.options,
            optionIds: keepSavedOptions ? field.optionIds : fromApi.optionIds,
        }];
    });
    const removed = new Set(removedKeys);
    const missingBindings = bindings.filter((b) => getBindingKey(b) && !seen.has(getBindingKey(b))
        && !(removed.has(getBindingKey(b)) && isFlagAllowed(b[FIELD_PERMISSION_FLAGS.delete])));
    if (!missingBindings.length) return synced;

    // Give the new fields cells below the current layout, then move each one in
    // the list to just after its API predecessor (by row_no) and hand the cells
    // back out in that order. Otherwise a binding that only appears later (e.g.
    // Project Code after picking a billing entity) would land at the bottom.
    const placed = placeFieldsAfterLayout(synced, missingBindings.map(mapSystemBindingField));
    const ordered = placed.slice(0, synced.length);
    placed.slice(synced.length).forEach((field) => {
        const apiIndex = bindings.findIndex((b) => getBindingKey(b) === field.systemBindingKey);
        const prevKey = bindings.slice(0, apiIndex).reverse().map(getBindingKey)
            .find((k) => ordered.some((f) => f.systemBindingKey === k));
        const at = prevKey ? ordered.findIndex((f) => f.systemBindingKey === prevKey) + 1 : 0;
        ordered.splice(at, 0, field);
    });
    return alignLayoutToOrder(ordered);
};

// A custom_field/by_boards entry as a builder field. The field is defined in the
// custom field master, so a locked one (is_locked) keeps its label, type and
// options source; the template still decides whether it's required.
const mapLookupField = (lookup) => {
    const locked = isFlagTrue(lookup.is_locked);
    const isTimeObjectLink = lookup.source_time_object_id !== null && lookup.source_time_object_id !== undefined;
    return {
        ...createBlankField(),
        customFieldId: lookup.custom_field_id ?? null,
        fieldKey: lookup.field_key ?? null,
        label: lookup.field_label ?? "",
        type: String(lookup.type_key ?? "text").toLowerCase(),
        options: (lookup.options ?? []).map((opt) => opt?.option_label ?? ""),
        optionIds: (lookup.options ?? []).map(() => null),
        optionsSource: lookup.option_source === "master" || isTimeObjectLink ? "master" : "manual",
        masterModule: lookup.master_key ?? "",
        timeObjectId: toIdString(lookup.source_time_object_id),
        permissions: { ...readFieldPermissions(null), label: !locked, type: !locked, source: !locked },
    };
};

// A tab without call_type_ids applies to every call type.
const isTabOnFor = (callTypeIds, callTypeId) => !callTypeIds?.length || callTypeIds.includes(callTypeId);

// Switches call-type-specific tabs on or off; the others keep the user's choice.
const applyCallType = (tabs, callTypeId) => tabs.map((tab) => ({
    ...tab,
    isEnabled: tab.callTypeIds?.length ? tab.callTypeIds.includes(callTypeId) : tab.isEnabled,
    subTabs: applyCallType(tab.subTabs ?? [], callTypeId),
}));

const buildTabFromStructure = (st, isEnabledFor, prefix = "tab") => ({
    id: makeId(prefix),
    tabId: null,
    tabKey: st.key,
    name: st.name,
    sections: st.sections,
    callTypeIds: st.callTypeIds,
    isEnabled: isEnabledFor(st),
    fields: st.fields.map(mapSystemBindingField),
    subTabs: st.subTabs.map((sub) => buildTabFromStructure(sub, isEnabledFor, "subtab")),
});

const buildTabsFromStructure = (structure, isEnabledFor) => structure.map((st) => buildTabFromStructure(st, isEnabledFor));

const matchesStructureTab = (tab, st) => (tab.tabKey
    ? tab.tabKey === st.key
    : compactName(tab.name) === compactName(st.name) || compactName(tab.name) === compactName(st.key));

// Whether a tab holds anything the user added (an unlocked field, or a subtab
// that does) — such tabs survive a call type change even if not in the new structure.
const hasUserContent = (tab) => (tab.fields ?? []).some((f) => !f.systemBindingKey)
    || (tab.subTabs ?? []).some((sub) => !sub.tabKey || hasUserContent(sub));

// Merges builder tabs (or subtabs) with one structure level. Matching tabs are
// synced in place (keeping their id, renames, toggles and user fields); system
// tabs the new structure lacks are dropped when untouched; structure tabs not
// present yet are inserted after their structure predecessor.
const syncTabList = (tabs, structureTabs, previousTabKeys, isEnabledFor, prefix = "tab") => {
    const used = new Set();
    const result = [];
    tabs.forEach((tab) => {
        const st = structureTabs.find((s) => !used.has(s.key) && matchesStructureTab(tab, s));
        if (st) {
            used.add(st.key);
            result.push({
                ...tab,
                tabKey: st.key,
                sections: st.sections,
                callTypeIds: st.callTypeIds,
                fields: sortFieldsByLayout(syncSystemBindingFields(tab.fields ?? [], st.fields, tab.removedBindingKeys)),
                subTabs: syncTabList(tab.subTabs ?? [], st.subTabs, previousTabKeys, isEnabledFor, "subtab"),
            });
            return;
        }
        if (tab.tabKey && previousTabKeys.has(tab.tabKey) && !hasUserContent(tab)) return;
        result.push(tab);
    });
    structureTabs.forEach((st, i) => {
        if (used.has(st.key)) return;
        const prevKey = structureTabs.slice(0, i).reverse().map((s) => s.key)
            .find((k) => result.some((t) => t.tabKey === k));
        const at = prevKey ? result.findIndex((t) => t.tabKey === prevKey) + 1 : 0;
        result.splice(at, 0, buildTabFromStructure(st, isEnabledFor, prefix));
    });
    return result;
};

// Same dual-shape acceptance as mapTemplateField, for a tab/subtab's own name
// (name vs. tab_label) and its list of subtabs (subTabs vs. the API's subtabs).
// A template with no tabs yields none — the structure is built once
// system_bindings loads (see applyStructure in the builder). Sections and locked
// fields are synced from system_bindings once it loads.
const buildTabsFromTemplate = (template) => {
    if (!template?.tabs?.length) return [];
    const mapTab = (tab, prefix) => ({
        id: makeId(prefix),
        tabId: tab.tabId ?? tab.tab_id ?? null,
        tabKey: tab.tabKey ?? tab.tab_key ?? null,
        name: tab.name ?? tab.tab_label ?? "",
        sections: tab.sections ?? [],
        isEnabled: String(tab.is_enabled ?? 1) !== "0",
        // Saved email_preview of 0 means the user removed the preview section.
        emailPreviewOff: String(tab.emailPreview ?? tab.email_preview ?? "") === "0",
        fields: sortFieldsByLayout((tab.fields ?? []).map(mapTemplateField)),
        subTabs: prefix === "tab"
            ? (tab.subTabs ?? tab.subtabs ?? []).map((sub) => mapTab(sub, "subtab"))
            : [],
    });
    return template.tabs.map((tab) => mapTab(tab, "tab"));
};

// Field types now come entirely from the field_types API — no local static list.
// field.type is the API's own type_key (lowercased), so resolving a field's
// field_type_id for save is a direct lookup.
const buildFieldTypeIdResolver = (apiFieldTypes) => {
    const byKey = new Map((apiFieldTypes ?? []).map((ft) => [String(ft.type_key ?? "").toLowerCase(), ft.field_type_id]));
    return (value) => byKey.get(value) ?? null;
};

// The type-select's option list mirrors the API's active field types, in its
// display_order.
const buildFieldTypeOptions = (apiFieldTypes) => [...(apiFieldTypes ?? [])]
    .filter((ft) => isFlagTrue(ft.is_active))
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
    .map((ft) => ({ value: String(ft.type_key ?? "").toLowerCase(), label: ft.type_label ?? ft.type_key }));

const CHECKBOX_TYPE_KEY = "checkbox";

// Types that support an options list (dropdown, radio, ...) are flagged by the
// API's has_options rather than a hardcoded set of type keys. Checkbox is added
// explicitly so it can act as a multi-select group.
const buildOptionsFieldTypeSet = (apiFieldTypes) => new Set([
    ...(apiFieldTypes ?? []).filter((ft) => isFlagTrue(ft.has_options)).map((ft) => String(ft.type_key ?? "").toLowerCase()),
    CHECKBOX_TYPE_KEY,
    // Multi Select always carries options (manual or master-backed).
    buildMultiSelectTypeKey(apiFieldTypes),
]);

// Among the options-capable types, "Dropdown" is the one that additionally offers
// a Master Data options source (vs. manual-only, e.g. Radio). The API doesn't
// carry a separate flag for that, so it's identified by key/label instead.
const buildDropdownTypeKey = (apiFieldTypes) => {
    const match = (apiFieldTypes ?? []).find((ft) => {
        const key = String(ft.type_key ?? "").toLowerCase();
        const label = String(ft.type_label ?? "").toLowerCase();
        return key === "select" || key === "dropdown" || label.includes("dropdown");
    });
    return match ? String(match.type_key ?? "").toLowerCase() : "dropdown";
};

// "Multi Select" offers the same Manual / Dependency / Master Data options
// source as Dropdown. Identified by key/label for the same reason.
const buildMultiSelectTypeKey = (apiFieldTypes) => {
    const match = (apiFieldTypes ?? []).find((ft) => {
        const key = String(ft.type_key ?? "").toLowerCase().replace(/[\s_-]+/g, "");
        const label = String(ft.type_label ?? "").toLowerCase().replace(/[\s_-]+/g, "");
        return key === "multiselect" || label.includes("multiselect");
    });
    return match ? String(match.type_key ?? "").toLowerCase() : "multiselect";
};

// Field types whose options can come from Manual / Dependency / Master Data.
const buildOptionsSourceTypeSet = (apiFieldTypes) => new Set([
    buildDropdownTypeKey(apiFieldTypes),
    buildMultiSelectTypeKey(apiFieldTypes),
]);

// "Time Object" offers a Manual / Master Data source, where Master Data links
// the field to a time object from the time_object master. Identified by
// key/label for the same reason as the dropdown type above.
const buildTimeObjectTypeKey = (apiFieldTypes) => {
    const match = (apiFieldTypes ?? []).find((ft) => {
        const key = String(ft.type_key ?? "").toLowerCase().replace(/[\s-]+/g, "_");
        const label = String(ft.type_label ?? "").toLowerCase();
        return key === "time_object" || label.includes("time object");
    });
    return match ? String(match.type_key ?? "").toLowerCase() : "time_object";
};

// Time Object "Master Data" options come from the time_object master list.
const buildTimeObjectOptions = (timeObjects) => (timeObjects ?? []).map((t) => ({
    value: String(t.time_object_id ?? ""),
    label: String(t.time_object ?? ""),
}));

// Master Data modules come from the master_lookups API.
const buildMasterModuleOptions = (masterLookups) => (masterLookups ?? []).map((m) => ({
    value: String(m.master_key ?? ""),
    label: m.label ?? m.master_key,
}));

function FieldOptionsEditor({ field, onAddOption, onUpdateOption, onRemoveOption }) {
    const options = field.options ?? [];
    return (
        <div className="ctm-field-options">
            <div className="ctm-field-options-header">
                <p className="ctm-field-options-label">Options</p>
                <button type="button" className="ctm-add-option-btn" onClick={onAddOption}>
                    <FiPlus size={12} /> Add Option
                </button>
            </div>
            {options.map((opt, idx) => (
                <div key={idx} className="ctm-option-row">
                    <span className="ctm-option-index">{idx + 1}</span>
                    <input
                        type="text"
                        className="ctm-option-input"
                        placeholder={`Option ${idx + 1}`}
                        value={opt}
                        onChange={(e) => onUpdateOption(idx, e.target.value)}
                    />
                    <button
                        type="button"
                        className="ctm-option-del-btn"
                        aria-label="Remove option"
                        onClick={() => onRemoveOption(idx)}
                        disabled={options.length <= 1}
                    >
                        <FiX size={14} />
                    </button>
                </div>
            ))}
        </div>
    );
}

// Dropdown-only: lets the user choose between typing options manually and
// sourcing them from an existing master module (e.g. Vessel Types).
function OptionsSourceEditor({ field, masterModuleOptions, masterModulesLoading, dependencyFieldOptions, isLocked = false, onSetSource, onSetMasterModule, onSetDependsOn, onAddOption, onUpdateOption, onRemoveOption }) {
    const source = field.optionsSource ?? "manual";
    return (
        <div className="ctm-options-source">
            <p className="ctm-field-options-label">Options Source</p>
            <div className="ctm-segmented" role="radiogroup" aria-label="Options source">
                {OPTIONS_SOURCE_CARDS.map((card) => (
                    <button
                        key={card.value}
                        type="button"
                        role="radio"
                        aria-checked={source === card.value}
                        title={isLocked ? "This field's options source can't be changed" : card.desc}
                        className={`ctm-segmented-btn ${source === card.value ? "is-active" : ""}`}
                        disabled={isLocked && source !== card.value}
                        onClick={() => !isLocked && onSetSource(card.value)}
                    >
                        {card.title}
                    </button>
                ))}
            </div>

            {source === "manual" && (
                <FieldOptionsEditor
                    field={field}
                    onAddOption={onAddOption}
                    onUpdateOption={onUpdateOption}
                    onRemoveOption={onRemoveOption}
                />
            )}

            {isMasterBackedSource(source) && (
                <div className="ctm-master-module-picker">
                    <p className="ctm-field-options-label">Select Master Module</p>
                    <SearchableSelect
                        className="ctm-master-module-select"
                        value={field.masterModule ?? ""}
                        onChange={(e) => onSetMasterModule(e.target.value)}
                        options={masterModuleOptions}
                        placeholder={masterModulesLoading ? "Loading..." : "Select module..."}
                        disabled={masterModulesLoading || isLocked}
                        menuPortalTarget={document.body}
                        menuPlacement="auto"
                    />
                </div>
            )}

            {source === "dependency" && (
                <div className="ctm-master-module-picker">
                    <p className="ctm-field-options-label">Depends On Field</p>
                    <SearchableSelect
                        className="ctm-master-module-select"
                        value={field.dependsOnFieldLabel ?? ""}
                        onChange={(e) => onSetDependsOn(e.target.value)}
                        options={dependencyFieldOptions}
                        placeholder={dependencyFieldOptions.length ? "Select field..." : "No other dropdown fields in this tab"}
                        disabled={!dependencyFieldOptions.length}
                        menuPortalTarget={document.body}
                        menuPlacement="auto"
                    />
                </div>
            )}
        </div>
    );
}

// Time Object-only: the time is either entered manually or linked to a time
// object from the time_object master.
function TimeObjectSourceEditor({ field, timeObjectOptions, onSetSource, onSetTimeObject }) {
    const source = field.optionsSource ?? "manual";
    return (
        <div className="ctm-options-source">
            <p className="ctm-field-options-label">Time Object Source</p>
            <div className="ctm-segmented" role="radiogroup" aria-label="Time object source">
                {TIME_OBJECT_SOURCE_CARDS.map((card) => (
                    <button
                        key={card.value}
                        type="button"
                        role="radio"
                        aria-checked={source === card.value}
                        title={card.desc}
                        className={`ctm-segmented-btn ${source === card.value ? "is-active" : ""}`}
                        onClick={() => onSetSource(card.value)}
                    >
                        {card.title}
                    </button>
                ))}
            </div>

            {source === "master" && (
                <div className="ctm-master-module-picker">
                    <p className="ctm-field-options-label">Select Time Object</p>
                    <SearchableSelect
                        className="ctm-master-module-select"
                        value={field.timeObjectId ?? ""}
                        onChange={(e) => onSetTimeObject(e.target.value)}
                        options={timeObjectOptions}
                        placeholder="Select time object..."
                        menuPortalTarget={document.body}
                        menuPlacement="auto"
                    />
                </div>
            )}
        </div>
    );
}

// One-line summary shown on a collapsed field card, e.g. "Dropdown · 3 options".
const getFieldSummary = (field, typeLabel, isDropdown, hasOptions, masterModuleOptions, isTimeObject, timeObjectOptions) => {
    const parts = [typeLabel || "No type selected"];
    if (isTimeObject) {
        const timeObject = timeObjectOptions.find((t) => t.value === field.timeObjectId);
        if (field.optionsSource !== "master") parts.push("Manual");
        else parts.push(timeObject ? `Master: ${timeObject.label}` : "Master data");
    } else if (isDropdown && isMasterBackedSource(field.optionsSource)) {
        const mod = masterModuleOptions.find((m) => m.value === field.masterModule);
        parts.push(mod ? `Master: ${mod.label}` : "Master data");
        if (field.optionsSource === "dependency" && field.dependsOnFieldLabel) {
            parts.push(`Depends on: ${field.dependsOnFieldLabel}`);
        }
    } else if (hasOptions) {
        const count = field.options?.length ?? 0;
        parts.push(`${count} option${count === 1 ? "" : "s"}`);
    }
    return parts.join(" · ");
};

function FieldCard({ field, index, fieldTypeOptions, fieldTypesLoading, masterModuleOptions, masterModulesLoading, dropdownFieldLabels, timeObjectOptions, optionsFieldTypes, optionsSourceTypes, timeObjectTypeKey, isDragging, isDragOver, onDragStart, onDragOver, onDrop, onDragEnd, onUpdate, onRequestDelete, onAddOption, onUpdateOption, onRemoveOption, onSetOptionsSource, onSetMasterModule }) {
    // New (unlabelled) fields open ready to edit; existing ones start collapsed
    // so long templates stay scannable.
    const [expanded, setExpanded] = useState(() => !field.label.trim());
    // Per-field permissions come from the API (see FIELD_PERMISSION_FLAGS).
    const canDelete = canEditField(field, "delete");
    const canEditLabel = canEditField(field, "label");
    const canEditType = canEditField(field, "type");
    const canEditRequired = canEditField(field, "required");
    const canEditSource = canEditField(field, "source");
    const isRequired = Boolean(field.required);
    const isTimeObject = field.type === timeObjectTypeKey;
    const showOptionsSource = optionsSourceTypes.has(field.type);
    const showManualOptions = !showOptionsSource && !isTimeObject && optionsFieldTypes.has(field.type);
    const typeLabel = fieldTypeOptions.find((o) => o.value === field.type)?.label ?? "";
    const summary = getFieldSummary(field, typeLabel, showOptionsSource, showManualOptions || showOptionsSource, masterModuleOptions, isTimeObject, timeObjectOptions);
    const ownLabel = field.label.trim();
    const dependencyFieldOptions = dropdownFieldLabels
        .filter((label) => label !== ownLabel)
        .map((label) => ({ value: label, label }));
    return (
        <div
            className={`ctm-field-card ${expanded ? "is-expanded" : ""} ${isDragging ? "is-dragging" : ""} ${isDragOver ? "is-drag-over" : ""}`}
            draggable
            onDragStart={() => onDragStart(index)}
            onDragOver={(e) => { e.preventDefault(); onDragOver(index); }}
            onDrop={(e) => { e.preventDefault(); onDrop(index); }}
            onDragEnd={onDragEnd}
        >
            <div className="ctm-field-head">
                <span className="ctm-field-drag-handle" title="Drag to reorder">
                    <FiMenu size={14} />
                </span>
                <span className="ctm-field-index">{index + 1}</span>
                <input
                    type="text"
                    className="ctm-field-label-input"
                    placeholder="Field label"
                    aria-label="Field label"
                    value={field.label}
                    disabled={!canEditLabel}
                    onChange={(e) => onUpdate(field.id, "label", e.target.value)}
                />
                <button
                    type="button"
                    className="ctm-field-expand-btn"
                    aria-label={expanded ? "Collapse field settings" : "Expand field settings"}
                    aria-expanded={expanded}
                    title={expanded ? "Hide settings" : "Edit settings"}
                    onClick={() => setExpanded((v) => !v)}
                >
                    <FiChevronDown size={16} />
                </button>
                <button
                    type="button"
                    className="ctm-field-del-btn"
                    aria-label="Delete field"
                    title={canDelete ? "Delete field" : "This field can't be deleted"}
                    disabled={!canDelete}
                    onClick={() => onRequestDelete(field.id)}
                >
                    <FiTrash2 size={15} />
                </button>
            </div>

            {!expanded ? (
                <button type="button" className="ctm-field-summary" onClick={() => setExpanded(true)}>
                    <span className="ctm-field-summary-text">{summary}</span>
                    {isRequired && <span className="ctm-field-required-badge">Required</span>}
                </button>
            ) : (
                <div className="ctm-field-body">
                    <div className="ctm-field-control">
                        <span className="ctm-field-control-label">Field type</span>
                        <SearchableSelect
                            className="ctm-field-type-select"
                            value={field.type}
                            onChange={(e) => onUpdate(field.id, "type", e.target.value)}
                            options={fieldTypeOptions}
                            placeholder={fieldTypesLoading ? "Loading..." : "Select type..."}
                            disabled={fieldTypesLoading || !canEditType}
                            menuPortalTarget={document.body}
                            menuPlacement="auto"
                        />
                    </div>

                    <label className={`ctm-field-required-row ${canEditRequired ? "" : "is-locked"}`}>
                        <span className="ctm-field-required-text">
                            <span className="ctm-field-control-label">Required</span>
                            <span className="ctm-field-control-hint">
                                {canEditRequired
                                    ? "Mandatory field"
                                    : (isRequired ? "Always mandatory for this field" : "Optional for this field")}
                            </span>
                        </span>
                        <span className="ctm-toggle">
                            <input
                                type="checkbox"
                                checked={isRequired}
                                disabled={!canEditRequired}
                                onChange={(e) => onUpdate(field.id, "required", e.target.checked)}
                            />
                            <span className="ctm-toggle-slider" />
                        </span>
                    </label>

                    {showManualOptions && (
                        <FieldOptionsEditor
                            field={field}
                            onAddOption={() => onAddOption(field.id)}
                            onUpdateOption={(idx, val) => onUpdateOption(field.id, idx, val)}
                            onRemoveOption={(idx) => onRemoveOption(field.id, idx)}
                        />
                    )}

                    {showOptionsSource && (
                        <OptionsSourceEditor
                            field={field}
                            masterModuleOptions={masterModuleOptions}
                            masterModulesLoading={masterModulesLoading}
                            dependencyFieldOptions={dependencyFieldOptions}
                            isLocked={!canEditSource}
                            onSetSource={(source) => onSetOptionsSource(field.id, source)}
                            onSetMasterModule={(mod) => onSetMasterModule(field.id, mod)}
                            onSetDependsOn={(label) => onUpdate(field.id, "dependsOnFieldLabel", label)}
                            onAddOption={() => onAddOption(field.id)}
                            onUpdateOption={(idx, val) => onUpdateOption(field.id, idx, val)}
                            onRemoveOption={(idx) => onRemoveOption(field.id, idx)}
                        />
                    )}

                    {isTimeObject && (
                        <TimeObjectSourceEditor
                            field={field}
                            timeObjectOptions={timeObjectOptions}
                            onSetSource={(source) => onSetOptionsSource(field.id, source)}
                            onSetTimeObject={(id) => onUpdate(field.id, "timeObjectId", id)}
                        />
                    )}
                </div>
            )}
        </div>
    );
}

// Inline name editor used to add or rename a tab/subtab. Enter confirms,
// Escape cancels.
function InlineNameInput({ value, placeholder, className = "", onChange, onConfirm, onCancel, confirmLabel, cancelLabel }) {
    return (
        <div className={`ctm-add-tab-inline ${className}`.trim()}>
            <input
                type="text"
                className="ctm-tab-name-input"
                placeholder={placeholder}
                value={value}
                autoFocus
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === "Enter") onConfirm();
                    if (e.key === "Escape") onCancel();
                }}
            />
            <button type="button" className="ctm-tab-icon-btn" onClick={onConfirm} aria-label={confirmLabel}>
                <FiCheck size={14} />
            </button>
            <button type="button" className="ctm-tab-icon-btn" onClick={onCancel} aria-label={cancelLabel}>
                <FiX size={14} />
            </button>
        </div>
    );
}

// Right-hand panel shown before the template has any tabs to preview: a getting-
// started guide (with a wireframe of the card and a progress checklist), or an
// error / "no tabs" message once a call type has been tried.
function PreviewPlaceholder({ needsCallType, hasBoards, hasCallType, hasName, bindingsError, onRetry }) {
    if (bindingsError) {
        return (
            <div className="ctm-preview-placeholder" role="alert">
                <span className="ctm-placeholder-icon is-error"><FiAlertCircle size={22} /></span>
                <h4 className="ctm-placeholder-title">Couldn&apos;t load the template structure</h4>
                <p className="ctm-placeholder-text">Something went wrong while fetching the tabs.</p>
                <button type="button" className="ctm-placeholder-btn" onClick={onRetry}>
                    <FiRotateCcw size={13} /> Try again
                </button>
            </div>
        );
    }

    if (hasCallType) {
        return (
            <div className="ctm-preview-placeholder">
                <span className="ctm-placeholder-icon"><FiLayout size={22} /></span>
                <h4 className="ctm-placeholder-title">No tabs configured for this call type</h4>
                <p className="ctm-placeholder-text">Add a tab on the left to start building — it will appear here as you go.</p>
            </div>
        );
    }

    const steps = [
        needsCallType
            ? { label: "Choose a call type", hint: "Loads its default tabs and fields", done: hasCallType }
            : { label: "Choose a workspace and boards", hint: "Where the template is used", done: hasBoards },
        { label: "Name your template", hint: "Shown as the card title", done: hasName },
        { label: "Customize tabs & fields", hint: "Add, rename, reorder and drag fields", done: false },
    ];

    return (
        <div className="ctm-preview-placeholder">
            <div className="ctm-wireframe" aria-hidden="true">
                <div className="ctm-wireframe-bar" />
                <div className="ctm-wireframe-tabs">
                    <span className="is-active" /><span /><span />
                </div>
                <div className="ctm-wireframe-grid">
                    {Array.from({ length: 4 }, (_, i) => (
                        <div key={i}><span /><span /></div>
                    ))}
                </div>
            </div>

            <h4 className="ctm-placeholder-title">Your live preview will appear here</h4>
            <p className="ctm-placeholder-text">
                Build the template on the left and see the card exactly as users will.
            </p>

            <ol className="ctm-placeholder-steps">
                {steps.map((step, i) => (
                    <li key={step.label} className={step.done ? "is-done" : ""}>
                        <span className="ctm-step-marker">{step.done ? <FiCheck size={12} /> : i + 1}</span>
                        <span className="ctm-step-body">
                            <span className="ctm-step-label">{step.label}</span>
                            <span className="ctm-step-hint">{step.hint}</span>
                        </span>
                    </li>
                ))}
            </ol>
        </div>
    );
}

// On/off switch of a tab/subtab pill; clicks don't select the pill.
function TabToggle({ tab, onToggle }) {
    const isEnabled = tab.isEnabled !== false;
    return (
        <label className="ctm-toggle" title={isEnabled ? "Turn off" : "Turn on"} onClick={(e) => e.stopPropagation()}>
            <input type="checkbox" checked={isEnabled} onChange={onToggle} aria-label={`Enable ${tab.name}`} />
            <span className="ctm-toggle-slider" />
        </label>
    );
}

// Small × pinned to the top-right corner of a preview field.
function PreviewCloseButton({ label, onClick }) {
    return (
        <button
            type="button"
            className="ctm-preview-close-btn"
            aria-label={label}
            title={label}
            draggable={false}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onClick(); }}
        >
            <FiX size={10} />
        </button>
    );
}

const MAX_UNDO_STEPS = 50;

// Builder form + live preview, with no overlay/topbar of its own —
// CustomTemplateListModal owns the surrounding chrome. The caller unmounts this
// body on onClose (cancel) and onSaved (successful save), so it never needs to
// reset its own state. A new template starts empty; its tabs, subtabs and
// locked Appointment Details fields are loaded once a call type is selected.
function TemplateBuilderBody({ initialTemplate = null, onClose, onSaved }) {
    const {
        getFieldTypes, fieldTypes, isLoadingFieldTypes,
        getMasterLookups, masterLookups, isLoadingMasterLookups,
        getCallTypes, callTypes, isLoadingCallTypes: callTypesLoading,
        getSystemBindings,
        getCustomFieldsByBoards, customFieldLookup, isLoadingCustomFieldLookup,
        saveCardTemplate, isSaving,
    } = useFormTemplateReducer((s) => s);
    const isEditMode = Boolean(initialTemplate);
    const { getBillingEntities, billingEntities, isLoading: billingEntitiesLoading } = useBillingEntityReducer((s) => s);
    const { getPorts, ports, isLoading: portsLoading } = usePortReducer((s) => s);

    const [seed] = useState(() => getTemplateSeed(initialTemplate));
    const { templateId } = seed;
    const workspaces = useKanbanManagementReducer((s) => s.workspaceBoardOptions);
    const workspacesLoading = useKanbanManagementReducer((s) => s.workspaceBoardsLoading);
    const getWorkspaces = useKanbanManagementReducer((s) => s.fetchWorkspaceBoardPickerOptions);

    const [workspaceId, setWorkspaceId] = useState(seed.workspaceId);
    const [boardIds, setBoardIds] = useState(seed.boardIds);
    const isCallWorkspace = workspaceId === CALL_WORKSPACE_ID;
    const [templateName, setTemplateName] = useState(seed.name);
    const [nameTouched, setNameTouched] = useState(false);
    const [callTypeId, setCallTypeId] = useState(seed.callTypeId);
    const [callTypeTouched, setCallTypeTouched] = useState(false);
    const [billingEntityId, setBillingEntityId] = useState(seed.billingEntityId);
    const [portId, setPortId] = useState(seed.portId);

    // Card structure (tabs, subtabs, locked fields, sections) of the selected
    // call type, normalised from form_template/system_bindings.
    const [structure, setStructure] = useState([]);
    const [isLoadingBindings, setIsLoadingBindings] = useState(false);
    const [bindingsError, setBindingsError] = useState(false);
    // Ignores stale responses when the call type changes again mid-request.
    const bindingsRequestRef = useRef(0);
    const [tabs, setTabs] = useState(() => buildTabsFromTemplate(initialTemplate));
    const [activeTabId, setActiveTabId] = useState(() => tabs[0]?.id);
    const [activeSubTabId, setActiveSubTabId] = useState(() => tabs[0]?.subTabs?.[0]?.id ?? null);
    // Latest state for the async bindings callback, which would otherwise see a stale closure.
    const latestRef = useRef({ tabs, structure, activeTabId, callTypeId });
    latestRef.current = { tabs, structure, activeTabId, callTypeId };
    const [addingTab, setAddingTab] = useState(false);
    const [newTabName, setNewTabName] = useState("");
    const [editingTabId, setEditingTabId] = useState(null);
    const [editingTabName, setEditingTabName] = useState("");

    const [addingSubTab, setAddingSubTab] = useState(false);
    const [newSubTabName, setNewSubTabName] = useState("");
    const [editingSubTabId, setEditingSubTabId] = useState(null);
    const [editingSubTabName, setEditingSubTabName] = useState("");

    // "Add field" opens a picker over custom_field/by_boards instead of adding a blank field.
    const [pickingField, setPickingField] = useState(false);

    const [dragIndex, setDragIndex] = useState(null);
    const [dragOverIndex, setDragOverIndex] = useState(null);
    const [dragOverCell, setDragOverCell] = useState(null);
    const [dragTabId, setDragTabId] = useState(null);
    const [dragOverTabId, setDragOverTabId] = useState(null);
    const [deleteFieldRequest, setDeleteFieldRequest] = useState(null);
    // Tab/subtab ids whose email preview the user removed; those fall back to
    // the normal field grid. Sent on save as email_preview: 0.
    const [hiddenEmailPreviewIds, setHiddenEmailPreviewIds] = useState(() => new Set(
        tabs.flatMap((t) => [t, ...(t.subTabs ?? [])]).filter((t) => t.emailPreviewOff).map((t) => t.id),
    ));
    // Undo stack of pre-change snapshots. Every update already produces new
    // objects, so a snapshot is just references — no deep copy needed.
    const [undoStack, setUndoStack] = useState([]);
    // Consecutive edits sharing a group key (e.g. typing into one input)
    // collapse into a single undo step.
    const lastUndoGroupRef = useRef(null);
    const undoRef = useRef(null);

    const callTypeOptions = (callTypes ?? []).map((ct) => ({
        value: String(ct.call_type_id ?? ""),
        label: String(ct.call_type ?? ""),
    }));
    const billingEntityOptions = mapBillingEntitiesToOptions(billingEntities);
    const portOptions = mapPortsToOptions(Array.isArray(ports) ? ports : []);
    const workspaceOptions = (workspaces ?? []).map((w) => ({ value: String(w.workspace_id), label: w.workspace_name }));
    const boardOptions = (workspaces?.find((w) => String(w.workspace_id) === workspaceId)?.boards ?? []).map((b) => ({
        value: String(b.board_id),
        label: b.board_name,
    }));

    const resolveFieldTypeId = useMemo(() => buildFieldTypeIdResolver(fieldTypes), [fieldTypes]);
    const fieldTypeOptions = useMemo(() => buildFieldTypeOptions(fieldTypes), [fieldTypes]);
    const optionsFieldTypes = useMemo(() => buildOptionsFieldTypeSet(fieldTypes), [fieldTypes]);
    const dropdownTypeKey = useMemo(() => buildDropdownTypeKey(fieldTypes), [fieldTypes]);
    const optionsSourceTypes = useMemo(() => buildOptionsSourceTypeSet(fieldTypes), [fieldTypes]);
    const masterModuleOptions = useMemo(() => buildMasterModuleOptions(masterLookups), [masterLookups]);
    const timeObjectTypeKey = useMemo(() => buildTimeObjectTypeKey(fieldTypes), [fieldTypes]);
    const timeObjects = useTimeObjectReducer((s) => s.timeObjects);
    const getTimeObjects = useTimeObjectReducer((s) => s.getTimeObjects);
    const timeObjectOptions = useMemo(() => buildTimeObjectOptions(timeObjects), [timeObjects]);
    useEffect(() => {
        getTimeObjects({ limit: 1000 });
    }, [getTimeObjects]);

    const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
    // Whether a field may be deleted is the API's call (is_deletable).
    const isFieldRemovable = (field) => canEditField(field, "delete");
    const hasSubTabs = Boolean(activeTab?.subTabs?.length);
    const activeSubTab = hasSubTabs
        ? (activeTab.subTabs.find((s) => s.id === activeSubTabId) ?? activeTab.subTabs[0])
        : null;
    const activeFields = hasSubTabs ? (activeSubTab?.fields ?? []) : (activeTab?.fields ?? []);
    const isScopeDisabled = activeTab?.isEnabled === false || activeSubTab?.isEnabled === false;
    // Fixed system sections (e.g. Export Approval) of the active tab/subtab —
    // rendered read-only instead of the editable field list.
    const activeSections = (hasSubTabs ? activeSubTab?.sections : activeTab?.sections) ?? [];
    const isSectionScope = activeSections.length > 0;
    // Candidate parents for a Dependency dropdown: the other dropdowns in this tab.
    const dropdownFieldLabels = [...new Set(activeFields
        .filter((f) => f.type === dropdownTypeKey && f.label.trim())
        .map((f) => f.label.trim()))];
    // Live preview mirrors the real card, so blank-label fields still being typed
    // get a placeholder rather than rendering with no label at all.
    const previewFields = activeFields.map((f) => ({
        ...f,
        label: f.label.trim() || "Untitled Field",
        required: Boolean(f.required),
    }));
    const emailScopeId = hasSubTabs ? activeSubTab?.id : activeTab?.id;
    const defaultEmailSubject = getEmailPreviewSubject(activeTab?.name, activeSubTab?.name);
    const isEmailPreviewRemoved = Boolean(defaultEmailSubject) && hiddenEmailPreviewIds.has(emailScopeId);
    const emailSubject = isEmailPreviewRemoved ? null : defaultEmailSubject;
    const featurePreviewKind = getFeaturePreviewKind(activeTab?.name, activeSubTab?.name);
    const isSingleColumnScope = isOperationTab(activeTab);
    const recordHistory = (groupKey = null) => {
        if (groupKey && groupKey === lastUndoGroupRef.current) return;
        lastUndoGroupRef.current = groupKey;
        const snapshot = {
            workspaceId, boardIds, templateName, billingEntityId, portId, callTypeId, structure, tabs, hiddenEmailPreviewIds, activeTabId, activeSubTabId,
        };
        setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), snapshot]);
    };

    const handleUndo = () => {
        if (undoStack.length === 0) return;
        const snapshot = undoStack[undoStack.length - 1];
        setUndoStack(undoStack.slice(0, -1));
        lastUndoGroupRef.current = null;
        setWorkspaceId(snapshot.workspaceId);
        setBoardIds(snapshot.boardIds);
        setTemplateName(snapshot.templateName);
        setBillingEntityId(snapshot.billingEntityId);
        setPortId(snapshot.portId);
        setCallTypeId(snapshot.callTypeId);
        setBindingsError(false);
        if (snapshot.structure.length) {
            // Drop any bindings request still in flight for the change being undone.
            bindingsRequestRef.current += 1;
            setIsLoadingBindings(false);
        } else {
            loadSystemBindings({ entityId: snapshot.billingEntityId });
        }
        setStructure(snapshot.structure);
        setTabs(snapshot.tabs);
        setHiddenEmailPreviewIds(snapshot.hiddenEmailPreviewIds);
        const tab = snapshot.tabs.find((t) => t.id === snapshot.activeTabId) ?? snapshot.tabs[0];
        const subTabStillExists = tab?.subTabs?.some((s) => s.id === snapshot.activeSubTabId);
        setActiveTabId(tab?.id);
        setActiveSubTabId(subTabStillExists ? snapshot.activeSubTabId : (tab?.subTabs?.[0]?.id ?? null));
        // Close any inline editor so it can't re-apply a stale name over the restored state.
        setAddingTab(false);
        setEditingTabId(null);
        setAddingSubTab(false);
        setEditingSubTabId(null);
        setDeleteFieldRequest(null);
    };

    useEffect(() => {
        undoRef.current = handleUndo;
    });

    // Ctrl/Cmd+Z undoes builder changes — except inside text inputs, where the
    // browser's native text undo is what the user expects.
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== "z") return;
            if (e.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
            e.preventDefault();
            undoRef.current?.();
        };
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, []);

    const handleAddEmailPreview = () => {
        recordHistory();
        setHiddenEmailPreviewIds((prev) => {
            const next = new Set(prev);
            next.delete(emailScopeId);
            return next;
        });
    };

    const handleRemoveEmailPreview = () => {
        recordHistory();
        setHiddenEmailPreviewIds((prev) => new Set(prev).add(emailScopeId));
    };

    useEffect(() => {
        getWorkspaces();
    }, [getWorkspaces]);

    useEffect(() => {
        if (callTypes === null) {
            getCallTypes();
        }
    }, [callTypes, getCallTypes]);

    useEffect(() => {
        if (billingEntities === null) {
            getBillingEntities({ params: { page: 1, limit: 1000 } });
        }
    }, [billingEntities, getBillingEntities]);

    useEffect(() => {
        if (ports === null) {
            getPorts({ params: { limit: 1000 } });
        }
    }, [ports, getPorts]);

    // The field editor's lookups load lazily — opening the builder only needs the
    // call type / billing entity lists; the structure comes from system_bindings.
    const allFields = tabs.flatMap((t) => [
        ...(t.fields ?? []),
        ...(t.subTabs ?? []).flatMap((s) => s.fields ?? []),
    ]);
    // Field types resolve each field's field_type_id on save and feed the type select,
    // so they're needed as soon as the template has any tabs.
    const needsFieldTypes = tabs.length > 0;
    const needsMasterLookups = allFields.some(
        (f) => f.type !== timeObjectTypeKey && isMasterBackedSource(f.optionsSource)
    );

    // At most one request per builder session; the store keeps the result for later opens.
    const fieldTypesRequestedRef = useRef(false);
    useEffect(() => {
        if (!needsFieldTypes || fieldTypes !== null || fieldTypesRequestedRef.current) return;
        fieldTypesRequestedRef.current = true;
        getFieldTypes();
    }, [needsFieldTypes, fieldTypes, getFieldTypes]);

    const masterLookupsRequestedRef = useRef(false);
    useEffect(() => {
        if (!needsMasterLookups || masterLookups !== null || masterLookupsRequestedRef.current) return;
        masterLookupsRequestedRef.current = true;
        getMasterLookups();
    }, [needsMasterLookups, masterLookups, getMasterLookups]);

    // Applies the card structure. With no tabs yet (new template) the whole
    // structure is built from it. Otherwise tabs/subtabs are matched to the
    // structure (by key, else by name) and their locked fields and sections are
    // synced; fields and tabs the user added are kept. Tabs a saved template
    // lacks are added switched off.
    const applyStructure = (nextStructure) => {
        const { tabs: currentTabs, structure: previousStructure, activeTabId: currentActiveTabId, callTypeId: currentCallTypeId } = latestRef.current;
        const isEnabledFor = (st) => !isEditMode && isTabOnFor(st.callTypeIds, currentCallTypeId);
        setStructure(nextStructure);

        if (!currentTabs.length) {
            // A saved template without tabs has nothing to preserve, so it starts like a new one.
            const nextTabs = buildTabsFromStructure(nextStructure, (st) => isTabOnFor(st.callTypeIds, currentCallTypeId));
            setTabs(nextTabs);
            setActiveTabId(nextTabs[0]?.id);
            setActiveSubTabId(nextTabs[0]?.subTabs?.[0]?.id ?? null);
            return;
        }

        const nextTabs = syncTabList(currentTabs, nextStructure, collectStructureTabKeys(previousStructure), isEnabledFor);
        setTabs(nextTabs);
        const active = nextTabs.find((t) => t.id === currentActiveTabId);
        if (!active) {
            setActiveTabId(nextTabs[0]?.id);
            setActiveSubTabId(nextTabs[0]?.subTabs?.[0]?.id ?? null);
        } else {
            setActiveSubTabId((prev) => (active.subTabs?.some((s) => s.id === prev) ? prev : (active.subTabs?.[0]?.id ?? null)));
        }
    };

    // entityId defaults to the current billing entity; callers that change it
    // pass the new value explicitly since state updates aren't visible yet.
    const loadSystemBindings = async ({ entityId = billingEntityId } = {}) => {
        const requestId = ++bindingsRequestRef.current;
        setIsLoadingBindings(true);
        setBindingsError(false);
        const data = await getSystemBindings({ entityId });
        if (requestId !== bindingsRequestRef.current) return;
        setIsLoadingBindings(false);
        if (data) {
            applyStructure(normalizeTemplateStructure(data));
        } else {
            setBindingsError(true);
        }
    };

    // Loaded once on open; only a billing entity change fetches again.
    useEffect(() => {
        loadSystemBindings({ entityId: seed.billingEntityId });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleWorkspaceChange = (value) => {
        if (value === workspaceId) return;
        recordHistory();
        setWorkspaceId(value);
        setBoardIds([]);
        if (!isCallWorkspace) return;
        // Leaving the call workspace drops its call selections.
        setCallTypeId("");
        setCallTypeTouched(false);
        setBillingEntityId("");
        setPortId("");
        setTabs((prev) => applyCallType(prev, ""));
        if (billingEntityId) loadSystemBindings({ entityId: "" });
    };

    const handleCallTypeChange = (value) => {
        setCallTypeTouched(true);
        if (value === callTypeId) return;
        recordHistory();
        setCallTypeId(value);
        setTabs((prev) => applyCallType(prev, value));
    };

    // Billing fields are filled from the billing entity, so re-fetch the bindings.
    const handleBillingEntityChange = (value) => {
        if (value === billingEntityId) return;
        recordHistory();
        setBillingEntityId(value);
        loadSystemBindings({ entityId: value });
    };

    // Writes to the currently active fields scope — the active sub-tab's fields
    // when the active main tab has any, otherwise the main tab's own fields.
    const updateFieldsScope = (updater) => {
        setTabs((prev) => prev.map((t) => {
            if (t.id !== activeTabId) return t;
            if (t.subTabs?.length) {
                return {
                    ...t,
                    subTabs: t.subTabs.map((s) => (s.id === activeSubTabId ? { ...s, fields: updater(s.fields) } : s)),
                };
            }
            return { ...t, fields: updater(t.fields) };
        }));
    };

    const handleSelectTab = (tab) => {
        setActiveTabId(tab.id);
        setActiveSubTabId(tab.subTabs?.[0]?.id ?? null);
    };

    const handleAddTabClick = () => {
        setAddingTab(true);
        setNewTabName("");
    };

    const handleConfirmAddTab = () => {
        const trimmed = newTabName.trim();
        if (!trimmed) {
            setAddingTab(false);
            return;
        }
        recordHistory();
        const tab = { id: makeId("tab"), tabId: null, tabKey: null, name: trimmed, sections: [], fields: [createBlankField()], subTabs: [] };
        setTabs((prev) => [...prev, tab]);
        setActiveTabId(tab.id);
        setActiveSubTabId(null);
        setAddingTab(false);
        setNewTabName("");
    };

    const handleCancelAddTab = () => {
        setAddingTab(false);
        setNewTabName("");
    };

    const handleStartRenameTab = (tab) => {
        setEditingTabId(tab.id);
        setEditingTabName(tab.name);
    };

    const handleConfirmRenameTab = () => {
        const trimmed = editingTabName.trim();
        const currentName = tabs.find((t) => t.id === editingTabId)?.name;
        if (trimmed && trimmed !== currentName) {
            recordHistory();
            setTabs((prev) => prev.map((t) => (t.id === editingTabId ? { ...t, name: trimmed } : t)));
        }
        setEditingTabId(null);
        setEditingTabName("");
    };

    const handleToggleTab = (tabId) => {
        recordHistory();
        setTabs((prev) => prev.map((t) => {
            if (t.id !== tabId) return t;
            const isEnabled = t.isEnabled === false;
            // Subtabs follow the main tab, so the two never disagree.
            return { ...t, isEnabled, subTabs: (t.subTabs ?? []).map((s) => ({ ...s, isEnabled })) };
        }));
    };

    const handleTabDragEnd = () => {
        setDragTabId(null);
        setDragOverTabId(null);
    };

    // The first tab is the template's default and stays pinned at index 0 —
    // it can't be dragged, and nothing can be dropped in front of it.
    const handleTabDrop = (targetTabId) => {
        const from = tabs.findIndex((t) => t.id === dragTabId);
        const to = tabs.findIndex((t) => t.id === targetTabId);
        if (dragTabId && from !== to && from >= 1 && to >= 1) {
            recordHistory();
            const next = [...tabs];
            const [moved] = next.splice(from, 1);
            next.splice(to, 0, moved);
            setTabs(next);
        }
        handleTabDragEnd();
    };

    const handleAddSubTabClick = () => {
        setAddingSubTab(true);
        setNewSubTabName("");
    };

    const handleConfirmAddSubTab = () => {
        const trimmed = newSubTabName.trim();
        if (!trimmed) {
            setAddingSubTab(false);
            return;
        }
        recordHistory();
        const sub = { id: makeId("subtab"), tabId: null, tabKey: null, name: trimmed, sections: [], fields: [createBlankField()], subTabs: [] };
        setTabs((prev) => prev.map((t) => (
            t.id === activeTabId ? { ...t, subTabs: [...(t.subTabs ?? []), sub] } : t
        )));
        setActiveSubTabId(sub.id);
        setAddingSubTab(false);
        setNewSubTabName("");
    };

    const handleCancelAddSubTab = () => {
        setAddingSubTab(false);
        setNewSubTabName("");
    };

    const handleStartRenameSubTab = (sub) => {
        setEditingSubTabId(sub.id);
        setEditingSubTabName(sub.name);
    };

    const handleConfirmRenameSubTab = () => {
        const trimmed = editingSubTabName.trim();
        const currentName = activeTab?.subTabs?.find((s) => s.id === editingSubTabId)?.name;
        if (trimmed && trimmed !== currentName) {
            recordHistory();
            setTabs((prev) => prev.map((t) => (
                t.id === activeTabId
                    ? { ...t, subTabs: t.subTabs.map((s) => (s.id === editingSubTabId ? { ...s, name: trimmed } : s)) }
                    : t
            )));
        }
        setEditingSubTabId(null);
        setEditingSubTabName("");
    };

    const handleToggleSubTab = (subTabId) => {
        recordHistory();
        setTabs((prev) => prev.map((t) => {
            if (t.id !== activeTabId) return t;
            const subTabs = t.subTabs.map((s) => (s.id === subTabId ? { ...s, isEnabled: s.isEnabled === false } : s));
            // The main tab follows: off once no subtab is on, on again when one is turned on.
            const turnedOn = subTabs.some((s) => s.id === subTabId && s.isEnabled);
            const isEnabled = subTabs.some((s) => s.isEnabled !== false) && (turnedOn || t.isEnabled !== false);
            return { ...t, isEnabled, subTabs };
        }));
    };

    // Lookup fields already in the active tab/subtab aren't offered again.
    const lookupFieldOptions = (() => {
        const usedIds = new Set(activeFields.map((f) => f.customFieldId).filter((id) => id !== null && id !== undefined).map(String));
        const usedKeys = new Set(activeFields.flatMap((f) => [f.fieldKey, f.systemBindingKey]).filter(Boolean));
        return (customFieldLookup ?? [])
            .filter((lf) => !usedIds.has(String(lf.custom_field_id)) && !usedKeys.has(lf.field_key))
            .map((lf) => ({ value: String(lf.custom_field_id), label: lf.field_label ?? lf.field_key ?? "" }));
    })();

    const handleAddField = () => setPickingField(true);

    // Refetched each time the picker opens, and when the boards change while it is open.
    const boardKey = boardIds.join(",");
    useEffect(() => {
        if (pickingField && boardKey) getCustomFieldsByBoards(boardKey.split(",").map(Number));
    }, [pickingField, boardKey, getCustomFieldsByBoards]);

    const handlePickLookupField = (customFieldId) => {
        const lookup = (customFieldLookup ?? []).find((lf) => String(lf.custom_field_id) === String(customFieldId));
        setPickingField(false);
        if (!lookup) return;
        recordHistory();
        updateFieldsScope((fields) => alignLayoutToOrder([mapLookupField(lookup), ...fields]));
    };

    const handleUpdateField = (fieldId, key, value) => {
        recordHistory(key === "label" ? `label:${fieldId}` : null);
        updateFieldsScope((fields) => fields.map((f, _, all) => {
            // Dependencies link by label, so renaming a parent re-points its dependents.
            if (key === "label" && f.id !== fieldId) {
                const oldLabel = all.find((x) => x.id === fieldId)?.label.trim();
                return oldLabel && f.dependsOnFieldLabel === oldLabel
                    ? { ...f, dependsOnFieldLabel: value.trim() }
                    : f;
            }
            if (f.id !== fieldId) return f;
            const next = { ...f, [key]: value };
            if (key === "type" && optionsFieldTypes.has(value) && (!next.options || next.options.length === 0)) {
                next.options = ["Option 1"];
                next.optionIds = [null];
            }
            if (key === "type" && optionsSourceTypes.has(value) && !next.optionsSource) {
                next.optionsSource = "manual";
            }
            return next;
        }));
    };

    const handleSetOptionsSource = (fieldId, source) => {
        recordHistory();
        updateFieldsScope((fields) => fields.map((f) => (
            f.id === fieldId ? { ...f, optionsSource: source } : f
        )));
    };

    const handleSetMasterModule = (fieldId, masterModule) => {
        recordHistory();
        updateFieldsScope((fields) => fields.map((f) => (
            f.id === fieldId ? { ...f, masterModule } : f
        )));
    };

    const handleRequestDeleteField = (fieldId) => {
        setDeleteFieldRequest({ tabId: activeTabId, subTabId: hasSubTabs ? activeSubTab?.id : null, fieldId });
    };

    const handleConfirmDeleteField = () => {
        if (!deleteFieldRequest) return;
        recordHistory();
        // Drops the field; a deleted system-bound field's key is remembered on
        // its tab so the next system_bindings sync doesn't add it back.
        const removeFrom = (scope) => {
            const target = (scope.fields ?? []).find((f) => f.id === deleteFieldRequest.fieldId);
            return {
                ...scope,
                fields: (scope.fields ?? []).filter((f) => f.id !== deleteFieldRequest.fieldId),
                removedBindingKeys: target?.systemBindingKey
                    ? [...new Set([...(scope.removedBindingKeys ?? []), target.systemBindingKey])]
                    : scope.removedBindingKeys,
            };
        };
        setTabs((prev) => prev.map((t) => {
            if (t.id !== deleteFieldRequest.tabId) return t;
            if (deleteFieldRequest.subTabId) {
                return {
                    ...t,
                    subTabs: t.subTabs.map((s) => (s.id === deleteFieldRequest.subTabId ? removeFrom(s) : s)),
                };
            }
            return removeFrom(t);
        }));
        setDeleteFieldRequest(null);
    };

    const handleAddOption = (fieldId) => {
        recordHistory();
        updateFieldsScope((fields) => fields.map((f) => (
            f.id === fieldId ? {
                ...f,
                options: [...(f.options ?? []), `Option ${(f.options?.length ?? 0) + 1}`],
                optionIds: [...(f.optionIds ?? []), null],
            } : f
        )));
    };

    const handleUpdateOption = (fieldId, idx, value) => {
        recordHistory(`option:${fieldId}:${idx}`);
        updateFieldsScope((fields) => fields.map((f) => {
            if (f.id !== fieldId) return f;
            const nextOptions = [...(f.options ?? [])];
            nextOptions[idx] = value;
            return { ...f, options: nextOptions };
        }));
    };

    const handleRemoveOption = (fieldId, idx) => {
        recordHistory();
        updateFieldsScope((fields) => fields.map((f) => (
            f.id === fieldId ? {
                ...f,
                options: (f.options ?? []).filter((_, i) => i !== idx),
                optionIds: (f.optionIds ?? []).filter((_, i) => i !== idx),
            } : f
        )));
    };

    const handleDragStart = (index) => setDragIndex(index);
    const handleDragOver = (index) => setDragOverIndex(index);
    // Native HTML5 drag doesn't auto-scroll inner overflow containers, so nudge
    // the scroll area when a dragged field nears its top/bottom edge.
    const handleScrollAreaDragOver = (e) => {
        if (dragIndex === null) return;
        const area = e.currentTarget;
        const { top, bottom } = area.getBoundingClientRect();
        const edge = 60;
        if (e.clientY > bottom - edge) area.scrollTop += 12;
        else if (e.clientY < top + edge) area.scrollTop -= 12;
    };
    const handleDragEnd = () => {
        setDragIndex(null);
        setDragOverIndex(null);
        setDragOverCell(null);
    };
    // Preview-grid drop: moves the dragged field into the cell, swapping with
    // whatever field already sits there. Every field's resolved cell is written
    // back so auto-placed fields keep their spot from here on.
    const handleDropOnCell = (row, col) => {
        if (dragIndex === null) return;
        recordHistory();
        updateFieldsScope((fields) => {
            const layout = resolveFieldLayout(fields);
            const targetIndex = layout.findIndex((c) => c.row === row && c.col === col);
            return sortFieldsByLayout(fields.map((f, i) => {
                let cell = layout[i];
                if (i === dragIndex) cell = { row, col };
                else if (i === targetIndex) cell = layout[dragIndex];
                return { ...f, gridRow: cell.row, gridCol: cell.col };
            }));
        });
        handleDragEnd();
    };
    // Email-tab preview drop: fields sit in a single stacked column, so moving
    // one re-numbers every field into column 1 in the new order.
    const handleDropInColumn = (targetIndex) => {
        if (dragIndex === null) return;
        recordHistory();
        updateFieldsScope((fields) => {
            const order = getReadingOrder(fields).filter((i) => i !== dragIndex);
            const targetPos = targetIndex === null ? order.length : order.indexOf(targetIndex);
            order.splice(targetPos === -1 ? order.length : targetPos, 0, dragIndex);
            return order.map((fieldIndex, pos) => ({ ...fields[fieldIndex], gridRow: pos + 1, gridCol: 1 }));
        });
        handleDragEnd();
    };
    const handleDrop = (dropIndex) => {
        if (dragIndex === null || dragIndex === dropIndex) {
            handleDragEnd();
            return;
        }
        recordHistory();
        updateFieldsScope((fields) => {
            const next = [...fields];
            const [moved] = next.splice(dragIndex, 1);
            next.splice(dropIndex, 0, moved);
            return alignLayoutToOrder(next);
        });
        handleDragEnd();
    };

    const isNameInvalid = nameTouched && !templateName.trim();
    const isCallTypeInvalid = callTypeTouched && !callTypeId;
    const canAddTab = isCallWorkspace ? Boolean(callTypeId) : Boolean(workspaceId);
    const canSave = Boolean(workspaceId) && boardIds.length > 0 && Boolean(templateName.trim())
        && (!isCallWorkspace || Boolean(callTypeId));

    const buildFieldPayload = (field, index) => {
        const systemBindingKey = field.systemBindingKey || null;
        const payload = {
            field_type_id: resolveFieldTypeId(field.type),
            field_label: field.label.trim(),
            is_required: field.required ? 1 : 0,
            display_order: index + 1,
        };
        if (systemBindingKey) {
            payload.is_system = 1;
            // The API renamed system_binding_key to field_key; send both until every endpoint has switched.
            payload.system_binding_key = systemBindingKey;
            payload.field_key = systemBindingKey;
        }
        if (field.fieldId) payload.field_id = Number(field.fieldId);
        // A checkbox with no options is a legacy single checkbox — saved without options.
        const isLegacyCheckbox = field.type === CHECKBOX_TYPE_KEY && !field.options?.length;
        if (field.type === timeObjectTypeKey) {
            if (field.optionsSource === "master" && field.timeObjectId) {
                payload.option_source = "master";
                payload.master_key = TIME_OBJECT_MASTER_KEY;
                payload.time_object_id = Number(field.timeObjectId);
            }
        } else if (optionsFieldTypes.has(field.type) && !isLegacyCheckbox) {
            payload.option_source = optionsSourceTypes.has(field.type) && isMasterBackedSource(field.optionsSource) ? "master" : "static";
            if (payload.option_source === "master") {
                payload.master_key = field.masterModule;
                if (field.optionsSource === "dependency" && field.dependsOnFieldLabel) {
                    payload.depends_on_field_label = field.dependsOnFieldLabel;
                }
            } else {
                payload.options = (field.options ?? []).map((opt, i) => {
                    const optionPayload = {
                        option_label: opt,
                        option_value: opt.trim().toLowerCase().replace(/\s+/g, "_"),
                        display_order: i + 1,
                    };
                    const optionId = field.optionIds?.[i];
                    if (optionId) optionPayload.option_id = Number(optionId);
                    return optionPayload;
                });
            }
        }
        return payload;
    };

    // Grid scopes send each field's resolved cell. Single-column scopes (Operation subtabs)
    // send their reading order as rows 1..n in column 1, matching the stacked preview —
    // whether or not a field was ever dragged.
    const buildFieldsPayload = (allFields, { singleColumn = false } = {}) => {
        // Add Tab seeds an untouched blank field; the backend rejects it (no label, type or custom field).
        const fields = allFields.filter((f) => f.label.trim() || f.fieldId || f.customFieldId || f.systemBindingKey);
        if (singleColumn) {
            const rowByIndex = new Map(getReadingOrder(fields).map((fieldIndex, pos) => [fieldIndex, pos + 1]));
            return fields.map((field, index) => ({
                ...buildFieldPayload(field, index),
                row_no: rowByIndex.get(index),
                col_no: 1,
            }));
        }
        const layout = resolveFieldLayout(fields);
        return fields.map((field, index) => ({
            ...buildFieldPayload(field, index),
            row_no: layout[index].row,
            col_no: layout[index].col,
        }));
    };

    const buildTabPayload = (tab, tabIndex) => {
        const hasEmailPreview = Boolean(getEmailPreviewSubject(tab.name)) && !hiddenEmailPreviewIds.has(tab.id);
        const payload = {
            tab_label: tab.name,
            is_system: tab.tabKey ? 1 : 0,
            email_preview: hasEmailPreview ? 1 : 0,
            is_enabled: tab.isEnabled === false ? 0 : 1,
            display_order: tabIndex + 1,
            // Section tabs (e.g. Export Approval) keep their system sections on
            // their own save API — only the custom fields added here are sent.
            // Email-preview tabs (e.g. Appointment Details) stack their fields in
            // one column beside the preview, so they save as column 1 like Operation.
            fields: tab.subTabs?.length
                ? []
                : buildFieldsPayload(tab.fields, { singleColumn: isOperationTab(tab) || hasEmailPreview }),
        };
        if (tab.tabKey) payload.tab_key = tab.tabKey;
        if (tab.tabId) payload.tab_id = Number(tab.tabId);
        if (tab.subTabs?.length) {
            payload.subtabs = tab.subTabs.map((sub, subIndex) => {
                const subHasEmailPreview = Boolean(getEmailPreviewSubject(tab.name, sub.name)) && !hiddenEmailPreviewIds.has(sub.id);
                const subPayload = {
                    tab_label: sub.name,
                    is_system: sub.tabKey ? 1 : 0,
                    email_preview: subHasEmailPreview ? 1 : 0,
                    is_enabled: sub.isEnabled === false ? 0 : 1,
                    display_order: subIndex + 1,
                    fields: buildFieldsPayload(sub.fields, { singleColumn: isOperationTab(tab) || subHasEmailPreview }),
                };
                if (sub.tabKey) subPayload.tab_key = sub.tabKey;
                if (sub.tabId) subPayload.tab_id = Number(sub.tabId);
                return subPayload;
            });
        }
        return payload;
    };

    const handleSave = () => {
        setNameTouched(true);
        setCallTypeTouched(true);
        if (!canSave) return;

        const payload = {
            workspace_id: Number(workspaceId),
            board_ids: boardIds.map(Number),
            template_name: templateName.trim(),
            tabs: tabs.map(buildTabPayload),
        };
        if (isCallWorkspace) {
            payload.call_type_id = Number(callTypeId);
            if (billingEntityId) payload.billing_entity_id = Number(billingEntityId);
            if (portId) payload.port_id = Number(portId);
        }
        if (templateId) payload.template_id = Number(templateId);

        saveCardTemplate({ payload, cb: onSaved ?? onClose });
    };

    // Single stacked column (email-preview scopes and Operation subtabs). Dropping a field
    // re-numbers every field into column 1 in the new order.
    const renderSingleColumnFields = () => (
        <>
            {getReadingOrder(previewFields).map((index) => {
                const field = previewFields[index];
                const isOver = dragOverCell === field.id && dragIndex !== index;
                return (
                    <div
                        key={field.id}
                        className={`ctm-preview-drag-item ${dragIndex === index ? "is-dragging" : ""} ${isOver ? "is-drag-over" : ""}`}
                        draggable
                        title="Drag to reposition"
                        onDragStart={() => handleDragStart(index)}
                        onDragEnd={handleDragEnd}
                        onDragOver={(e) => { e.preventDefault(); setDragOverCell(field.id); }}
                        onDrop={(e) => { e.preventDefault(); handleDropInColumn(index); }}
                    >
                        <TemplateFieldPreview field={field} />
                        {isFieldRemovable(field) && (
                            <PreviewCloseButton label="Delete field" onClick={() => handleRequestDeleteField(field.id)} />
                        )}
                    </div>
                );
            })}
            {dragIndex !== null && (
                <div
                    className={`ctm-preview-empty-cell is-drop-target ${dragOverCell === "email-column-end" ? "is-drag-over" : ""}`}
                    onDragOver={(e) => { e.preventDefault(); setDragOverCell("email-column-end"); }}
                    onDrop={(e) => { e.preventDefault(); handleDropInColumn(null); }}
                />
            )}
        </>
    );

    // Custom-field grid of the live preview. Shares dragIndex with the left
    // field list, so a field can be dragged from either side onto any cell.
    const renderCustomFieldGrid = () => (
        <div className="ct-preview-custom-fields-grid">
            {buildFieldGrid(previewFields, dragIndex !== null ? 1 : 0).map(({ row, col, key, index }) => {
                const dropProps = {
                    onDragOver: (e) => { e.preventDefault(); setDragOverCell(key); },
                    onDrop: (e) => { e.preventDefault(); handleDropOnCell(row, col); },
                };
                const isOver = dragOverCell === key && dragIndex !== index;
                if (index === null) {
                    return (
                        <div
                            key={key}
                            className={`ctm-preview-empty-cell ${dragIndex !== null ? "is-drop-target" : ""} ${isOver ? "is-drag-over" : ""}`}
                            {...dropProps}
                        />
                    );
                }
                const field = previewFields[index];
                return (
                    <div
                        key={field.id}
                        className={`ctm-preview-drag-item ${dragIndex === index ? "is-dragging" : ""} ${isOver ? "is-drag-over" : ""}`}
                        draggable
                        title="Drag to reposition"
                        onDragStart={() => handleDragStart(index)}
                        onDragEnd={handleDragEnd}
                        {...dropProps}
                    >
                        <TemplateFieldPreview field={field} />
                        {isFieldRemovable(field) && (
                            <PreviewCloseButton label="Delete field" onClick={() => handleRequestDeleteField(field.id)} />
                        )}
                    </div>
                );
            })}
        </div>
    );

    return (
        <>
            <div className="ct-split-body ctm-builder-split">
            <div className="ct-split-left">
            <div className="ct-split-scroll-area" onDragOver={handleScrollAreaDragOver}>
            <div className="ctm-body">
                        <div className="ctm-top-grid">
                            <div className="cf-field">
                                <label>
                                    Workspace <span className="text-danger">*</span>
                                </label>
                                <SearchableSelect
                                    value={workspaceId}
                                    onChange={(e) => handleWorkspaceChange(String(e.target.value ?? ""))}
                                    options={workspaceOptions}
                                    placeholder={workspacesLoading ? "Loading..." : "Select workspace"}
                                    disabled={workspacesLoading}
                                    className="ctm-billing-select"
                                    menuPortalTarget={document.body}
                                    menuPlacement="auto"
                                />
                            </div>
                            <div className="cf-field">
                                <label>
                                    Boards <span className="text-danger">*</span>
                                </label>
                                <SearchableSelect
                                    isMulti
                                    value={boardIds}
                                    onChange={(e) => { recordHistory(); setBoardIds((e.target.value ?? []).map(String)); }}
                                    options={boardOptions}
                                    placeholder={"Select boards"}
                                    disabled={!workspaceId || workspacesLoading}
                                    className="ctm-billing-select"
                                    menuPortalTarget={document.body}
                                    menuPlacement="auto"
                                />
                            </div>
                            <div className="cf-field">
                                <label>
                                    Template Name <span className="text-danger">*</span>
                                </label>
                                <div className="cf-input">
                                    <input
                                        type="text"
                                        placeholder="Enter template name"
                                        value={templateName}
                                        onChange={(e) => { recordHistory("templateName"); setTemplateName(e.target.value); }}
                                        onBlur={() => setNameTouched(true)}
                                    />
                                </div>
                                {isNameInvalid && <span className="cf-field-error">Template name is required</span>}
                            </div>
                            {isCallWorkspace && (
                                <div className="cf-field">
                                    <label>
                                        Call Type <span className="text-danger">*</span>
                                    </label>
                                    <SearchableSelect
                                        value={callTypeId}
                                        onChange={(e) => handleCallTypeChange(e.target.value)}
                                        options={callTypeOptions}
                                        placeholder={callTypesLoading ? "Loading..." : "Select call type"}
                                        hasError={isCallTypeInvalid}
                                        disabled={callTypesLoading}
                                        className="ctm-billing-select"
                                        menuPortalTarget={document.body}
                                        menuPlacement="auto"
                                    />
                                    {isCallTypeInvalid && <span className="cf-field-error">Call type is required</span>}
                                </div>
                            )}
                            {isCallWorkspace && (
                                <>
                                    <div className="cf-field">
                                        <label>Billing Entity</label>
                                        <SearchableSelect
                                            value={billingEntityId}
                                            onChange={(e) => handleBillingEntityChange(e.target.value)}
                                            options={billingEntityOptions}
                                            placeholder={billingEntitiesLoading ? "Loading..." : "Select billing entity"}
                                            disabled={billingEntitiesLoading}
                                            className="ctm-billing-select"
                                            menuPortalTarget={document.body}
                                            menuPlacement="auto"
                                        />
                                    </div>

                                    <div className="cf-field">
                                        <label>Port</label>
                                        <SearchableSelect
                                            value={portId}
                                            onChange={(e) => {
                                                if (e.target.value === portId) return;
                                                recordHistory();
                                                setPortId(e.target.value);
                                            }}
                                            options={portOptions}
                                            placeholder={portsLoading ? "Loading..." : "Select port"}
                                            disabled={portsLoading}
                                            className="ctm-billing-select"
                                            menuPortalTarget={document.body}
                                            menuPlacement="auto"
                                        />
                                    </div>
                                </>
                            )}
                        </div>

                        {!tabs.length && !addingTab ? (
                            <div className="ctm-fields-empty">
                                <p>
                                    {isLoadingBindings
                                        ? "Loading template structure..."
                                        : bindingsError
                                            ? "Couldn't load the template structure."
                                            : !canAddTab
                                                ? (isCallWorkspace ? "Select a call type to start building." : "Select a workspace to start building.")
                                                : "No tabs yet."}
                                </p>
                                {!isLoadingBindings && (bindingsError || canAddTab) && (
                                    bindingsError ? (
                                        <button type="button" className="ctm-add-tab-btn" onClick={() => loadSystemBindings()}>
                                            <FiRotateCcw size={13} /> Retry
                                        </button>
                                    ) : (
                                        <button type="button" className="ctm-add-tab-btn" onClick={handleAddTabClick}>
                                            <FiPlus size={13} /> Add Tab
                                        </button>
                                    )
                                )}
                            </div>
                        ) : (
                        <>
                        <div className="ctm-fields-header">
                            <p className="ctm-section-title" style={{ margin: 0 }}>Template Structure</p>
                            {!addingTab && (
                                <button type="button" className="ctm-add-tab-btn" onClick={handleAddTabClick}>
                                    <FiPlus size={13} /> Add Tab
                                </button>
                            )}
                        </div>

                        <div className="ctm-tabs-row ctm-tabs-row--stacked">
                            {tabs.map((tab) => (
                                editingTabId === tab.id ? (
                                    <InlineNameInput
                                        key={tab.id}
                                        value={editingTabName}
                                        onChange={setEditingTabName}
                                        onConfirm={handleConfirmRenameTab}
                                        onCancel={() => setEditingTabId(null)}
                                        confirmLabel="Confirm rename"
                                        cancelLabel="Cancel rename"
                                    />
                                ) : (
                                    <div
                                        key={tab.id}
                                        className={`ctm-tab-pill ${activeTabId === tab.id ? "is-active" : ""} ${tab.isEnabled === false ? "is-disabled" : ""}`}
                                        onClick={() => handleSelectTab(tab)}
                                    >
                                        <span className="ctm-tab-pill-name">{tab.name}</span>
                                        <button
                                            type="button"
                                            className="ctm-tab-icon-btn"
                                            aria-label="Rename tab"
                                            onClick={(e) => { e.stopPropagation(); handleStartRenameTab(tab); }}
                                        >
                                            <FiEdit2 size={12} />
                                        </button>
                                        <TabToggle tab={tab} onToggle={() => handleToggleTab(tab.id)} />
                                    </div>
                                )
                            ))}

                            {addingTab && (
                                <InlineNameInput
                                    placeholder="Tab name"
                                    value={newTabName}
                                    onChange={setNewTabName}
                                    onConfirm={handleConfirmAddTab}
                                    onCancel={handleCancelAddTab}
                                    confirmLabel="Confirm add tab"
                                    cancelLabel="Cancel add tab"
                                />
                            )}
                        </div>

                        {activeTab && (hasSubTabs ? (
                            <>
                            <div className="ctm-fields-header ctm-subtabs-header">
                                <p className="ctm-section-title" style={{ margin: 0 }}>Subtabs</p>
                                {!addingSubTab && (
                                    <button type="button" className="ctm-add-subtab-btn" onClick={handleAddSubTabClick}>
                                        <FiPlus size={12} /> Add Subtab
                                    </button>
                                )}
                            </div>
                            <div className="ctm-subtabs-row ctm-subtabs-row--stacked">
                                {activeTab.subTabs.map((sub) => (
                                    editingSubTabId === sub.id ? (
                                        <InlineNameInput
                                            key={sub.id}
                                            value={editingSubTabName}
                                            onChange={setEditingSubTabName}
                                            onConfirm={handleConfirmRenameSubTab}
                                            onCancel={() => setEditingSubTabId(null)}
                                            confirmLabel="Confirm rename"
                                            cancelLabel="Cancel rename"
                                        />
                                    ) : (
                                        <div
                                            key={sub.id}
                                            className={`ctm-subtab-pill ${activeSubTabId === sub.id ? "is-active" : ""} ${sub.isEnabled === false ? "is-disabled" : ""}`}
                                            onClick={() => setActiveSubTabId(sub.id)}
                                        >
                                            <span className="ctm-tab-pill-name">{sub.name}</span>
                                            <button
                                                type="button"
                                                className="ctm-tab-icon-btn"
                                                aria-label="Rename subtab"
                                                onClick={(e) => { e.stopPropagation(); handleStartRenameSubTab(sub); }}
                                            >
                                                <FiEdit2 size={11} />
                                            </button>
                                            <TabToggle tab={sub} onToggle={() => handleToggleSubTab(sub.id)} />
                                        </div>
                                    )
                                ))}

                                {addingSubTab && (
                                    <InlineNameInput
                                        placeholder="Subtab name"
                                        value={newSubTabName}
                                        onChange={setNewSubTabName}
                                        onConfirm={handleConfirmAddSubTab}
                                        onCancel={handleCancelAddSubTab}
                                        confirmLabel="Confirm add subtab"
                                        cancelLabel="Cancel add subtab"
                                    />
                                )}
                            </div>
                            </>
                        ) : addingSubTab ? (
                            <InlineNameInput
                                className="ctm-add-subtab-inline-standalone"
                                placeholder="Subtab name"
                                value={newSubTabName}
                                onChange={setNewSubTabName}
                                onConfirm={handleConfirmAddSubTab}
                                onCancel={handleCancelAddSubTab}
                                confirmLabel="Confirm add subtab"
                                cancelLabel="Cancel add subtab"
                            />
                        ) : isSectionScope ? null : (
                            <button type="button" className="ctm-add-subtab-link" onClick={handleAddSubTabClick}>
                                <FiPlus size={12} /> Add Subtab
                            </button>
                        ))}

                        {activeTab && isSectionScope && (
                            <TemplateSectionsSummary sections={activeSections} />
                        )}

                        {activeTab && (
                        <>
                        <div className="ctm-fields-header">
                            <p className="ctm-section-title" style={{ margin: 0 }}>{isSectionScope ? "Custom Fields" : "Fields"}</p>
                            {activeFields.length > 0 && !pickingField && (
                                <button type="button" className="ctm-add-field-btn ctm-add-field-btn--sm" onClick={handleAddField} aria-label="Add field" title="Add field">
                                    <FiPlus size={14} />
                                </button>
                            )}
                        </div>

                        {pickingField && (
                            <div className="ctm-field-picker-wrap">
                            <p className="ctm-field-options-label">Add from Custom Fields</p>
                            <p className="ctm-field-control-hint">Pick a field from the custom field library to add it to this tab.</p>
                            <div className="ctm-field-picker">
                                <SearchableSelect
                                    className="ctm-field-picker-select"
                                    value=""
                                    onChange={(e) => handlePickLookupField(e.target.value)}
                                    options={lookupFieldOptions}
                                    placeholder={!boardKey ? "Select boards first" : isLoadingCustomFieldLookup ? "Loading custom fields..." : "Select a custom field"}
                                    searchPlaceholder="Search custom fields..."
                                    noResultsText="No custom field found"
                                    disabled={!boardKey || isLoadingCustomFieldLookup || customFieldLookup === null}
                                    menuPortalTarget={document.body}
                                    menuPlacement="auto"
                                />
                                <button type="button" className="ctm-tab-icon-btn" onClick={() => setPickingField(false)} aria-label="Cancel adding field" title="Cancel">
                                    <FiX size={14} />
                                </button>
                            </div>
                            </div>
                        )}

                        {activeFields.length === 0 && !pickingField && (
                            <div className="ctm-fields-empty">
                                <p>
                                    {isSectionScope
                                        ? "No custom fields yet. Add fields to capture information beyond the system sections."
                                        : "No fields added yet. Add fields to capture the required information."}
                                </p>
                                <button type="button" className="ctm-add-field-btn" onClick={handleAddField} aria-label="Add field" title="Add field">
                                    <FiPlus size={16} />
                                </button>
                            </div>
                        )}

                        {activeFields.length > 0 && (
                            <div className="ctm-fields-list">
                                {activeFields.map((field, index) => (
                                    <FieldCard
                                        key={field.id}
                                        field={field}
                                        index={index}
                                        fieldTypeOptions={fieldTypeOptions}
                                        fieldTypesLoading={isLoadingFieldTypes}
                                        masterModuleOptions={masterModuleOptions}
                                        masterModulesLoading={isLoadingMasterLookups}
                                        dropdownFieldLabels={dropdownFieldLabels}
                                        timeObjectOptions={timeObjectOptions}
                                        optionsFieldTypes={optionsFieldTypes}
                                        optionsSourceTypes={optionsSourceTypes}
                                        timeObjectTypeKey={timeObjectTypeKey}
                                        isDragging={dragIndex === index}
                                        isDragOver={dragOverIndex === index && dragIndex !== index}
                                        onDragStart={handleDragStart}
                                        onDragOver={handleDragOver}
                                        onDrop={handleDrop}
                                        onDragEnd={handleDragEnd}
                                        onUpdate={handleUpdateField}
                                        onRequestDelete={handleRequestDeleteField}
                                        onAddOption={handleAddOption}
                                        onUpdateOption={handleUpdateOption}
                                        onRemoveOption={handleRemoveOption}
                                        onSetOptionsSource={handleSetOptionsSource}
                                        onSetMasterModule={handleSetMasterModule}
                                    />
                                ))}
                            </div>
                        )}
                        </>
                        )}
                        </>
                        )}
                    </div>
                    </div>
                    </div>

                    {/* Live preview — reuses the real kanban card's own shell
                        (cardform-topbar/tabs, operation-wrapper/left/right) so the
                        template previews pixel-identical to the actual card. */}
                    <div className="ct-split-right">
                        {!activeTab ? (
                            isLoadingBindings ? (
                                <TemplatePreviewSkeleton />
                            ) : (
                                <PreviewPlaceholder
                                    needsCallType={isCallWorkspace}
                                    hasBoards={boardIds.length > 0}
                                    hasCallType={Boolean(callTypeId)}
                                    hasName={Boolean(templateName.trim())}
                                    bindingsError={bindingsError}
                                    onRetry={() => loadSystemBindings()}
                                />
                            )
                        ) : (
                        <div className="ct-preview-modal">
                            <div className="cardform-topbar ct-preview-topbar ctm-preview-topbar">
                                <span className={`cardform-title ${templateName.trim() ? "" : "ctm-preview-title-placeholder"}`}>
                                    {templateName.trim() || "Untitled template"}
                                </span>
                            </div>

                            <div className="cardform-tabs">
                                {tabs.map((tab, idx) => {
                                    if (tab.isEnabled === false) return null;
                                    const isReorderable = idx > 0;
                                    const tabDragClass = [
                                        isReorderable && "ctm-preview-tab-draggable",
                                        dragTabId === tab.id && "is-dragging",
                                        dragOverTabId === tab.id && dragTabId !== tab.id && "is-drag-over",
                                    ].filter(Boolean).join(" ");
                                    return (
                                    <span
                                        key={tab.id}
                                        className={`ctm-preview-closable ${tabDragClass}`}
                                        draggable={isReorderable}
                                        onDragStart={isReorderable ? (e) => {
                                            e.dataTransfer.effectAllowed = "move";
                                            e.dataTransfer.setData("text/plain", tab.id);
                                            setDragTabId(tab.id);
                                        } : undefined}
                                        onDragOver={(e) => {
                                            if (!dragTabId || !isReorderable) return;
                                            e.preventDefault();
                                            setDragOverTabId(tab.id);
                                        }}
                                        onDrop={(e) => { e.preventDefault(); handleTabDrop(tab.id); }}
                                        onDragEnd={handleTabDragEnd}
                                    >
                                        <button
                                            type="button"
                                            className={`tab ${tab.id === activeTabId ? "active" : ""}`}
                                            onClick={() => handleSelectTab(tab)}
                                        >
                                            {tab.name}
                                        </button>
                                    </span>
                                    );
                                })}
                            </div>

                            <div className="operation-wrapper">
                                <div className="operation-content-container">
                                    {hasSubTabs && activeTab.isEnabled !== false && (
                                        <div className="operation-left">
                                            {activeTab.subTabs.filter((sub) => sub.isEnabled !== false).map((sub) => (
                                                <div key={sub.id} className="ctm-preview-closable ctm-preview-closable--block">
                                                    <button
                                                        type="button"
                                                        className={`op-tab ${sub.id === activeSubTabId ? "active" : ""}`}
                                                        onClick={() => setActiveSubTabId(sub.id)}
                                                    >
                                                        {sub.name}
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    <div className={`operation-right${featurePreviewKind ? " operation-right--feature-preview" : ""}`}>
                                        {isEmailPreviewRemoved && !featurePreviewKind && !isSectionScope && !isScopeDisabled && (
                                            <button type="button" className="ctm-add-tab-btn ctm-add-email-preview-btn" onClick={handleAddEmailPreview}>
                                                + Add Email Preview
                                            </button>
                                        )}
                                        {isScopeDisabled ? (
                                            <p className="ct-summary-no-fields">This tab is turned off. Turn it on to preview it.</p>
                                        ) : featurePreviewKind ? (
                                            <TemplateFeaturePreview kind={featurePreviewKind} />
                                        ) : isSectionScope ? (
                                            <div className="ctm-sys-scope">
                                                <TemplateSectionsPreview sections={activeSections} />
                                                {previewFields.length > 0 && (
                                                    <section className="ctm-sys-section ctm-sys-section--depth-0 ctm-sys-custom-section">
                                                        <header className="ctm-sys-section-head">
                                                            <h4 className="ctm-sys-section-title">Custom Fields</h4>
                                                            <p className="ctm-sys-section-desc">Fields added to this template.</p>
                                                        </header>
                                                        {renderCustomFieldGrid()}
                                                    </section>
                                                )}
                                            </div>
                                        ) : emailSubject ? (
                                            <div className="ct-preview-custom-fields-grid ctm-email-split">
                                                <div className="ctm-email-fields">
                                                    {previewFields.length > 0 ? (
                                                        renderSingleColumnFields()
                                                    ) : (
                                                        <p className="ct-summary-no-fields">No fields yet — add fields on the left.</p>
                                                    )}
                                                </div>
                                                <TemplateEmailPreview
                                                    subject={emailSubject}
                                                    onClose={handleRemoveEmailPreview}
                                                />
                                            </div>
                                        ) : previewFields.length > 0 ? (
                                            isSingleColumnScope ? (
                                                <div className="ctm-email-fields">{renderSingleColumnFields()}</div>
                                            ) : (
                                                renderCustomFieldGrid()
                                            )
                                        ) : (
                                            <p className="ct-summary-no-fields">No fields yet — add fields on the left.</p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                        )}
                    </div>
                    </div>

                    <div className="ctm-footer">
                        <span className="ctm-required-note">* Required fields</span>
                        <div className="ctm-footer-actions">
                            <button
                                type="button"
                                className="btn-common ctm-undo-btn"
                                disabled={undoStack.length === 0}
                                onClick={handleUndo}
                                title="Undo last change (Ctrl+Z)"
                            >
                                <FiRotateCcw size={14} /> Undo
                            </button>
                            <button type="button" className="btn-common close" onClick={onClose}>
                                Cancel
                            </button>
                            <button type="button" className="ctm-save-btn" disabled={!canSave || isSaving} onClick={handleSave}>
                                {isSaving ? "Saving..." : (isEditMode ? "Update Template" : "Save Template")}
                            </button>
                        </div>
                    </div>

            {!!deleteFieldRequest && (
                <DeleteConfirmationModal
                    show={!!deleteFieldRequest}
                    onCancel={() => setDeleteFieldRequest(null)}
                    onConfirm={handleConfirmDeleteField}
                    deleteText="Delete this field?"
                    className="ctm-delete-confirm-modal"
                    backdropClassName="ctm-delete-confirm-backdrop"
                />
            )}
        </>
    );
}

export { TemplateBuilderBody, buildTabsFromTemplate };
