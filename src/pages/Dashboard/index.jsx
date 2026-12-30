import { useEffect, useState } from "react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";
import { FiAlertTriangle } from "react-icons/fi";
import {
  PackageOpen,
  Container,
  UsersRound,
  ShipWheel,
  ReceiptText,
  ClockAlert,
  Ship,
  CalendarDays,
  Trophy,
  Building2,
} from "lucide-react";
import TablePagination from "../../components/TablePagination";
import useDashboardReducer from "../../store/DashboardReducer";
import usePortReducer from "../../store/PortReducer";
import {
  DEFAULT_PERIOD,
  formatDate,
  filterByPeriod,
  average,
  useChartTheme,
  countByMonth,
  toPeriodParams,
} from "./dashboardUtils";
import {
  StatusBadge,
  FilterSelect,
  PeriodFilter,
  ChartTooltip,
  ChartLegend,
  FadeGradient,
  EmptyRow,
} from "./dashboardWidgets";
import "../../design/scss/dashboard.scss";
import "../../design/scss/pages/dashboard/dashboard-content.scss";
import "./Dashboard.scss";

// Status → label + badge tone. Tone is always paired with the text label, never color alone.
const STATUS_META = {
  expected: { label: "Expected", tone: "neutral" },
  arrived: { label: "Arrived", tone: "info" },
  berthed: { label: "Berthed", tone: "info" },
  customs_clearance: { label: "Customs Clearance", tone: "warning" },
  loading: { label: "Loading", tone: "warning" },
  sailed: { label: "Sailed", tone: "success" },
  scheduled: { label: "Scheduled", tone: "neutral" },
  in_progress: { label: "In Progress", tone: "warning" },
  completed: { label: "Completed", tone: "success" },
};

const OVERDUE_DAYS = 30;

const CURRENCY = "SAR";
const TABLE_PAGE_SIZE = 10;

// API status text ("Customs Clearance") to its STATUS_META key.
const toStatusKey = (status) => status?.toLowerCase().replace(/ /g, "_");

const formatCurrency = (value, currency = CURRENCY) => `${currency} ${value.toLocaleString()}`;

const formatCompactCurrency = (value, currency = CURRENCY) => {
  if (value >= 1_000_000) return `${currency} ${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${currency} ${Math.round(value / 1_000)}K`;
  return `${currency} ${value}`;
};

// Axis ticks drop the currency (the chart subtitle carries it) so labels stay on one line.
const formatAxisValue = (value) => {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return value;
};

