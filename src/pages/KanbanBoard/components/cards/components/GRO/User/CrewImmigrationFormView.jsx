import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import PropTypes from "prop-types";
import { FiFilePlus, FiPrinter } from "react-icons/fi";
import DOMPurify from "dompurify";
import groService from "@/services/groService";
import vesselService from "@/services/vesselService";
import translateService from "@/services/translateService";
import { getImmigrationCrewList } from "@/services/cgAndZwailpassService";
import { formatGregorianDate, formatHijriDate } from "./groArabicDate";
import { GroFieldTableSkeletonRows, GroLetterPreviewSkeleton } from "./GroCardViewSkeleton";
import GroTranslationModeBar from "./GroTranslationModeBar";
import { TRANSLATION_MODES, translationDirections, useGroTranslationMode } from "./groTranslationMode";
import {
  parseCrewImmigrationTemplates,
  extractCrewImmigrationPlaceholders,
  renderCrewImmigrationTemplate,
  humanizePlaceholder,
  needsArabicTranslation,
  extractCrewImmigrationValues,
  findGeneratedBatch,
} from "./crewImmigrationTemplate";

const TRANSLATE_DEBOUNCE_MS = 500;
const ARRIVAL_DATE_KEYS = ["arrival_date", "ata", "actual_arrival", "eta", "dey"];

const SANITIZE_CONFIG = {
  FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form"],
  FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover", "onfocus"],
  ALLOW_DATA_ATTR: false,
};

// Translations shared by every section so each text is translated once, per direction.
const TRANSLATORS = {
  toArabic: {
    cache: new Map(),
    pending: new Set(),
    request: (text) => translateService.translateToArabic(text),
  },
  toEnglish: {
    cache: new Map(),
    pending: new Set(),
    request: (text) => translateService.translateToEnglish(text),
  },
};

const hasArabicLetters = (value) => /[؀-ۿ]/.test(String(value ?? ""));

/** Debounced translation of `texts` in `direction`; returns a lookup for the results. */
function useTranslations(texts, direction) {
  const { cache, pending, request } = TRANSLATORS[direction];
  const [, setVersion] = useState(0);
  const mountedRef = useRef(true);
  const textsKey = texts.join("\u0001");

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      textsKey.split("\u0001").forEach((text) => {
        if (!text || cache.has(text) || pending.has(text)) return;
        pending.add(text);
        request(text)
          .then((res) => {
            const translated = res?.data?.data?.translated_value;
            if (translated) cache.set(text, translated);
          })
          .catch(() => {})
          .finally(() => {
            pending.delete(text);
            if (mountedRef.current) setVersion((v) => v + 1);
          });
      });
    }, TRANSLATE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [textsKey, cache, pending, request]);

  return (text) => cache.get(String(text ?? "").trim()) ?? "";
}

/**
 * Arabic for an English value. Text without Latin letters (numbers, dates) is copied as-is;
 * otherwise the AI translation when `translate` is given, or "" when translation is off.
 */
const toArabicValue = (english, translate) => {
  const text = String(english ?? "").trim();
  if (!text) return "";
  if (!needsArabicTranslation(text)) return text;
  return translate ? translate(text) : "";
};

const formatHijriFromValue = (value) => {
  if (!value) return "";
  const date = new Date(String(value).replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? "" : formatHijriDate(date);
};

/** "BATCH 2" -> "2"; falls back to the batch name as-is. */
const batchNumber = (batch) => String(batch ?? "").match(/\d+/)?.[0] ?? String(batch ?? "");

/** Template key / name -> which letter it is ("entry" | "return"); falls back to order. */
const letterKindOf = (key, template, index) => {
  const label = `${key} ${template?.template_name ?? ""}`.toLowerCase();
  if (/return|exit|خروج|عودة/.test(label)) return "return";
  if (/entry|دخول/.test(label)) return "entry";
  return index === 0 ? "entry" : "return";
};

/** Self-contained letter HTML for the PDF renderer, which has none of the app's CSS. */
const buildPrintHtml = (bodyHtml) =>
  bodyHtml
    ? `<style>
.ql-align-center{text-align:center}.ql-align-left{text-align:left}
.ql-align-right{text-align:right}.ql-align-justify{text-align:justify}
.ql-direction-rtl{direction:rtl}table{width:100%}
</style><div dir="rtl" style="direction:rtl">${bodyHtml}</div>`
    : "";

/**
 * Reverse of buildPrintHtml: a saved letter (generated_documents.batches[].entry_html / return_html)
 * is `<style>…</style><div dir="rtl">BODY</div>`; returns BODY, sanitized, so it renders in the
 * preview and re-wraps to the same HTML on Print.
 */
const unwrapSavedLetterHtml = (html) => {
  const raw = String(html ?? "").trim();
  if (!raw) return "";
  let body = raw;
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(raw, "text/html");
    const roots = Array.from(doc.body.children).filter((el) => el.tagName !== "STYLE");
    if (roots.length === 1 && roots[0].tagName === "DIV" && roots[0].getAttribute("dir") === "rtl") {
      body = roots[0].innerHTML;
    } else {
      doc.body.querySelectorAll("style").forEach((el) => el.remove());
      body = doc.body.innerHTML;
    }
  }
  return DOMPurify.sanitize(body, SANITIZE_CONFIG);
};

