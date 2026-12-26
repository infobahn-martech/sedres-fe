import { useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { notify } from "@/components/Toaster";
import useCommonReducer from "@/store/CommonReducer";
import PremiumSelect from "@/components/form/PremiumSelect";
import { CREW_ENTRY_COLUMNS, createEmptyCrewRow, normalizeCrewEntryCell } from "./Husbandry.constants";

// Select columns always hold a default, so only typed (text) cells decide whether a row has data.
const isRowEmpty = (row, columns) =>
  columns.filter((column) => column.type !== "select").every((column) => !String(row[column.key] ?? "").trim());

// A pasted first row whose first cell reads like a "name" header is a copied header row, not crew data.
const isHeaderRow = (cells) => /name/i.test(cells[0] ?? "") && cells.length > 1;

/**
 * Spreadsheet-style crew entry. Rows can be typed or pasted straight from Excel / Google Sheets
 * (tab-separated cells, one crew per line) — the paste fills the grid from the focused cell onward.
 * Rows are controlled by the parent so they survive toggling views. Rows already saved (`_saved`)
 * stay visible but locked; only new rows are submitted, so the same crew is never saved twice.
 */
const CrewEntryGrid = ({ rows, onRowsChange: setRows, onSubmit, onDeleteSaved, onCancel, submitting = false, columns = CREW_ENTRY_COLUMNS }) => {
  const createEmptyRow = () => createEmptyCrewRow(columns);
  const nationalities = useCommonReducer((state) => state.nationalities);
  const nationalitiesLoading = useCommonReducer((state) => state.nationalitiesLoading);
  const fetchAllNationalities = useCommonReducer((state) => state.fetchAllNationalities);
  const [deletingIndex, setDeletingIndex] = useState(null);

  // The list is shared app-wide in the store — only fetch it when nothing is loaded yet.
  useEffect(() => {
    if (!nationalitiesLoading && (!Array.isArray(nationalities) || nationalities.length === 0)) fetchAllNationalities();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchAllNationalities]);

  const nationalityOptions = useMemo(
    () =>
      [...new Set((Array.isArray(nationalities) ? nationalities : []).map((item) => item?.nationality).filter(Boolean))],
    [nationalities]
  );
  const nationalitySelectOptions = useMemo(
    () => nationalityOptions.map((option) => ({ value: option, label: option })),
    [nationalityOptions]
  );

  // Pasted nationality text is matched case-insensitively to an API option; unknown text is kept as typed.
  const normalizeCell = (column, raw) => {
    const value = normalizeCrewEntryCell(column, raw);
    if (column.type !== "nationality" || !value) return value;
    return nationalityOptions.find((option) => option.toLowerCase() === value.toLowerCase()) ?? value;
  };

  const updateCell = (rowIndex, key, value) => {
    setRows((prev) =>
      prev.map((row, index) => (index === rowIndex && !row._saved ? { ...row, [key]: value } : row))
    );
  };

  const handlePaste = (rowIndex, columnIndex) => (e) => {
    const text = e.clipboardData.getData("text");
    if (!/[\t\n]/.test(text)) return;
    e.preventDefault();

    let pastedRows = text
      .replace(/\r/g, "")
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => line.split("\t"));
    if (pastedRows.length > 0 && isHeaderRow(pastedRows[0])) pastedRows = pastedRows.slice(1);
    if (pastedRows.length === 0) return;

    setRows((prev) => {
      const next = [...prev];
      pastedRows.forEach((cells, offset) => {
        let targetIndex = rowIndex + offset;
        if (next[targetIndex]?._saved) targetIndex = next.length; // never overwrite saved crew
        const row = { ...(next[targetIndex] ?? createEmptyRow()) };
        cells.forEach((cell, cellOffset) => {
          const column = columns[columnIndex + cellOffset];
          if (column) row[column.key] = normalizeCell(column, cell);
        });
        next[targetIndex] = row;
      });
      return next;
    });
  };

  const handleAddRow = () => setRows((prev) => [...prev, createEmptyRow()]);

  const dropRow = (target) => {
    setRows((prev) => {
      const next = prev.filter((row) => row !== target);
      return next.some((row) => !row._saved) ? next : [...next, createEmptyRow()];
    });
  };

  // Unsaved rows are just dropped; saved rows are deleted from the backend first (via the parent).
  const handleRemoveRow = async (rowIndex) => {
    const row = rows[rowIndex];
    if (!row) return;
    if (!row._saved) {
      dropRow(row);
      return;
    }
    if (!onDeleteSaved || deletingIndex !== null) return;
    setDeletingIndex(rowIndex);
    try {
      const deleted = await onDeleteSaved(row);
      if (deleted) dropRow(row);
    } finally {
      setDeletingIndex(null);
    }
  };

  const filledRows = rows.filter((row) => !row._saved && !isRowEmpty(row, columns));

  const handleSubmit = async () => {
    if (filledRows.length === 0) {
      notify("Enter at least one crew member.", "error");
      return;
    }
    const missingRequired = columns.filter(
      (column) => column.required && filledRows.some((row) => !String(row[column.key] ?? "").trim())
    );
    if (missingRequired.length > 0) {
      const names = missingRequired.map((column) => column.header).join(" and ");
      notify(`${names} ${missingRequired.length > 1 ? "are" : "is"} required for every row.`, "error");
      return;
    }
    const submittedRows = filledRows;
    const saved = await onSubmit(submittedRows.map((row) => Object.fromEntries(columns.map(({ key }) => [key, row[key]]))));
    if (!saved) return;
    // Keep the saved crew in the grid (locked), drop leftover blank rows, and leave one empty row for more.
    setRows((prev) => [
      ...prev
        .filter((row) => !isRowEmpty(row, columns))
        .map((row) => (submittedRows.includes(row) ? { ...row, _saved: true } : row)),
      createEmptyRow(),
    ]);
  };

  return (
    <div className="husb-crew-grid">
      <div className="husb-crew-grid__scroll">
        <table className="husb-crew-grid__table">
          <thead>
            <tr>
              <th className="husb-crew-grid__index">#</th>
              {columns.map((column) => (
                <th key={column.key} className={`husb-crew-grid__col--${column.key}`}>
                  {column.header}
                  {column.required && <span className="text-danger">*</span>}
                </th>
              ))}
              <th className="husb-crew-grid__action" aria-label="Remove row" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className={row._saved ? "husb-crew-grid__row--saved" : undefined}>
                <td className="husb-crew-grid__index">
                  {row._saved ? (
                    <span className="husb-crew-grid__saved" title="Saved" aria-label={`Row ${rowIndex + 1} saved`}>✓</span>
                  ) : (
                    rowIndex + 1
                  )}
                </td>
                {columns.map((column, columnIndex) => (
                  <td key={column.key}>
                    {column.type === "nationality" ? (
                      <div title={row[column.key] || undefined}>
                        <PremiumSelect
                          className="husb-crew-grid__select"
                          menuClassName="husb-crew-grid__select-menu"
                          value={row[column.key] ?? ""}
                          onChange={(e) => updateCell(rowIndex, column.key, e.target.value)}
                          options={
                            // Keep a pasted value that isn't in the API list visible instead of silently dropping it.
                            row[column.key] && !nationalityOptions.includes(row[column.key])
                              ? [{ value: row[column.key], label: row[column.key] }, ...nationalitySelectOptions]
                              : nationalitySelectOptions
                          }
                          placeholder={nationalitiesLoading ? "Loading..." : column.placeholder}
                          searchPlaceholder="Search..."
                          noResultsText="No nationality found"
                          disabled={submitting || row._saved}
                        />
                      </div>
                    ) : column.type === "select" ? (
                      <select
                        value={row[column.key]}
                        onChange={(e) => updateCell(rowIndex, column.key, e.target.value)}
                        disabled={submitting || row._saved}
                        title={row._saved ? "Saved" : undefined}
                        aria-label={`${column.header} row ${rowIndex + 1}`}
                      >
                        {column.options.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={row[column.key]}
                        placeholder={column.placeholder}
                        onChange={(e) => updateCell(rowIndex, column.key, e.target.value)}
                        onPaste={handlePaste(rowIndex, columnIndex)}
                        disabled={submitting || row._saved}
                        title={row._saved ? "Saved" : undefined}
                        aria-label={`${column.header} row ${rowIndex + 1}`}
                      />
                    )}
                  </td>
                ))}
                <td className="husb-crew-grid__action">
                  <button
                    type="button"
                    className="husb-crew-grid__remove"
                    onClick={() => handleRemoveRow(rowIndex)}
                    disabled={submitting || deletingIndex !== null}
                    title={row._saved ? "Delete crew" : "Remove row"}
                    aria-label={`${row._saved ? "Delete crew" : "Remove row"} ${rowIndex + 1}`}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 6h18" />
                      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="husb-crew-grid__footer">
        <span className="husb-crew-grid__hint">Tip: copy rows from Excel and paste into any cell.</span>
        <div className="husb-crew-grid__buttons">
          <button type="button" className="husb-crew-grid__link" onClick={handleAddRow} disabled={submitting}>
            + Add row
          </button>
          {onCancel && (
            <button type="button" className="husb-crew-grid__cancel" onClick={onCancel} disabled={submitting}>
              Cancel
            </button>
          )}
          <button
            type="button"
            className="husb-crew-grid__submit"
            onClick={handleSubmit}
            disabled={submitting || filledRows.length === 0}
          >
            {submitting ? "Adding..." : `Add ${filledRows.length || ""} crew`.replace(/\s+/g, " ")}
          </button>
        </div>
      </div>
    </div>
  );
};

CrewEntryGrid.propTypes = {
  rows: PropTypes.arrayOf(PropTypes.object).isRequired,
  onRowsChange: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  /** Deletes a saved row's crew from the backend; resolves truthy when the row can be removed from the grid. */
  onDeleteSaved: PropTypes.func,
  onCancel: PropTypes.func,
  submitting: PropTypes.bool,
  columns: PropTypes.arrayOf(PropTypes.object),
};

export default CrewEntryGrid;
