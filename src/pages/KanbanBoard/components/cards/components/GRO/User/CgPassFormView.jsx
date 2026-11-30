import { useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { FiPrinter } from "react-icons/fi";
import { notify } from "@/components/Toaster";
import groService from "@/services/groService";
import { GroFieldTableSkeletonRows, GroLetterPreviewSkeleton } from "./GroCardViewSkeleton";
import { crewChangeRowFields } from "./crewChangePassUtils";
import CgPassArabicPreview, { CG_PASS_FALLBACK_TITLE } from "./CgPassArabicPreview";

const COLUMNS = [
  { key: "crewName", label: "Crew Name" },
  { key: "nationality", label: "Nationality" },
  { key: "passportIqama", label: "Passport / Iqama No" },
  { key: "zawilNo", label: "Zawil No" },
];

const blankDash = (v) => (v && v !== "-" ? v : "");

const crewKey = (crew, index) => String(crew?.crew_pass_id ?? crew?.crew_id ?? index);

/**
 * Form tab of the CG Pass task card, laid out like Vessel Inward Registration: the crew roster
 * as an editable table (left) and the port's "CG Pass" Arabic letter, filled live (right).
 * Edits are local to the form; Print downloads the letter as a PDF.
 */
export default function CgPassFormView({ navigation = null, portId, passCrew, loading = false }) {
  const [templateData, setTemplateData] = useState(null);
  const [templateLoading, setTemplateLoading] = useState(Boolean(portId));
  // Only the cells the user changed: { [crewKey]: { [column]: value } } — re-binds of
  // pass_crew (e.g. after an upload) keep the edits.
  const [edits, setEdits] = useState({});
  const [isPrinting, setIsPrinting] = useState(false);
  const previewRef = useRef(null);

  useEffect(() => {
    if (!portId) {
      setTemplateLoading(false);
      return undefined;
    }
    let cancelled = false;
    setTemplateLoading(true);
    groService
      .getTemplatesByPort(portId, "CG Pass")
      .then((res) => {
        if (cancelled) return;
        const list = res?.data?.data ?? res?.data ?? [];
        setTemplateData(Array.isArray(list) ? (list[0] ?? null) : null);
      })
      .catch(() => {
        if (!cancelled) setTemplateData(null);
      })
      .finally(() => {
        if (!cancelled) setTemplateLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [portId]);

  const rows = useMemo(
    () =>
      (Array.isArray(passCrew) ? passCrew : []).map((crew, index) => {
        const f = crewChangeRowFields(crew);
        return {
          key: crewKey(crew, index),
          initial: {
            crewName: blankDash(f.crewName),
            nationality: blankDash(f.nationality),
            passportIqama: [f.passport, f.iqama].filter((v) => v && v !== "-").join(" / "),
            zawilNo: "",
          },
        };
      }),
    [passCrew]
  );

  const valueOf = (row, column) => edits[row.key]?.[column] ?? row.initial[column];

  const handleChange = (rowKey, column, value) => {
    setEdits((prev) => ({ ...prev, [rowKey]: { ...prev[rowKey], [column]: value } }));
  };

  // Roster rows in the shape buildCrewRosterTableHtml reads (crew_id / crew_name / nationality / passport_no).
  const { rosterRows, zawilNoByCrewId } = useMemo(() => {
    const zawil = {};
    const roster = rows.map((row) => {
      const v = (column) => edits[row.key]?.[column] ?? row.initial[column];
      zawil[row.key] = v("zawilNo");
      return { crew_id: row.key, crew_name: v("crewName"), nationality: v("nationality"), passport_no: v("passportIqama") };
    });
    return { rosterRows: roster, zawilNoByCrewId: zawil };
  }, [rows, edits]);

  const handlePrint = async () => {
    if (isPrinting || !previewRef.current) return;
    setIsPrinting(true);
    try {
      const canvas = await html2canvas(previewRef.current, { scale: 2, useCORS: true });
      const pdf = new jsPDF({
        orientation: canvas.width > canvas.height ? "landscape" : "portrait",
        unit: "px",
        format: [canvas.width, canvas.height],
      });
      pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, canvas.width, canvas.height);
      const title = templateData?.template_name || CG_PASS_FALLBACK_TITLE;
      pdf.save(`${title.replace(/\s+/g, "_")}.pdf`);
    } catch {
      notify("Failed to generate the CG Pass PDF.", "error");
    } finally {
      setIsPrinting(false);
    }
  };

  const isLoading = loading || templateLoading;

  return (
    <div className="gro-crew-immigration-panel gro-vir-panel">
      {navigation ? (
        <div className="gro-crew-immigration-toolbar gro-crew-imm-toolbar">
          <div className="gro-crew-imm-toolbar-group">{navigation}</div>
        </div>
      ) : null}
      <div className="gro-crew-immigration-bulk-body gro-vir-body">
        <div className="gro-crew-immigration-bulk-left gro-vir-col">
          <div className="gro-crew-immigration-bulk-table-wrap gro-vir-scroll">
            <table className="gro-crew-immigration-bulk-table gro-vir-table">
              <thead>
                <tr>
                  <th className="gro-crew-immigration-bulk-th-sl">SI No</th>
                  {COLUMNS.map((c) => (
                    <th key={c.key}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <GroFieldTableSkeletonRows rows={6} />
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={COLUMNS.length + 1} className="gro-crew-immigration-bulk-empty">
                      No crew on this CG Pass request.
                    </td>
                  </tr>
                ) : (
                  rows.map((row, index) => (
                    <tr key={row.key}>
                      <td className="gro-crew-immigration-bulk-td-sl">{index + 1}</td>
                      {COLUMNS.map((c) => (
                        <td key={c.key}>
                          <input
                            type="text"
                            className="gro-crew-immigration-bulk-input"
                            value={valueOf(row, c.key)}
                            placeholder={c.label}
                            aria-label={`${c.label} — row ${index + 1}`}
                            onChange={(e) => handleChange(row.key, c.key, e.target.value)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="gro-crew-immigration-bulk-right gro-vir-col">
          <div className="gro-vessel-reg-preview-header gro-vessel-reg-preview-header--actions">
            <div className="gro-vessel-reg-preview-actions gro-crew-imm-print-actions">
              <button
                type="button"
                className="gro-crew-imm-print-btn"
                title="Download the CG Pass letter as PDF"
                onClick={handlePrint}
                disabled={isPrinting || isLoading || rows.length === 0}
                aria-busy={isPrinting}
              >
                {isPrinting ? (
                  <span className="spinner-border spinner-border-sm" role="status">
                    <span className="visually-hidden">Generating…</span>
                  </span>
                ) : (
                  <FiPrinter aria-hidden />
                )}
                {isPrinting ? "Generating PDF…" : "Print"}
              </button>
            </div>
          </div>
          {isLoading ? (
            <div className="gro-vir-scroll gro-vir-preview" role="status" aria-live="polite">
              <span className="visually-hidden">Loading document preview…</span>
              <GroLetterPreviewSkeleton />
            </div>
          ) : (
            <div className="gro-vir-scroll gro-vir-preview">
              <CgPassArabicPreview
                ref={previewRef}
                templateData={templateData}
                rosterRows={rosterRows}
                zawilNoByCrewId={zawilNoByCrewId}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

CgPassFormView.propTypes = {
  navigation: PropTypes.node,
  portId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  passCrew: PropTypes.array,
  loading: PropTypes.bool,
};