const Dashboard = () => {
  // Tab and filters live together so any change restarts at page 1.
  const [vesselQuery, setVesselQuery] = useState({ tab: "import", port: "all", client: "all", status: "all", page: 1 });
  const [crewQuery, setCrewQuery] = useState({ port: "all", status: "all", page: 1 });
  const [crewPeriod, setCrewPeriod] = useState(DEFAULT_PERIOD);
  const [revenueBranch, setRevenueBranch] = useState("all");
  const [revenuePeriod, setRevenuePeriod] = useState(DEFAULT_PERIOD);
  const [offshorePeriod, setOffshorePeriod] = useState(DEFAULT_PERIOD);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const { summary, revenue, getYearData, vesselData, isVesselsLoading, getVessels, clients, getClients } =
    useDashboardReducer();
  const { crewData, isCrewLoading, getCrewChanges } = useDashboardReducer();
  const { monthlyCrewRows, getCrewChangeMonthly } = useDashboardReducer();
  const { monthlyRevenue, isMonthlyRevenueLoading, getMonthlyRevenueByBranch } = useDashboardReducer();
  const { offshoreRevenue, isOffshoreLoading, getMonthlyOffshoreRevenue } = useDashboardReducer();
  const { ports, getPorts } = usePortReducer();
  const [soQuery, setSoQuery] = useState({ client: "all", overdueOnly: false, page: 1 });
  const { salesOrderData, isSalesOrdersLoading, getOpenSalesOrders } = useDashboardReducer();

  const {
    seriesColors,
    gridColor: chartGridColor,
    axisColor: chartAxisColor,
    surfaceColor: chartSurfaceColor,
    axisProps,
    barCursor,
  } = useChartTheme();

  useEffect(() => {
    getYearData(year);
  }, [year, getYearData]);

  useEffect(() => {
    getClients();
    getPorts({ params: { limit: 1000 } });
  }, [getClients, getPorts]);

  // Domestic tabs are already pinned to a port.
  const isDomesticTab = vesselQuery.tab.startsWith("domestic");

  useEffect(() => {
    const { tab, port, client, status, page } = vesselQuery;
    getVessels({
      tab,
      port_id: isDomesticTab || port === "all" ? undefined : port,
      client_id: client === "all" ? undefined : client,
      status: status === "all" ? undefined : status,
      page,
      limit: TABLE_PAGE_SIZE,
    });
  }, [vesselQuery, isDomesticTab, getVessels]);

  const updateVesselQuery = (changes) => setVesselQuery((query) => ({ ...query, page: 1, ...changes }));

  useEffect(() => {
    const { port, status, page } = crewQuery;
    getCrewChanges({
      port_id: port === "all" ? undefined : port,
      status: status === "all" ? undefined : status,
      page,
      limit: TABLE_PAGE_SIZE,
    });
  }, [crewQuery, getCrewChanges]);

  const updateCrewQuery = (changes) => setCrewQuery((query) => ({ ...query, page: 1, ...changes }));

  useEffect(() => {
    getCrewChangeMonthly();
  }, [getCrewChangeMonthly]);

  useEffect(() => {
    getMonthlyRevenueByBranch({
      port_id: revenueBranch === "all" ? undefined : revenueBranch,
      ...toPeriodParams(revenuePeriod),
    });
  }, [revenueBranch, revenuePeriod, getMonthlyRevenueByBranch]);

  useEffect(() => {
    getMonthlyOffshoreRevenue(toPeriodParams(offshorePeriod));
  }, [offshorePeriod, getMonthlyOffshoreRevenue]);

  useEffect(() => {
    const { client, overdueOnly, page } = soQuery;
    getOpenSalesOrders({
      client_id: client === "all" ? undefined : client,
      overdue_only: overdueOnly ? 1 : undefined,
      page,
      limit: TABLE_PAGE_SIZE,
    });
  }, [soQuery, getOpenSalesOrders]);

  const updateSoQuery = (changes) => setSoQuery((query) => ({ ...query, page: 1, ...changes }));

  const crewTrend = filterByPeriod(countByMonth(monthlyCrewRows, year), crewPeriod);

  const vesselRows = vesselData?.vessels ?? [];
  const portOptions = (ports ?? []).map((p) => ({ value: p.port_id ?? p.id, label: p.port ?? p.name ?? p.port_name }));
  const clientOptions = clients
    .filter((entity) => entity?.entity_id != null)
    .map((entity) => ({ value: entity.entity_id, label: entity.billing_entity ?? entity.entity_id }));
  const vesselStatusOptions = (vesselData?.statuses ?? []).map((value) => ({ value, label: value }));

  const crewRows = crewData?.crew_changes ?? [];
  const crewStatusOptions = (crewData?.statuses ?? []).map((value) => ({ value, label: value }));

  const salesOrders = salesOrderData?.sales_orders ?? [];
  const soSummary = salesOrderData?.summary;
  const soCurrency = salesOrderData?.currency ?? CURRENCY;

  const currency = revenue?.currency ?? CURRENCY;
  const yearOptions = (revenue?.available_years ?? [year]).map((value) => ({ value, label: value }));
  const totalRevenue = revenue?.total_revenue ?? 0;
  const leadingBranch = revenue?.leading_branch;
  // Colors follow the same branch order as the monthly charts.
  const revenueSegments = (revenue?.branches ?? []).map((branch, index) => ({
    key: branch.port_id,
    name: branch.branch,
    total: branch.revenue,
    color: seriesColors[index % seriesColors.length],
    share: branch.percentage,
  }));

  const revenueCurrency = monthlyRevenue?.currency ?? CURRENCY;
  const monthlyBranches = monthlyRevenue?.branches ?? [];
  // Color follows the port id, so filtering never repaints a series.
  const visibleBranches = monthlyBranches.map((branch) => ({
    key: `port-${branch.port_id}`,
    name: branch.branch,
    color: seriesColors[(branch.port_id - 1) % seriesColors.length],
  }));
  // One chart row per month, with a column per branch.
  const rowsByMonth = {};
  monthlyBranches.forEach((branch) =>
    branch.months.forEach(({ month, label, revenue: amount }) => {
      rowsByMonth[month] = { ...rowsByMonth[month], period: month, month: label, [`port-${branch.port_id}`]: amount };
    })
  );
  const branchRevenueData = Object.values(rowsByMonth).sort((a, b) => a.period.localeCompare(b.period));
  const offshoreCurrency = offshoreRevenue?.currency ?? CURRENCY;
  const offshoreData = (offshoreRevenue?.months ?? []).map(({ label, revenue: amount }) => ({
    month: label,
    revenue: amount,
  }));

  const stats = [
    { title: "Vessels Imported", value: summary?.vessels_imported, icon: <PackageOpen />, tone: "blue" },
    { title: "Vessels Exported", value: summary?.vessels_exported, icon: <Container />, tone: "green" },
    { title: "Crew Changes YTD", value: summary?.crew_changes, icon: <UsersRound />, tone: "violet" },
    { title: "Vessels in Agency", value: summary?.vessels_in_agency, icon: <ShipWheel />, tone: "blue" },
    { title: "Open Sales Orders", value: summary?.open_sales_orders, icon: <ReceiptText />, tone: "amber" },
    { title: `Orders > ${OVERDUE_DAYS} Days`, value: summary?.orders_beyond_30_days, icon: <ClockAlert />, tone: "red" },
  ];

  return (
    <div className="dashboard-container">
      <div className="dashboard-header">
        <div>
          <h2 className="dashboard-title">Dashboard</h2>
          <p className="dashboard-subtitle">Vessels, crew changes, revenue and open sales orders at a glance.</p>
        </div>
        <span className="dashboard-date">
          <CalendarDays />
          {formatDate(Date.now())}
        </span>
      </div>

      <div className="charts-grid charts-grid--top">
        {/* Total revenue — yearly */}
        <div className="chart-card chart-card-full">
          <div className="chart-header chart-header--row">
            <div>
              <h3 className="chart-title">Total Revenue</h3>
              <p className="chart-subtitle">Branch revenue for the selected year</p>
            </div>
            <div className="dash-filters">
              <FilterSelect
                value={year}
                onChange={(value) => setYear(Number(value))}
                label="Filter by year"
                options={yearOptions}
              />
            </div>
          </div>
          <div className="revenue-overview">
            <div className="revenue-hero">
              <span className="revenue-hero-label">Total Revenue · {year}</span>
              <span className="revenue-hero-value">{formatCurrency(totalRevenue, currency)}</span>
              <div className="revenue-hero-meta">
                <span>
                  <Building2 /> {revenue?.branch_count ?? 0} {revenue?.branch_count === 1 ? "branch" : "branches"}
                </span>
                {leadingBranch?.revenue > 0 && (
                  <span>
                    <Trophy /> {leadingBranch.branch} leads · {Math.round(leadingBranch.percentage)}%
                  </span>
                )}
              </div>
            </div>

            <div className="revenue-donut">
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={revenueSegments}
                    dataKey="total"
                    nameKey="name"
                    innerRadius={68}
                    outerRadius={92}
                    paddingAngle={2}
                    cornerRadius={4}
                    stroke="none"
                    startAngle={90}
                    endAngle={-270}
                  >
                    {revenueSegments.map((segment) => (
                      <Cell key={segment.key} fill={segment.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip formatter={(value) => formatCurrency(value, currency)} />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="revenue-donut-center">
                <span className="revenue-donut-value">{formatCompactCurrency(totalRevenue, currency)}</span>
                <span className="revenue-donut-label">{year}</span>
              </div>
            </div>

            <ul className="revenue-breakdown">
              {revenueSegments.map((segment) => (
                <li key={segment.key} className="revenue-segment">
                  <div className="revenue-segment-head">
                    <span className="revenue-dot" style={{ background: segment.color }} />
                    <span className="revenue-segment-name">{segment.name}</span>
                    <span className="revenue-segment-share">{Math.round(segment.share)}%</span>
                  </div>
                  <span className="revenue-segment-value">{formatCurrency(segment.total, currency)}</span>
                  <div className="revenue-segment-track">
                    <span style={{ width: `${segment.share}%`, background: segment.color }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Summary tiles */}
      <div className="stats-grid stats-grid--summary">
        {stats.map((stat) => (
          <div key={stat.title} className={`stat-card stat-card--${stat.tone}`}>
            <div className="stat-card-content">
              <div className={`stat-icon stat-icon--${stat.tone}`}>{stat.icon}</div>
              <p className="stat-title">{stat.title}</p>
            </div>
            <h3 className="stat-value">{stat.value?.toLocaleString() ?? "—"}</h3>
          </div>
        ))}
      </div>

      <div className="charts-grid">
        {/* Port-wise vessel list */}
        <div className="chart-card chart-card-full">
          <div className="chart-header chart-header--row">
            <div>
              <h3 className="chart-title">Vessels by Port</h3>
              <p className="chart-subtitle">Import, export and domestic vessels with current status</p>
            </div>
            <div className="dash-filters">
              {!isDomesticTab && (
                <FilterSelect
                  value={vesselQuery.port}
                  onChange={(port) => updateVesselQuery({ port })}
                  label="Filter by port"
                  allLabel="All Ports"
                  options={portOptions}
                />
              )}
              <FilterSelect
                value={vesselQuery.client}
                onChange={(client) => updateVesselQuery({ client })}
                label="Filter by client"
                allLabel="All Clients"
                options={clientOptions}
              />
              <FilterSelect
                value={vesselQuery.status}
                onChange={(status) => updateVesselQuery({ status })}
                label="Filter by status"
                allLabel="All Statuses"
                options={vesselStatusOptions}
              />
            </div>
          </div>

          <div className="dash-tabs" role="tablist">
            {(vesselData?.tabs ?? []).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={vesselQuery.tab === tab.key}
                className={`dash-tab ${vesselQuery.tab === tab.key ? "active" : ""}`}
                onClick={() => updateVesselQuery({ tab: tab.key, status: "all" })}
              >
                {tab.label}
                <span className="dash-tab-count">{tab.count}</span>
              </button>
            ))}
          </div>

          <div className="dash-table-wrp">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Vessel</th>
                  <th>Port</th>
                  <th>Client</th>
                  <th>ETA</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {isVesselsLoading || vesselRows.length === 0 ? (
                  <EmptyRow colSpan={5} text={isVesselsLoading ? "Loading vessels..." : "No vessels found"} />
                ) : (
                  vesselRows.map((v) => (
                    <tr key={v.call_id}>
                      <td className="dash-table-strong">
                        <span className="dash-vessel">
                          <span className="dash-vessel-icon">
                            <Ship />
                          </span>
                          {v.vessel_name}
                        </span>
                      </td>
                      <td>{v.port}</td>
                      <td>{v.client}</td>
                      <td>{v.eta ? formatDate(v.eta.replace(" ", "T")) : "—"}</td>
                      <td>
                        <StatusBadge status={toStatusKey(v.status)} meta={STATUS_META} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {vesselData?.pagination?.total > 0 && (
            <TablePagination
              currentPage={vesselQuery.page}
              limit={TABLE_PAGE_SIZE}
              count={vesselData.pagination.total}
              totalPages={vesselData.pagination.total_pages}
              isLoading={isVesselsLoading}
              onPageChange={(page) => updateVesselQuery({ page })}
            />
          )}
        </div>

        {/* Crew changes list */}
        <div className="chart-card">
          <div className="chart-header chart-header--row">
            <div>
              <h3 className="chart-title">Crew Changes</h3>
              <p className="chart-subtitle">Recent and upcoming crew changes</p>
            </div>
            <div className="dash-filters">
              <FilterSelect
                value={crewQuery.port}
                onChange={(port) => updateCrewQuery({ port })}
                label="Filter by port"
                allLabel="All Ports"
                options={portOptions}
              />
              <FilterSelect
                value={crewQuery.status}
                onChange={(status) => updateCrewQuery({ status })}
                label="Filter by status"
                allLabel="All Statuses"
                options={crewStatusOptions}
              />
            </div>
          </div>
          <div className="dash-table-wrp">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Vessel</th>
                  <th>Port</th>
                  <th>Date</th>
                  <th className="num">On / Off</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {isCrewLoading || crewRows.length === 0 ? (
                  <EmptyRow colSpan={5} text={isCrewLoading ? "Loading crew changes..." : "No crew changes"} />
                ) : (
                  crewRows.map((cc) => (
                    <tr key={cc.call_id}>
                      <td className="dash-table-strong">{cc.vessel_name}</td>
                      <td>{cc.port}</td>
                      <td>{cc.change_date ? formatDate(cc.change_date) : "—"}</td>
                      <td className="num">
                        {cc.sign_on} / {cc.sign_off}
                      </td>
                      <td>
                        <StatusBadge status={toStatusKey(cc.status)} meta={STATUS_META} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {crewData?.pagination?.total > 0 && (
            <TablePagination
              currentPage={crewQuery.page}
              limit={TABLE_PAGE_SIZE}
              count={crewData.pagination.total}
              totalPages={crewData.pagination.total_pages}
              isLoading={isCrewLoading}
              onPageChange={(page) => updateCrewQuery({ page })}
            />
          )}
        </div>

        {/* Crew change trend */}
        <div className="chart-card">
          <div className="chart-header chart-header--row">
            <div>
              <h3 className="chart-title">Crew Change per Month</h3>
              <p className="chart-subtitle">
                {crewTrend.reduce((sum, m) => sum + m.count, 0).toLocaleString()} crew changes in period
              </p>
            </div>
            <div className="dash-filters">
              <PeriodFilter value={crewPeriod} onChange={setCrewPeriod} />
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={crewTrend} margin={{ top: 16, right: 8, left: -12, bottom: 0 }}>
              <defs>
                <FadeGradient id="crew-bar" color={seriesColors[0]} />
              </defs>
              <CartesianGrid strokeDasharray="4 4" stroke={chartGridColor} vertical={false} />
              <XAxis dataKey="month" {...axisProps} tickMargin={10} />
              <YAxis {...axisProps} />
              <Tooltip content={<ChartTooltip color={seriesColors[0]} />} cursor={barCursor} />
              <ReferenceLine
                y={average(crewTrend, "count")}
                stroke={chartAxisColor}
                strokeDasharray="4 4"
                label={{ value: "Avg", position: "insideTopRight", fill: chartAxisColor, fontSize: 11 }}
              />
              <Bar
                dataKey="count"
                name="Crew Changes"
                fill="url(#crew-bar)"
                activeBar={{ fill: seriesColors[0] }}
                radius={[6, 6, 0, 0]}
                maxBarSize={32}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Monthly revenue — branch wise */}
        <div className="chart-card">
          <div className="chart-header chart-header--row">
            <div>
              <h3 className="chart-title">Monthly Revenue · Branch Wise</h3>
              <p className="chart-subtitle">
                {isMonthlyRevenueLoading ? "Loading revenue..." : `Revenue per branch (${revenueCurrency})`}
              </p>
              <ChartLegend items={visibleBranches} />
            </div>
            <div className="dash-filters">
              <FilterSelect
                value={revenueBranch}
                onChange={setRevenueBranch}
                label="Filter by branch"
                allLabel="All Branches"
                options={portOptions}
              />
              <PeriodFilter value={revenuePeriod} onChange={setRevenuePeriod} />
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={branchRevenueData} margin={{ top: 16, right: 8, left: -4, bottom: 0 }}>
              <defs>
                {visibleBranches.map((branch) => (
                  <FadeGradient key={branch.key} id={`rev-${branch.key}`} color={branch.color} from={0.22} to={0} />
                ))}
              </defs>
              <CartesianGrid strokeDasharray="4 4" stroke={chartGridColor} vertical={false} />
              <XAxis dataKey="month" {...axisProps} tickMargin={10} />
              <YAxis {...axisProps} tickFormatter={formatAxisValue} width={48} />
              <Tooltip
                content={<ChartTooltip formatter={(value) => formatCurrency(value, revenueCurrency)} />}
                cursor={{ stroke: chartAxisColor, strokeDasharray: "4 4" }}
              />
              {visibleBranches.map((branch) => (
                <Area
                  key={branch.key}
                  type="monotone"
                  dataKey={branch.key}
                  name={branch.name}
                  stroke={branch.color}
                  strokeWidth={2}
                  fill={`url(#rev-${branch.key})`}
                  // A single month has no line to draw, so show its point.
                  dot={branchRevenueData.length === 1}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: chartSurfaceColor, fill: branch.color }}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Monthly revenue — offshore marine */}
        <div className="chart-card">
          <div className="chart-header chart-header--row">
            <div>
              <h3 className="chart-title">Monthly Revenue · Offshore Marine</h3>
              <p className="chart-subtitle">
                {isOffshoreLoading
                  ? "Loading revenue..."
                  : `${formatCurrency(offshoreRevenue?.total ?? 0, offshoreCurrency)} in period`}
              </p>
            </div>
            <div className="dash-filters">
              <PeriodFilter value={offshorePeriod} onChange={setOffshorePeriod} />
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={offshoreData} margin={{ top: 16, right: 8, left: -4, bottom: 0 }}>
              <defs>
                <FadeGradient id="offshore-bar" color={seriesColors[3]} />
              </defs>
              <CartesianGrid strokeDasharray="4 4" stroke={chartGridColor} vertical={false} />
              <XAxis dataKey="month" {...axisProps} tickMargin={10} />
              <YAxis {...axisProps} tickFormatter={formatAxisValue} width={48} />
              <Tooltip
                content={<ChartTooltip formatter={(value) => formatCurrency(value, offshoreCurrency)} color={seriesColors[3]} />}
                cursor={barCursor}
              />
              <ReferenceLine
                y={offshoreRevenue?.average ?? 0}
                stroke={chartAxisColor}
                strokeDasharray="4 4"
                label={{ value: "Avg", position: "insideTopRight", fill: chartAxisColor, fontSize: 11 }}
              />
              <Bar
                dataKey="revenue"
                name="Revenue"
                fill="url(#offshore-bar)"
                activeBar={{ fill: seriesColors[3] }}
                radius={[6, 6, 0, 0]}
                maxBarSize={32}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Open sales orders */}
        <div className="chart-card chart-card-full">
          <div className="chart-header chart-header--row">
            <div>
              <h3 className="chart-title">Open Sales Orders</h3>
              <p className="chart-subtitle">Orders not yet invoiced, by client</p>
            </div>
            <div className="dash-filters">
              <label className="dash-checkbox">
                <input
                  type="checkbox"
                  checked={soQuery.overdueOnly}
                  onChange={(e) => updateSoQuery({ overdueOnly: e.target.checked })}
                />
                Beyond {OVERDUE_DAYS} days only
              </label>
              <FilterSelect
                value={soQuery.client}
                onChange={(client) => updateSoQuery({ client })}
                label="Filter by client"
                allLabel="All Clients"
                options={clientOptions}
              />
            </div>
          </div>

          <div className="so-summary">
            <div className="so-summary-item">
              <span className="so-summary-label">Open Orders</span>
              <span className="so-summary-value">{soSummary?.open_count ?? "—"}</span>
              <span className="so-summary-sub">{formatCurrency(soSummary?.open_amount ?? 0, soCurrency)}</span>
            </div>
            <div className="so-summary-item so-summary-item--alert">
              <span className="so-summary-label">Beyond {OVERDUE_DAYS} Days</span>
              <span className="so-summary-value">{soSummary?.overdue_count ?? "—"}</span>
              <span className="so-summary-sub">{formatCurrency(soSummary?.overdue_amount ?? 0, soCurrency)}</span>
            </div>
          </div>

          <div className="dash-table-wrp">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>SO Number</th>
                  <th>Client</th>
                  <th>Created On</th>
                  <th className="num">Age (days)</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {isSalesOrdersLoading || salesOrders.length === 0 ? (
                  <EmptyRow colSpan={5} text={isSalesOrdersLoading ? "Loading sales orders..." : "No open sales orders"} />
                ) : (
                  salesOrders.map((so) => (
                    <tr key={so.sales_order_id}>
                      <td className="dash-table-strong">{so.sap_sales_order_no ?? so.sales_order_no}</td>
                      <td>{so.client}</td>
                      <td>{so.created_on ? formatDate(so.created_on) : "—"}</td>
                      <td className="num">
                        {so.age_days}
                        {so.is_overdue && (
                          <span className="dash-badge dash-badge--critical so-overdue">
                            <FiAlertTriangle /> Overdue
                          </span>
                        )}
                      </td>
                      <td className="num">{formatCurrency(so.amount ?? 0, soCurrency)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {salesOrderData?.pagination?.total > 0 && (
            <TablePagination
              currentPage={soQuery.page}
              limit={TABLE_PAGE_SIZE}
              count={salesOrderData.pagination.total}
              totalPages={salesOrderData.pagination.total_pages}
              isLoading={isSalesOrdersLoading}
              onPageChange={(page) => updateSoQuery({ page })}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
