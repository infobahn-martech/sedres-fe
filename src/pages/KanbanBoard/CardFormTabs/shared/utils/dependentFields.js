const idOf = (value) => String(value ?? "").trim();

// A master field filtered by another field's value (`depends_on_field_id`), e.g. Truck No. by Driver Name.
export const isDependentField = (field) =>
  field?.option_source === "master" && Boolean(field?.master_key) && idOf(field?.depends_on_field_id) !== "";

// Ids of every field depending on `parentId`, directly or through another dependent field.
export const getDependentFieldIds = (fields, parentId) => {
  const parents = new Set([idOf(parentId)]);
  const ids = [];
  let found = true;
  while (found) {
    found = false;
    (fields || []).forEach((field) => {
      if (!isDependentField(field) || parents.has(idOf(field.field_id))) return;
      if (!parents.has(idOf(field.depends_on_field_id))) return;
      parents.add(idOf(field.field_id));
      ids.push(field.field_id);
      found = true;
    });
  }
  return ids;
};
