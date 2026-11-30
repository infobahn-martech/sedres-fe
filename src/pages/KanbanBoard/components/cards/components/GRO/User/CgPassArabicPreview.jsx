import { forwardRef, useMemo } from "react";
import PropTypes from "prop-types";
import DOMPurify from "dompurify";
import { formatGregorianDate, formatHijriDate } from "./groArabicDate";
import { buildCrewRosterTableHtml } from "./crewChangePassUtils";

const SANITIZE_CONFIG = {
  FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form"],
  FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover", "onfocus"],
  ALLOW_DATA_ATTR: false,
};

export const CG_PASS_FALLBACK_TITLE = "CG Pass template";

/**
 * Arabic CG Pass letter: the port's "CG Pass" template (title, description, more_description)
 * followed by the crew roster table. The ref points at the preview root, for PDF capture.
 */
const CgPassArabicPreview = forwardRef(function CgPassArabicPreview(
  { templateData, rosterRows, zawilNoByCrewId = {}, className = "" },
  ref
) {
  const title = templateData?.template_name || CG_PASS_FALLBACK_TITLE;
  const description = templateData?.description || "";

  const sanitizedMoreDescription = useMemo(() => {
    const rosterHtml = buildCrewRosterTableHtml(rosterRows, zawilNoByCrewId);
    const base = templateData?.more_description || "";
    return DOMPurify.sanitize(`${base}${rosterHtml}`, SANITIZE_CONFIG);
  }, [templateData, rosterRows, zawilNoByCrewId]);

  const today = new Date();

  return (
    <div ref={ref} className={`bulk-pass-arabic-preview${className ? ` ${className}` : ""}`} aria-label="Document preview">
      <div className="bulk-pass-arabic-paper" dir="rtl">
        <div className="bulk-pass-arabic-title">
          <span>{title}</span>
        </div>

        <div className="bulk-pass-arabic-divider" />

        <div className="bulk-pass-arabic-date-box">
          <div>التاريخ : {formatHijriDate(today)} هـ</div>
          <div>الموافق : {formatGregorianDate(today)} م</div>
        </div>

        {description
          .split("\n")
          .filter(Boolean)
          .map((para, i) => (
            <p key={i} className="bulk-pass-arabic-paragraph">
              {para}
            </p>
          ))}

        <div className="bulk-pass-arabic-more-description" dangerouslySetInnerHTML={{ __html: sanitizedMoreDescription }} />

        <div className="bulk-pass-arabic-divider" />

        <div className="bulk-pass-arabic-sign">
          <span>الختم</span>
          <span>التوقيع</span>
        </div>
      </div>
    </div>
  );
});

CgPassArabicPreview.propTypes = {
  templateData: PropTypes.object,
  rosterRows: PropTypes.array.isRequired,
  zawilNoByCrewId: PropTypes.object,
  className: PropTypes.string,
};

CgPassArabicPreview.displayName = "CgPassArabicPreview";

export default CgPassArabicPreview;
