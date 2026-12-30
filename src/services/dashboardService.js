// summary, revenue_by_branch, vessels_by_port, crew_changes and crew_change_monthly are live. The rest is a mock of GET /api/dashboard/get_overview.
// Swap the body of getDashboardOverview for:
//   Gateway.get('dashboard/get_overview', { params })
// once BE ships the endpoint — response shape below matches the agreed contract.

import Gateway from '../gateway/gateway';

const getSummary = (year) => Gateway.get('/dashboard/summary', { params: { year } });

const getRevenueByBranch = (year) => Gateway.get('/dashboard/revenue_by_branch', { params: { year } });

const getVesselsByPort = (params) => Gateway.get('/dashboard/vessels_by_port', { params });

const getCrewChanges = (params) => Gateway.get('/dashboard/crew_changes', { params });

const getCrewChangeMonthly = (params) => Gateway.get('/dashboard/crew_change_monthly', { params });

const MOCK_OVERVIEW = {
  branches: [
    { key: "jubail", name: "Jubail" },
    { key: "dammam", name: "Dammam" },
    { key: "rt", name: "Ras Tanura" },
  ],

  revenue_by_branch: [
    { month: "Jan", period: "2026-01", jubail: 182000, dammam: 124000, rt: 96000 },
    { month: "Feb", period: "2026-02", jubail: 191000, dammam: 131000, rt: 101000 },
    { month: "Mar", period: "2026-03", jubail: 205000, dammam: 128000, rt: 108000 },
    { month: "Apr", period: "2026-04", jubail: 214000, dammam: 139000, rt: 112000 },
    { month: "May", period: "2026-05", jubail: 208000, dammam: 145000, rt: 118000 },
    { month: "Jun", period: "2026-06", jubail: 226000, dammam: 151000, rt: 121000 },
    { month: "Jul", period: "2026-07", jubail: 238000, dammam: 149000, rt: 127000 },
    { month: "Aug", period: "2026-08", jubail: 245000, dammam: 158000, rt: 133000 },
    { month: "Sep", period: "2026-09", jubail: 257000, dammam: 164000, rt: 139000 },
  ],

  revenue_offshore_marine: [
    { month: "Jan", period: "2026-01", revenue: 312000 },
    { month: "Feb", period: "2026-02", revenue: 298000 },
    { month: "Mar", period: "2026-03", revenue: 335000 },
    { month: "Apr", period: "2026-04", revenue: 351000 },
    { month: "May", period: "2026-05", revenue: 344000 },
    { month: "Jun", period: "2026-06", revenue: 372000 },
    { month: "Jul", period: "2026-07", revenue: 389000 },
    { month: "Aug", period: "2026-08", revenue: 381000 },
    { month: "Sep", period: "2026-09", revenue: 402000 },
  ],

  open_sales_orders: [
    { id: 1, so_number: "SO-24081", client: "Saipem", created_on: "2026-07-14", amount: 48500 },
    { id: 2, so_number: "SO-24102", client: "Aramco", created_on: "2026-08-02", amount: 126000 },
    { id: 3, so_number: "SO-24155", client: "NMDC", created_on: "2026-08-21", amount: 32750 },
    { id: 4, so_number: "SO-24190", client: "Saipem", created_on: "2026-09-05", amount: 71200 },
    { id: 5, so_number: "SO-24211", client: "McDermott", created_on: "2026-09-12", amount: 18900 },
    { id: 6, so_number: "SO-24236", client: "L&T", created_on: "2026-09-20", amount: 54300 },
    { id: 7, so_number: "SO-24248", client: "Aramco", created_on: "2026-09-24", amount: 89400 },
  ],
};

const getDashboardOverview = () =>
  new Promise((resolve) => {
    setTimeout(() => resolve({ data: { data: MOCK_OVERVIEW } }), 400);
  });

export default {
  getDashboardOverview,
  getSummary,
  getRevenueByBranch,
  getVesselsByPort,
  getCrewChanges,
  getCrewChangeMonthly,
};
