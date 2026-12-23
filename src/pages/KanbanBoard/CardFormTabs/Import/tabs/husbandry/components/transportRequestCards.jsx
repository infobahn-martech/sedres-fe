// Card-list helpers for a transport request (route title, facts, crew details), shared by the
// Husbandry Transport tab and the Coordinator Transport card.

const isBlankValue = (value) => value === undefined || value === null || String(value).trim() === "";

const formatPickup = (value) => {
  if (isBlankValue(value)) return "";
  const parsed = new Date(String(value).replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
};

// One card per transport request (same card list as CG / Zawil pass), crew listed inside.
export const buildTransportRequestGroups = (requests) =>
  (Array.isArray(requests) ? requests : []).map((request, index) => ({
    woId: request.transport_request_id ?? request.wo_id ?? `transport-${index}`,
    woNumber: "",
    woStatus: request.status,
    from: request.from_location || request.from_location_det || "",
    to: request.to_location || request.to_location_det || "",
    pickupDatetime: request.pickup_datetime,
    driver: request.inhouse_driver_name || request.third_party_driver_name || "",
    transportCompany: request.transport_company || "",
    requestEmailUrl: request.request_email || "",
    vehicle: [request.plate_no, request.vehicle_type].filter(Boolean).join(" · "),
    remarks: request.remarks || "",
    createdDate: request.created_date || "",
    crew: (Array.isArray(request.crew) ? request.crew : []).map((member, crewIndex) => ({
      ...member,
      id: member.crew_change_id ?? `${request.transport_request_id ?? index}-${crewIndex}`,
      status: member.pickup_status,
    })),
  }));

export const renderTransportRoute = (group) => (
  <span className="cpr-route" title={`${group.from || "—"} → ${group.to || "—"}`}>
    <span>{group.from || "Not set"}</span>
    <span className="cpr-route__arrow" aria-hidden="true">→</span>
    <span>{group.to || "Not set"}</span>
  </span>
);

export const getTransportFacts = (group) => {
  const facts = [group.pickupDatetime ? `Pickup ${formatPickup(group.pickupDatetime)}` : "Pickup time not set"];
  if (group.driver) facts.push(`Driver: ${group.driver}`);
  if (group.transportCompany) facts.push(`Company: ${group.transportCompany}`);
  if (group.vehicle) facts.push(`Vehicle: ${group.vehicle}`);
  if (group.createdDate) facts.push(`Created ${formatPickup(group.createdDate)}`);
  if (group.remarks) facts.push(`Remarks: ${group.remarks}`);
  return facts;
};

// Rank moves into the details columns, so no second line under the name.
export const getTransportCrewMeta = () => null;

export const getTransportCrewDetails = (row) => [
  { label: "Rank", value: row?.rank },
  { label: "Nationality", value: row?.nationality },
  { label: "Passport", value: row?.passport_no ?? row?.passport },
  { label: "Pickup", value: formatPickup(row?.pickup_datetime) },
  { label: "Drop-off", value: formatPickup(row?.drop_offdatetime ?? row?.dropoff_datetime) },
];
