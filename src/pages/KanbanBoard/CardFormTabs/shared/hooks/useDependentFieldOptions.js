import { useEffect, useMemo, useRef, useState } from "react";
import useFormTemplateReducer from "@/store/FormTemplateReducer";
import { isDependentField } from "../utils/dependentFields";

/**
 * Options for dependent master fields, keyed by field_id. Empty while the parent has no value
 * (the API is not called, since without filter_value it returns everything) or is still loading.
 * `fields` are raw template fields; `getValue(fieldId)` returns a field's current value.
 */
export default function useDependentFieldOptions(fields, getValue) {
  const getMasterOptions = useFormTemplateReducer((state) => state.getMasterOptions);
  const [optionsByRequest, setOptionsByRequest] = useState({});
  const requestedRef = useRef(new Set());

  const requests = (fields || []).filter(isDependentField).map((field) => {
    const filterValue = String(getValue(field.depends_on_field_id) ?? "").trim();
    return { id: field.field_id, masterKey: field.master_key, filterValue };
  });
  const requestsKey = JSON.stringify(requests);

  useEffect(() => {
    JSON.parse(requestsKey).forEach(({ masterKey, filterValue }) => {
      const key = `${masterKey}|${filterValue}`;
      if (!filterValue || requestedRef.current.has(key)) return;
      requestedRef.current.add(key);
      getMasterOptions(masterKey, filterValue).then((options) => {
        // A failed request is retried the next time this parent value is selected.
        if (!options) requestedRef.current.delete(key);
        else setOptionsByRequest((prev) => ({ ...prev, [key]: options }));
      });
    });
  }, [requestsKey, getMasterOptions]);

  return useMemo(
    () =>
      Object.fromEntries(
        JSON.parse(requestsKey).map(({ id, masterKey, filterValue }) => [
          id,
          (filterValue && optionsByRequest[`${masterKey}|${filterValue}`]) || [],
        ])
      ),
    [requestsKey, optionsByRequest]
  );
}
