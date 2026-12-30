import Gateway from '../gateway/gateway';

const getSummary = (year) => Gateway.get('/dashboard/summary', { params: { year } });

const getRevenueByBranch = (year) => Gateway.get('/dashboard/revenue_by_branch', { params: { year } });

const getVesselsByPort = (params) => Gateway.get('/dashboard/vessels_by_port', { params });

const getCrewChanges = (params) => Gateway.get('/dashboard/crew_changes', { params });

const getCrewChangeMonthly = (params) => Gateway.get('/dashboard/crew_change_monthly', { params });

const getMonthlyRevenueByBranch = (params) => Gateway.get('/dashboard/revenue_monthly_by_branch', { params });

const getMonthlyOffshoreRevenue = (params) => Gateway.get('/dashboard/revenue_monthly_offshore', { params });

const getOpenSalesOrders = (params) => Gateway.get('/dashboard/open_sales_orders', { params });

export default {
  getSummary,
  getRevenueByBranch,
  getVesselsByPort,
  getCrewChanges,
  getCrewChangeMonthly,
  getMonthlyRevenueByBranch,
  getMonthlyOffshoreRevenue,
  getOpenSalesOrders,
};
