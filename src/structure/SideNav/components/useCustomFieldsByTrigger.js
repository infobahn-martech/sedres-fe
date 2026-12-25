import { useEffect } from 'react';
import useBusinessRuleReducer from '../../../store/BusinessRuleReducer';
import { isTaskField } from './businessRuleFieldUtils';

// Shared by every picker that scopes custom fields to a trigger type (card property
// match, refine update criteria, ...) so the trigger_type_id filtering logic lives in
// one place instead of being duplicated per modal.
function useCustomFieldsByTrigger({ show, triggerTypeId, boardId, showDisabled, narrowDisabled = true, search, includeTaskFields = false }) {
  const { customFields, isLoadingCustomFields, getCustomFields, ruleBoardIds } = useBusinessRuleReducer((s) => s);

  // Board dropdown value: '' = the rule's boards (default), 'all' = every board, otherwise one board id.
  const boardIdsParam = boardId === 'all' ? undefined : boardId || ruleBoardIds || undefined;

  // A single effect (instead of a separate "on open" + "on filter change" pair) so
  // toggling the board/disabled/search filters right after opening can't race an
  // in-flight initial fetch and have a stale, unfiltered response win.
  useEffect(() => {
    if (!show) return;
    getCustomFields({ params: { board_ids: boardIdsParam, show_disabled: showDisabled ? 1 : undefined, search: search || undefined, trigger_type_id: triggerTypeId } });
  }, [show, boardIdsParam, showDisabled, search, triggerTypeId]);

  // Some backend responses include a per-field `disabled` flag and return
  // enabled+disabled together for show_disabled=1 (needs narrowing here); others
  // scope the response to disabled-only server-side and never send that flag at all.
  // Only narrow when the flag is actually present, so we don't zero out an already
  // correctly-scoped response.
  const hasDisabledFlag = customFields.some((field) => Object.prototype.hasOwnProperty.call(field, 'disabled'));
  const scopedCustomFields = showDisabled && narrowDisabled && hasDisabledFlag
    ? customFields.filter((field) => Number(field.disabled) === 1)
    : customFields;

  // Task card fields only work as WHEN / AND fields, so other pickers never get them.
  return { customFields: includeTaskFields ? scopedCustomFields : scopedCustomFields.filter((field) => !isTaskField(field)), isLoadingCustomFields, boardIdsParam, ruleBoardIds };
}

export default useCustomFieldsByTrigger;