/** One template (Entry / Return): its fields, crew table and live preview. */
function CrewImmigrationTemplateSection({
  templateKey,
  template,
  autoValues,
  crew,
  onPreviewHtml,
  headerAction = null,
  translationMode = TRANSLATION_MODES.EN_TO_AR,
  translationBar = null,
  // Saved letter body of this batch's generated document; shown until the user edits a field.
  savedHtml = "",
}) {
  const html = template?.more_description ?? "";
  const [edited, setEdited] = useState(false);
  const { fieldKeys, crewKeys } = useMemo(() => extractCrewImmigrationPlaceholders(html), [html]);
  const { enToAr, arToEn } = translationDirections(translationMode);

  const [englishOverrides, setEnglishOverrides] = useState({});
  const [arabicOverrides, setArabicOverrides] = useState({});
  const [crewOverrides, setCrewOverrides] = useState({});
  // Field key -> the column the user typed in last ("en" | "ar"); that column drives the other.
  const [lastEdited, setLastEdited] = useState({});

  // A new batch is a new letter — drop manual edits made for the previous one. A generated batch
  // instead starts from the values its saved letter was printed with (read back from the HTML).
  useEffect(() => {
    const english = {};
    const arabic = {};
    const edits = {};
    const crewEdits = {};
    if (savedHtml) {
      const saved = extractCrewImmigrationValues(html, savedHtml);
      Object.entries(saved.fields).forEach(([key, value]) => {
        if (hasArabicLetters(value)) {
          arabic[key] = value;
          edits[key] = "ar";
        } else {
          english[key] = value;
          arabic[key] = value;
          edits[key] = "en";
        }
      });
      saved.crewRows.forEach((row, index) => {
        Object.entries(row).forEach(([key, value]) => {
          if (key !== "sl_no") crewEdits[`${index}:${key}`] = value;
        });
      });
    }
    setEnglishOverrides(english);
    setArabicOverrides(arabic);
    setCrewOverrides(crewEdits);
    setLastEdited(edits);
    setEdited(false);
  }, [crew, html, savedHtml]);

  const handleEnglishChange = (key, value) => {
    setEdited(true);
    setEnglishOverrides((prev) => ({ ...prev, [key]: value }));
    setLastEdited((prev) => (prev[key] === "en" ? prev : { ...prev, [key]: "en" }));
  };

  const handleArabicChange = (key, value) => {
    setEdited(true);
    setArabicOverrides((prev) => ({ ...prev, [key]: value }));
    setLastEdited((prev) => (prev[key] === "ar" ? prev : { ...prev, [key]: "ar" }));
  };

  // English as typed (or prefilled), before any Arabic -> English translation.
  const englishBase = useMemo(() => {
    const out = {};
    fieldKeys.forEach((key) => {
      out[key] = englishOverrides[key] ?? String(autoValues?.[key] ?? "");
    });
    return out;
  }, [fieldKeys, englishOverrides, autoValues]);

  // Crew source values (English) per repeating-row token; `_ar` tokens translate their base field.
  const crewSourceRows = useMemo(
    () =>
      crew.map((member, index) => {
        const row = {};
        crewKeys.forEach((key) => {
          if (key === "sl_no") row[key] = String(index + 1);
          else if (/_ar$/.test(key)) row[key] = String(member?.[key] ?? member?.[key.replace(/_ar$/, "")] ?? "");
          else row[key] = String(member?.[key] ?? "");
        });
        return row;
      }),
    [crew, crewKeys]
  );

  const uniqueSorted = (texts) => Array.from(new Set(texts.map((t) => String(t).trim()))).sort();

  // English -> Arabic: English-driven fields and the crew `_ar` columns.
  const textsToArabic = useMemo(() => {
    if (!enToAr) return [];
    const texts = fieldKeys
      .filter((key) => lastEdited[key] !== "ar")
      .map((key) => englishBase[key])
      .filter(needsArabicTranslation);
    crewSourceRows.forEach((row) => {
      crewKeys.forEach((key) => {
        if (/_ar$/.test(key) && needsArabicTranslation(row[key])) texts.push(row[key]);
      });
    });
    return uniqueSorted(texts);
  }, [enToAr, fieldKeys, lastEdited, englishBase, crewSourceRows, crewKeys]);

  // Arabic -> English: fields whose Arabic column was typed last. In English -> Arabic mode too, when
  // the field has no English source (e.g. a saved letter's Arabic-only value), so English isn't blank.
  const translatesArabicOf = (key) =>
    lastEdited[key] === "ar" &&
    hasArabicLetters(arabicOverrides[key]) &&
    (arToEn || (enToAr && !String(englishBase[key] ?? "").trim()));

  const textsToEnglish = useMemo(() => {
    if (!arToEn && !enToAr) return [];
    return uniqueSorted(fieldKeys.filter(translatesArabicOf).map((key) => arabicOverrides[key]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arToEn, enToAr, fieldKeys, lastEdited, arabicOverrides, englishBase]);

  const translateToArabic = useTranslations(textsToArabic, "toArabic");
  const translateToEnglish = useTranslations(textsToEnglish, "toEnglish");

  const englishValues = {};
  const arabicValues = {};
  fieldKeys.forEach((key) => {
    const typedArabic = arabicOverrides[key];
    const arabicDriven = lastEdited[key] === "ar";

    if (translatesArabicOf(key)) {
      englishValues[key] = translateToEnglish(typedArabic) || englishBase[key];
    } else if (arabicDriven && arToEn && String(typedArabic ?? "").trim()) {
      englishValues[key] = String(typedArabic).trim();
    } else {
      englishValues[key] = englishBase[key];
    }

    if (arabicDriven) arabicValues[key] = typedArabic ?? "";
    else if (enToAr) arabicValues[key] = toArabicValue(englishBase[key], translateToArabic);
    else arabicValues[key] = typedArabic ?? toArabicValue(englishBase[key], null);
  });

  const crewRows = crewSourceRows.map((row, index) => {
    const out = {};
    crewKeys.forEach((key) => {
      const overrideKey = `${index}:${key}`;
      if (crewOverrides[overrideKey] != null) out[key] = crewOverrides[overrideKey];
      else if (/_ar$/.test(key)) out[key] = toArabicValue(row[key], enToAr ? translateToArabic : null);
      else out[key] = row[key];
    });
    return out;
  });

  // The letter is Arabic: prefer the Arabic value, fall back to the English one.
  const previewValues = {};
  fieldKeys.forEach((key) => {
    previewValues[key] = arabicValues[key] || englishValues[key];
  });
  const previewCrewRows = crewRows.map((row, index) => {
    const out = { ...row };
    crewKeys.forEach((key) => {
      if (!out[key]) out[key] = crewSourceRows[index]?.[key] ?? "";
    });
    return out;
  });

  const isShowingSaved = Boolean(savedHtml) && !edited;
  const templatePreviewHtml = DOMPurify.sanitize(
    renderCrewImmigrationTemplate(html, previewValues, previewCrewRows),
    SANITIZE_CONFIG
  );
  // A generated batch shows (and prints) its saved letter; otherwise the live template.
  const previewHtml = isShowingSaved ? savedHtml : templatePreviewHtml;

  // Report the rendered letter upward so the batch can be printed as it is shown.
  useEffect(() => {
    onPreviewHtml?.(templateKey, previewHtml);
  }, [onPreviewHtml, templateKey, previewHtml]);

  const editableCrewKeys = crewKeys.filter((key) => key !== "sl_no");

  return (
    <section className="gro-crew-imm-form-section">
      <div className="gro-crew-imm-form-section-head gro-crew-imm-form-section-head--split">
        <div className="gro-crew-imm-form-section-heading">
          <h4 className="gro-crew-imm-form-section-title">{template?.template_name || "Crew Immigration"}</h4>
          {template?.description ? (
            <p className="gro-crew-imm-form-section-desc">{template.description}</p>
          ) : null}
        </div>
        {headerAction}
      </div>

      <div className="gro-crew-immigration-bulk-body">
        <div className="gro-crew-immigration-bulk-left">
          {translationBar}
          <div className="gro-crew-immigration-bulk-table-wrap">
            <table className="gro-crew-immigration-bulk-table">
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Value (Arabic)</th>
                  <th>Value (English)</th>
                </tr>
              </thead>
              <tbody>
                {fieldKeys.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="gro-crew-immigration-bulk-empty">
                      No fields available.
                    </td>
                  </tr>
                ) : (
                  fieldKeys.map((key) => (
                    <tr key={key}>
                      <td>{humanizePlaceholder(key)}</td>
                      <td>
                        <input
                          type="text"
                          dir="rtl"
                          lang="ar"
                          className="gro-crew-immigration-bulk-input"
                          value={arabicValues[key] ?? ""}
                          onChange={(e) => handleArabicChange(key, e.target.value)}
                          placeholder={humanizePlaceholder(key)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="gro-crew-immigration-bulk-input"
                          value={englishValues[key] ?? ""}
                          onChange={(e) => handleEnglishChange(key, e.target.value)}
                          placeholder={humanizePlaceholder(key)}
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {crewKeys.length > 0 ? (
            <>
              <p className="gro-crew-immigration-bulk-section-title gro-crew-imm-form-subtitle">
                Crew ({crewRows.length})
              </p>
              <div className="gro-crew-immigration-bulk-table-wrap">
                <table className="gro-crew-immigration-bulk-table">
                  <thead>
                    <tr>
                      <th className="gro-crew-immigration-bulk-th-sl">#</th>
                      {editableCrewKeys.map((key) => (
                        <th key={key}>{humanizePlaceholder(key)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {crewRows.length === 0 ? (
                      <tr>
                        <td colSpan={editableCrewKeys.length + 1} className="gro-crew-immigration-bulk-empty">
                          No crew in this batch.
                        </td>
                      </tr>
                    ) : (
                      crewRows.map((row, index) => (
                        <tr key={crew[index]?.crew_id ?? index}>
                          <td className="gro-crew-immigration-bulk-td-sl">{index + 1}</td>
                          {editableCrewKeys.map((key) => {
                            const isArabic = /_ar$/.test(key);
                            return (
                              <td key={key}>
                                <input
                                  type="text"
                                  dir={isArabic ? "rtl" : undefined}
                                  lang={isArabic ? "ar" : undefined}
                                  className="gro-crew-immigration-bulk-input"
                                  value={row[key] ?? ""}
                                  onChange={(e) => {
                                    setEdited(true);
                                    setCrewOverrides((prev) => ({
                                      ...prev,
                                      [`${index}:${key}`]: e.target.value,
                                    }));
                                  }}
                                  placeholder={crewSourceRows[index]?.[key] || humanizePlaceholder(key)}
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </div>

        <div className="gro-crew-immigration-bulk-right">
          <div className="bulk-pass-arabic-preview" aria-readonly="true" aria-label="Document preview (read only)">
            <div className="bulk-pass-arabic-paper gro-crew-imm-form-paper" dir="rtl">
              <div
                className="bulk-pass-arabic-more-description"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

CrewImmigrationTemplateSection.propTypes = {
  templateKey: PropTypes.string.isRequired,
  onPreviewHtml: PropTypes.func,
  headerAction: PropTypes.node,
  translationMode: PropTypes.oneOf(Object.values(TRANSLATION_MODES)),
  /** Translation mode picker shown under "Fields" (shared by every section). */
  translationBar: PropTypes.node,
  template: PropTypes.shape({
    template_name: PropTypes.string,
    description: PropTypes.string,
    more_description: PropTypes.string,
  }).isRequired,
  autoValues: PropTypes.object.isRequired,
  crew: PropTypes.arrayOf(PropTypes.object).isRequired,
  savedHtml: PropTypes.string,
};

/**
 * Crew Immigration form tab — one section per Crew Immigration template for the port
 * (Entry / Return), each filled from the selected batch's crew and the call's vessel.
 */
export default function CrewImmigrationFormView({
  portId,
  callId,
  activeBatch: controlledBatch,
  onPrint,
  isPrinting = false,
  // task.generated_documents.batches from get_call_detail_by_id.
  generatedBatches = null,
}) {
  const [templates, setTemplates] = useState([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [batches, setBatches] = useState([]);
  const [ownBatch, setActiveBatch] = useState("");
  // Embedded in the Crew Immigration tab, the batch is chosen by the parent's batch tabs.
  const isControlled = controlledBatch !== undefined;
  const activeBatch = isControlled ? controlledBatch : ownBatch;
  const [vesselData, setVesselData] = useState(null);
  // One choice for every letter (Entry / Return); English -> Arabic matches the earlier behaviour.
  const [translationMode, setTranslationMode] = useGroTranslationMode(
    "gro.translationMode.Crew Immigration",
    TRANSLATION_MODES.EN_TO_AR
  );

  useEffect(() => {
    if (!portId) return undefined;
    let cancelled = false;
    setTemplatesLoading(true);
    groService
      .getTemplatesByPort(portId, "Crew Immigration")
      .then((res) => {
        if (!cancelled) setTemplates(parseCrewImmigrationTemplates(res));
      })
      .catch(() => {
        if (!cancelled) setTemplates([]);
      })
      .finally(() => {
        if (!cancelled) setTemplatesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [portId]);

  useEffect(() => {
    if (callId == null || callId === "") return undefined;
    let cancelled = false;
    getImmigrationCrewList(callId, { page: 1, limit: 1000 })
      .then((res) => {
        if (cancelled) return;
        const envelope = res?.data?.data ?? res?.data ?? {};
        const list = (Array.isArray(envelope?.batches) ? envelope.batches : [])
          .filter((b) => b?.batch)
          .map((b) => ({ batch: b.batch, crew: Array.isArray(b.crew) ? b.crew : [] }));
        setBatches(list);
        setActiveBatch((prev) => (list.some((b) => b.batch === prev) ? prev : list[0]?.batch ?? ""));
      })
      .catch(() => {
        if (!cancelled) setBatches([]);
      });
    vesselService
      .getVesselByCall(callId)
      .then((res) => {
        if (!cancelled) setVesselData(res?.data?.data ?? null);
      })
      .catch(() => {
        if (!cancelled) setVesselData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [callId]);

  const crew = useMemo(
    () => batches.find((b) => b.batch === activeBatch)?.crew ?? [],
    [batches, activeBatch]
  );

  // The active batch's saved letters, when its document has been generated.
  const generatedBatch = useMemo(
    () => findGeneratedBatch(generatedBatches, activeBatch),
    [generatedBatches, activeBatch]
  );
  const savedLetterHtml = useMemo(
    () => ({
      entry: unwrapSavedLetterHtml(generatedBatch?.entry_html),
      return: unwrapSavedLetterHtml(generatedBatch?.return_html),
    }),
    [generatedBatch]
  );

  // Rendered letter HTML per template key, as shown in each preview.
  const [sectionHtml, setSectionHtml] = useState({});
  const handlePreviewHtml = useCallback((key, html) => {
    setSectionHtml((prev) => (prev[key] === html ? prev : { ...prev, [key]: html }));
  }, []);

  const letters = useMemo(
    () =>
      templates.map(({ key, template }, index) => ({
        key,
        kind: letterKindOf(key, template, index),
        html: sectionHtml[key] ?? "",
      })),
    [templates, sectionHtml]
  );

  const letterLabel = letters.some((l) => l.kind === "entry") && letters.some((l) => l.kind === "return")
    ? "Entry & Return letters"
    : letters.length === 1
      ? `${letters[0].kind === "return" ? "Return" : "Entry"} letter`
      : "Letters";

  const canPrint =
    Boolean(onPrint) &&
    Boolean(activeBatch) &&
    !templatesLoading &&
    letters.length > 0 &&
    letters.every((l) => l.html) &&
    crew.length > 0 &&
    !isPrinting;

  const handlePrint = () => {
    if (!canPrint) return;
    const htmlOf = (kind) => buildPrintHtml(letters.find((l) => l.kind === kind)?.html ?? "");
    onPrint({ batchName: activeBatch, entryHtml: htmlOf("entry"), returnHtml: htmlOf("return") });
  };

  // Label only: a generated batch offers "Print", otherwise "Generate" (same action either way).
  const actionLabel = generatedBatch ? "Print" : "Generate";

  const printControls =
    onPrint && activeBatch ? (
      <div className="gro-crew-imm-print-actions">
        <button
          type="button"
          className="gro-crew-imm-print-btn"
          onClick={handlePrint}
          disabled={!canPrint}
          aria-busy={isPrinting}
          title={
            crew.length === 0
              ? "No crew in this batch"
              : `${actionLabel} ${letterLabel.toLowerCase()} for ${activeBatch} (${crew.length} crew) as one PDF`
          }
        >
          {isPrinting ? (
            <span className="spinner-border spinner-border-sm" role="status">
              <span className="visually-hidden">Generating…</span>
            </span>
          ) : generatedBatch ? (
            <FiPrinter aria-hidden />
          ) : (
            <FiFilePlus aria-hidden />
          )}
          {isPrinting ? "Generating PDF…" : `${actionLabel} ${activeBatch}`}
        </button>
      </div>
    ) : null;

  const autoValues = useMemo(() => {
    const today = new Date();
    const arrivalKey = ARRIVAL_DATE_KEYS.find((k) => vesselData?.[k]);
    return {
      ...(vesselData ?? {}),
      batch_no: batchNumber(activeBatch),
      hijri_date: formatHijriDate(today),
      gregorian_date: formatGregorianDate(today),
      vessel_name: vesselData?.vessel_name ?? "",
      last_port_country: vesselData?.last_port_country ?? vesselData?.arriving_from ?? "",
      arrival_date_hijri: arrivalKey ? formatHijriFromValue(vesselData[arrivalKey]) : "",
      crew_count: String(crew.length),
    };
  }, [vesselData, activeBatch, crew.length]);

  return (
    <div className={`gro-crew-imm-form${isControlled ? "" : " gro-crew-immigration-panel"}`}>
      {!isControlled && batches.length > 0 ? (
        <div className="gro-crew-immigration-toolbar">
          <div className="gro-pass-segments" role="tablist" aria-label="Batch">
            {batches.map((b) => (
              <div key={b.batch} className="gro-pass-segment-wrap">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeBatch === b.batch}
                  className={`gro-pass-segment${activeBatch === b.batch ? " gro-pass-segment--active" : ""}`}
                  onClick={() => setActiveBatch(b.batch)}
                >
                  {b.batch}
                </button>
                <span className="gro-pass-segment-count">{b.crew.length}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {templatesLoading ? (
        <div role="status" aria-live="polite">
          <span className="visually-hidden">Loading Crew Immigration templates…</span>
          {[0, 1].map((i) => (
            <section key={i} className="gro-crew-imm-form-section" aria-hidden="true">
              <div className="gro-crew-imm-form-section-head">
                <span className="gro-skeleton gro-skel-title" />
                <span className="gro-skeleton gro-skel-text" style={{ width: "34%", marginTop: 6 }} />
              </div>
              <div className="gro-crew-immigration-bulk-body">
                <div className="gro-crew-immigration-bulk-left">
                  <div className="gro-crew-immigration-bulk-table-wrap">
                    <table className="gro-crew-immigration-bulk-table">
                      <tbody>
                        <GroFieldTableSkeletonRows rows={6} />
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="gro-crew-immigration-bulk-right">
                  <GroLetterPreviewSkeleton />
                </div>
              </div>
            </section>
          ))}
        </div>
      ) : templates.length === 0 ? (
        <p className="gro-crew-immigration-bulk-empty">No Crew Immigration templates configured for this port.</p>
      ) : (
        templates.map(({ key, template }, index) => (
          <CrewImmigrationTemplateSection
            key={key}
            templateKey={key}
            onPreviewHtml={handlePreviewHtml}
            headerAction={index === 0 ? printControls : null}
            template={template}
            autoValues={autoValues}
            crew={crew}
            savedHtml={savedLetterHtml[letterKindOf(key, template, index)] ?? ""}
            translationMode={translationMode}
            translationBar={
              <GroTranslationModeBar mode={translationMode} onChange={setTranslationMode} />
            }
          />
        ))
      )}
    </div>
  );
}

CrewImmigrationFormView.propTypes = {
  portId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  callId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  activeBatch: PropTypes.string,
  /** ({ batchName, entryHtml, returnHtml }) => void — shows the Print button when given. */
  onPrint: PropTypes.func,
  isPrinting: PropTypes.bool,
  generatedBatches: PropTypes.arrayOf(PropTypes.object),
};
