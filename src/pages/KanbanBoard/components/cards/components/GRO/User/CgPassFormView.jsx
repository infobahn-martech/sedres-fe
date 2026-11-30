import { useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { FiPrinter } from "react-icons/fi";
import { notify } from "@/components/Toaster";
import groService from "@/services/groService";
import translateService from "@/services/translateService";
import GroTranslationModeBar from "./GroTranslationModeBar";
import { TRANSLATION_MODES, translationDirections, useGroTranslationMode } from "./groTranslationMode";
import { GroFieldTableSkeletonRows, GroLetterPreviewSkeleton } from "./GroCardViewSkeleton";
import { crewChangeRowFields } from "./crewChangePassUtils";
import CgPassArabicPreview, { CG_PASS_FALLBACK_TITLE } from "./CgPassArabicPreview";

const TRANSLATE_DEBOUNCE_MS = 500;

// `translatable` columns carry an English + Arabic value; the letter prints the Arabic one.
const COLUMNS = [
  { key: "crewName", label: "Crew Name", translatable: true },
  { key: "nationality", label: "Nationality", translatable: true },
  { key: "passportIqama", label: "Passport / Iqama No" },
  { key: "zawilNo", label: "Zawil No" },
];
const TRANSLATABLE_COLUMNS = COLUMNS.filter((c) => c.translatable).map((c) => c.key);

const blankDash = (v) => (v && v !== "-" ? v : "");
const hasText = (v) => String(v ?? "").trim() !== "";
const crewKey = (crew, index) => String(crew?.crew_pass_id ?? crew?.crew_id ?? index);
const cellKey = (rowKey, column) => `${rowKey}:${column}`;

/**
 * Form tab of the CG Pass task card, laid out like Vessel Inward Registration: the crew roster
 * as an editable table with English / Arabic translation (left) and the port's "CG Pass"
 * Arabic letter, filled live (right). Edits are local to the form; Print downloads a PDF.
 */
export default function CgPassFormView({ navigation = null, portId, passCrew, loading = false }) {
  const [templateData, setTemplateData] = useState(null);
  const [templateLoading, setTemplateLoading] = useState(Boolean(portId));
  // Only the cells the user changed ({ [cellKey]: value }), so re-binds of pass_crew keep edits.
  const [englishEdits, setEnglishEdits] = useState({});
  const [arabicValues, setArabicValues] = useState({});
  const [isPrinting, setIsPrinting] = useState(false);
  const previewRef = useRef(null);

  const [translationMode, setTranslationMode] = useGroTranslationMode(
    "gro.translationMode.CG Pass",
    TRANSLATION_MODES.AUTO
  );
  const { enToAr, arToEn } = translationDirections(translationMode);
  // cellKey -> { text, toArabic } waiting to be translated; a later edit of the cell replaces it.
  const pendingTranslationsRef = useRef({});
  const [translationTick, setTranslationTick] = useState(0);
  // Bumped on every edit of a cell, so a response that arrives after a newer edit is dropped.
  const editSeqRef = useRef({});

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

  const englishOf = (row, column, edits = englishEdits) => edits[cellKey(row.key, column)] ?? row.initial[column];

  const queueTranslation = (key, text, toArabic) => {
    editSeqRef.current[key] = (editSeqRef.current[key] ?? 0) + 1;
    if (!(toArabic ? enToAr : arToEn)) {
      delete pendingTranslationsRef.current[key];
      return;
    }
    pendingTranslationsRef.current[key] = { text, toArabic };
    setTranslationTick((t) => t + 1);
  };

  // Debounced batch translate. Results go straight to state (not through queueTranslation),
  // so a translation never triggers a translation back.
  useEffect(() => {
    if (Object.keys(pendingTranslationsRef.current).length === 0) return undefined;
    const timer = setTimeout(() => {
      const batch = pendingTranslationsRef.current;
      pendingTranslationsRef.current = {};
      Object.entries(batch).forEach(([key, { text, toArabic }]) => {
        const trimmed = String(text ?? "").trim();
        if (!trimmed) return;
        const seq = editSeqRef.current[key];
        const request = toArabic
          ? translateService.translateToArabic(trimmed)
          : translateService.translateToEnglish(trimmed);
        request
          .then((res) => {
            const translated = res?.data?.data?.translated_value;
            if (!translated || editSeqRef.current[key] !== seq) return;
            if (toArabic) setArabicValues((prev) => ({ ...prev, [key]: translated }));
            else setEnglishEdits((prev) => ({ ...prev, [key]: translated }));
          })
          .catch(() => {});
      });
    }, TRANSLATE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [translationTick]);

  // Latest values for the effects below, which must not re-run on every keystroke.
  const englishEditsRef = useRef(englishEdits);
  englishEditsRef.current = englishEdits;
  const arabicValuesRef = useRef(arabicValues);
  arabicValuesRef.current = arabicValues;

  // Fill the blanks on the target side from what is already there: on load (crew names and
  // nationalities arrive in English) and whenever the mode switches to a translating one.
  // Typed values are never replaced; each cell is auto-filled at most once per mode.
  const autoFilledRef = useRef(new Set());
  useEffect(() => {
    rows.forEach((row) => {
      TRANSLATABLE_COLUMNS.forEach((column) => {
        const key = cellKey(row.key, column);
        const english = englishOf(row, column, englishEditsRef.current);
        const arabic = arabicValuesRef.current[key];
        const marker = `${translationMode}|${key}`;
        if (autoFilledRef.current.has(marker)) return;
        if (enToAr && hasText(english) && !hasText(arabic)) {
          autoFilledRef.current.add(marker);
          queueTranslation(key, english, true);
        } else if (arToEn && hasText(arabic) && !hasText(english)) {
          autoFilledRef.current.add(marker);
          queueTranslation(key, arabic, false);
        }
      });
    });
    // Runs on new rows or a mode change; current values are read from refs on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, translationMode]);

  const handleEnglishChange = (rowKey, column, value) => {
    const key = cellKey(rowKey, column);
    setEnglishEdits((prev) => ({ ...prev, [key]: value }));
    if (TRANSLATABLE_COLUMNS.includes(column)) queueTranslation(key, value, true);
  };

  const handleArabicChange = (rowKey, column, value) => {
    const key = cellKey(rowKey, column);
    setArabicValues((prev) => ({ ...prev, [key]: value }));
    queueTranslation(key, value, false);
  };

  // Roster rows in the shape buildCrewRosterTableHtml reads; the letter prefers the Arabic text.
  const { rosterRows, zawilNoByCrewId } = useMemo(() => {
    const zawil = {};
    const printed = (row, column) => {
      const arabic = arabicValues[cellKey(row.key, column)];
      return hasText(arabic) ? arabic : englishOf(row, column);
    };
    const roster = rows.map((row) => {
      zawil[row.key] = englishOf(row, "zawilNo");
      return {
        crew_id: row.key,
        crew_name: printed(row, "crewName"),
        nationality: printed(row, "nationality"),
        passport_no: englishOf(row, "passportIqama"),
      };
    });
    return { rosterRows: roster, zawilNoByCrewId: zawil };
    // englishOf reads englishEdits, which is listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, englishEdits, arabicValues]);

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
          <GroTranslationModeBar mode={translationMode} onChange={setTranslationMode} />
          <div className="gro-crew-immigration-bulk-table-wrap gro-vir-scroll">
            <table className="gro-crew-immigration-bulk-table gro-vir-table">
              <thead>
                <tr>
                  <th className="gro-crew-immigration-bulk-th-sl">SI No</th>
                  {COLUMNS.map((c) => (
                    <th key={c.key}>{c.translatable ? `${c.label} (EN / AR)` : c.label}</th>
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
                          <div className={c.translatable ? "gro-cg-form-cell-stack" : undefined}>
                            <input
                              type="text"
                              className="gro-crew-immigration-bulk-input"
                              value={englishOf(row, c.key)}
                              placeholder={c.label}
                              aria-label={`${c.label}${c.translatable ? " (English)" : ""} — row ${index + 1}`}
                              onChange={(e) => handleEnglishChange(row.key, c.key, e.target.value)}
                            />
                            {c.translatable ? (
                              <input
                                type="text"
                                dir="rtl"
                                lang="ar"
                                className="gro-crew-immigration-bulk-input"
                                value={arabicValues[cellKey(row.key, c.key)] ?? ""}
                                placeholder={`${c.label} (Arabic)`}
                                aria-label={`${c.label} (Arabic) — row ${index + 1}`}
                                onChange={(e) => handleArabicChange(row.key, c.key, e.target.value)}
                              />
                            ) : null}
                          </div>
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
