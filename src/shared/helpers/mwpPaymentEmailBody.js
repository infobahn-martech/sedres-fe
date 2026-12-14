const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const HEADERS = [
  "S No.",
  "Vessel",
  "SADAD # For Renewal",
  "PO/GRN MWP Renewal (PTA)",
  "SADAD # For Subscription",
  "PO/GRN MWP Subscription",
];

/** HTML of the MWP payment email, built from sales_order/mwp_payment_email `body_details`.
 * `senderName` signs it. */
export const buildMwpPaymentEmailBody = (details, senderName) => {
  const header = HEADERS.map((label) => `<td style="background-color: #ffe599;"><strong>${label}</strong></td>`).join("");
  const rows = (details?.rows ?? [])
    .map((row) => {
      const cells = [
        row.s_no,
        row.vessel_name,
        row.renewal_sadad_no,
        [row.renewal_po_number, row.renewal_grn_number].filter(Boolean).join(" "),
        row.subscription_sadad_no,
        [row.subscription_po_number, row.subscription_grn_number].filter(Boolean).join(" "),
      ];
      return `<tr>${cells.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`;
    })
    .join("");

  return (
    `<p><strong>Dear ${escapeHtml(details?.dear_name)},</strong></p><p><br></p>` +
    `<p>Please arrange payment for below ${escapeHtml(details?.call_type)} vessels MWP.</p>` +
    `<table><tbody><tr>${header}</tr>${rows}</tbody></table>` +
    `<p><br></p><p>Thanks &amp; Regards,</p><p><strong>${escapeHtml(senderName)}</strong></p>`
  );
};
