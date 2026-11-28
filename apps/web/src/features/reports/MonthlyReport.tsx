import { useMemo, useState } from "react";
import { Entry, SalaryCalculation } from "../../api";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { monthTitle, money, dateLabel } from "../../lib/formatters";
import {
  CategoryBreakdown,
  SpendingTrend,
  StatCard,
} from "../dashboard/DashboardWidgets";
import { EntryTable } from "../entries/EntryTable";
import { LoadingState } from "../../components/feedback/LoadingState";
import type { Section } from "../../app/sectionConfig";
import { ReportDetailsTable, ReportTableRow } from "./ReportDetailsTable";
import { useReportData } from "./useReportData";
import { buildReportPdfTables, ReportView } from "./buildReportPdfTables";

const reportViews: Array<{ id: ReportView; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "deliveries", label: "Deliveries" },
  { id: "expenses", label: "Expenses" },
  { id: "attendance", label: "Attendance" },
  { id: "salary", label: "Salary" },
  { id: "payments", label: "Payments" },
];

export function StatusFilter({
  value,
  onChange,
  count,
}: {
  value: string;
  onChange: (value: string) => void;
  count: number;
}) {
  const statuses = [
    "recorded",
    "pending",
    "upcoming",
    "paid",
    "partially_paid",
    "unpaid",
    "adjustment",
    "present",
    "absent",
    "pto",
    "lop",
    "weekly_off",
    "holiday",
    "fully_delivered",
    "partially_delivered",
    "skipped",
    "cancelled",
    "zero_consumption",
    "finalized",
    "estimated",
  ];
  return (
    <div className="ledger-filters">
      <label htmlFor="ledger-status-filter">
        Status
        <select
          id="ledger-status-filter"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="all">All statuses</option>
          {statuses.map((status) => (
            <option key={status} value={status}>
              {status
                .replace(/_/g, " ")
                .replace(/\b\w/g, (letter) => letter.toUpperCase())}
            </option>
          ))}
        </select>
      </label>
      <span>
        {count} {count === 1 ? "record" : "records"}
      </span>
    </div>
  );
}

export function MonthlyReport({
  entries,
  month,
  loading,
  statusFilter,
  onStatusChange,
  onView,
  edit,
  remove,
}: {
  entries: Entry[];
  month: string;
  loading: boolean;
  statusFilter: string;
  onStatusChange: (value: string) => void;
  onView: (section: Section) => void;
  edit: (entry: Entry) => void;
  remove: (entry: Entry) => void;
}) {
  const [view, setView] = useState<ReportView>("overview");
  const [entityFilter, setEntityFilter] = useState("all");
  const report = useReportData(month);
  const monthEntries = useMemo(
    () => entries.filter((entry) => entry.date.slice(0, 7) === month),
    [entries, month],
  );
  const visibleEntries = monthEntries.filter(
    (entry) => statusFilter === "all" || entry.status === statusFilter,
  );
  const filteredDeliveries = report.data.deliveries.filter(
    (item) =>
      (statusFilter === "all" || item.status === statusFilter) &&
      (entityFilter === "all" || item.productId === entityFilter),
  );
  const filteredExpenses = monthEntries.filter(
    (entry) =>
      entry.type === "expense" &&
      (statusFilter === "all" ||
        (entry.paymentStatus || entry.status) === statusFilter) &&
      (entityFilter === "all" || (entry.category || "Other") === entityFilter),
  );
  const filteredAttendance = report.data.attendance.filter(
    (record) =>
      (statusFilter === "all" || record.status === statusFilter) &&
      (entityFilter === "all" || record.staffId === entityFilter),
  );
  const filteredSalaries = report.data.salaries.filter(
    (statement) =>
      (statusFilter === "all" ||
        (statement.finalized ? "finalized" : "estimated") === statusFilter ||
        statement.paymentStatus === statusFilter) &&
      (entityFilter === "all" || statement.staffId === entityFilter),
  );
  const filteredBillProducts = (report.data.bill?.products || [])
    .map((product) => ({
      ...product,
      lines: product.lines.filter(
        (line) =>
          (statusFilter === "all" || line.status === statusFilter) &&
          (entityFilter === "all" || product.productId === entityFilter),
      ),
    }))
    .filter((product) => product.lines.length > 0);
  const staffNames = new Map(
    report.data.staff.map((member) => [member._id, member.name]),
  );
  const deliveryRows: ReportTableRow[] = filteredDeliveries.map((delivery) => ({
    key: delivery._id,
    cells: [
      dateLabel(delivery.scheduledDate),
      `${delivery.productName} · ${delivery.timeSlot}`,
      `${delivery.expectedQuantity} ${delivery.unit}`,
      `${delivery.deliveredQuantity} ${delivery.unit}`,
      <StatusBadge status={delivery.status} />,
    ],
  }));
  const expenseRows: ReportTableRow[] = filteredExpenses.map((entry) => ({
    key: entry._id,
    cells: [
      dateLabel(entry.date),
      entry.name,
      entry.category || "Other",
      money(entry.amount),
      money(entry.paidAmount || 0),
      money(
        entry.outstanding ??
          Math.max(0, entry.amount - (entry.paidAmount || 0)),
      ),
      <StatusBadge status={entry.paymentStatus || entry.status} />,
    ],
  }));
  const attendanceRows: ReportTableRow[] = filteredAttendance.map((record) => ({
    key: record._id,
    cells: [
      dateLabel(record.date),
      staffNames.get(record.staffId) || "Staff member",
      <StatusBadge status={record.status} />,
      record.reason || "—",
    ],
  }));
  const salaryRows: ReportTableRow[] = filteredSalaries.map((statement) => ({
    key: statement.staffId,
    cells: [
      statement.staffName,
      money(statement.grossSalary),
      money(statement.deductions),
      money(statement.netPayable),
      money(statement.payments),
      money(statement.amountDue),
      <StatusBadge status={statement.paymentStatus} />,
    ],
  }));
  const paymentRows = paymentHistoryRows(
    monthEntries,
    report.data.salaries,
    month,
    statusFilter,
  );
  const selectedLabel =
    reportViews.find((item) => item.id === view)?.label || "Overview";
  const reportLoading = loading || report.loading;
  const reportCount =
    view === "overview"
      ? visibleEntries.length
      : view === "deliveries"
        ? filteredDeliveries.length
        : view === "expenses"
          ? filteredExpenses.length
          : view === "attendance"
            ? filteredAttendance.length
            : view === "salary"
              ? filteredSalaries.length
              : paymentRows.length;
  const entityOptions =
    view === "deliveries"
      ? [
          ...new Map(
            report.data.deliveries.map((item) => [
              item.productId,
              item.productName,
            ]),
          ).entries(),
        ].map(([value, label]) => ({ value, label }))
      : view === "attendance" || view === "salary"
        ? report.data.staff.map((member) => ({
            value: member._id,
            label: member.name,
          }))
        : view === "expenses"
          ? [
              ...new Set(
                monthEntries
                  .filter((entry) => entry.type === "expense")
                  .map((entry) => entry.category || "Other"),
              ),
            ].map((label) => ({ value: label, label }))
          : [];
  const outflow = monthEntries.reduce((sum, entry) => {
    if (!["expense", "bill", "salary", "delivery"].includes(entry.type))
      return sum;
    if (entry.type === "expense")
      return (
        sum + (entry.paidAmount ?? (entry.status === "paid" ? entry.amount : 0))
      );
    return ["pending", "upcoming"].includes(entry.status)
      ? sum
      : sum + entry.amount;
  }, 0);
  const exportTables = buildReportPdfTables({
    view,
    visibleEntries,
    filteredBillProducts,
    filteredDeliveries,
    filteredExpenses,
    filteredAttendance,
    filteredSalaries,
    staffNames,
    paymentRows,
  });

  const handleExportPdf = () => {
    void import("./exportReportPdf").then(({ exportReportPdf }) => {
      exportReportPdf({
        title: `${selectedLabel} report`,
        period: monthTitle(month),
        filename: `daily-ledger-${view}-${month}`,
        summary: [
          `Records included: ${reportCount}`,
          `Full-month recorded outflow: ${money(outflow)}`,
        ],
        tables: exportTables,
      });
    });
  };

  return (
    <section className="reports-workspace">
      <div className="report-toolbar no-print">
        <div className="report-tabs" role="tablist" aria-label="Report type">
          {reportViews.map((item) => (
            <button
              key={item.id}
              role="tab"
              aria-selected={view === item.id}
              className={view === item.id ? "active" : ""}
              onClick={() => {
                setView(item.id);
                setEntityFilter("all");
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          className="button button-secondary"
          onClick={handleExportPdf}
          disabled={reportLoading}
        >
          Export PDF
        </button>
      </div>
      <div className="report-filters no-print">
        <StatusFilter
          value={statusFilter}
          onChange={onStatusChange}
          count={reportCount}
        />
        {entityOptions.length > 0 && (
          <label className="report-entity-filter">
            {view === "deliveries"
              ? "Product"
              : view === "expenses"
                ? "Category"
                : "Staff"}
            <select
              aria-label={`Filter by ${view === "deliveries" ? "product" : view === "expenses" ? "category" : "staff"}`}
              value={entityFilter}
              onChange={(event) => setEntityFilter(event.target.value)}
            >
              <option value="all">All</option>
              {entityOptions.map((option) => (
                <option value={option.value} key={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="report-print-area">
        <header className="report-print-heading">
          <span>DAILY LEDGER · HOUSEHOLD REPORT</span>
          <h2>
            {selectedLabel} · {monthTitle(month)}
          </h2>
          <small>Prepared from saved household records</small>
        </header>
        {report.error && (
          <div className="api-error no-print" role="alert">
            <strong>Report data could not be loaded</strong>
            <span>{report.error}</span>
            <button onClick={() => void report.reload()}>Retry</button>
          </div>
        )}
        {reportLoading ? (
          <LoadingState label="Preparing monthly reports…" />
        ) : (
          <>
            {view === "overview" && (
              <OverviewReport
                entries={visibleEntries}
                allEntries={monthEntries}
                month={month}
                outflow={outflow}
                onView={onView}
                edit={edit}
                remove={remove}
              />
            )}
            {view === "deliveries" && (
              <section className="panel report-data-panel">
                <ReportHeader
                  title="Product-wise monthly consumption"
                  description="Scheduled-date quantities and charges from the monthly bill."
                  count={filteredDeliveries.length}
                />
                <div className="stat-grid report-stat-grid">
                  <StatCard
                    label="DELIVERED CHARGES"
                    value={money(
                      filteredBillProducts.reduce(
                        (sum, product) =>
                          sum +
                          product.lines.reduce(
                            (subtotal, line) =>
                              subtotal + (line.deliveredAmount || 0),
                            0,
                          ),
                        0,
                      ),
                    )}
                    detail="For filtered scheduled deliveries"
                    icon="₹"
                  />
                  <StatCard
                    label="OPEN ESTIMATE"
                    value={money(
                      filteredBillProducts.reduce(
                        (sum, product) =>
                          sum +
                          product.lines.reduce(
                            (subtotal, line) =>
                              subtotal + (line.outstandingAmount || 0),
                            0,
                          ),
                        0,
                      ),
                    )}
                    detail="Not included in delivered charges"
                    icon="◷"
                    tone="orange"
                  />
                  <StatCard
                    label="SCHEDULED LINES"
                    value={String(
                      filteredBillProducts.reduce(
                        (sum, product) => sum + product.lines.length,
                        0,
                      ),
                    )}
                    detail="In selected month"
                    icon="▤"
                    tone="blue"
                  />
                </div>
                <ReportDetailsTable
                  headings={[
                    "Product",
                    "Expected",
                    "Delivered",
                    "Open",
                    "Delivered charge",
                    "Estimate",
                  ]}
                  rows={filteredBillProducts.map((product) => ({
                    key: product.productId,
                    cells: [
                      product.productName,
                      `${product.lines.reduce((sum, line) => sum + line.expectedQuantity, 0)} ${product.unit}`,
                      `${product.lines.reduce((sum, line) => sum + line.deliveredQuantity, 0)} ${product.unit}`,
                      `${product.lines.reduce((sum, line) => sum + line.outstandingQuantity, 0)} ${product.unit}`,
                      money(
                        product.lines.reduce(
                          (sum, line) => sum + (line.deliveredAmount || 0),
                          0,
                        ),
                      ),
                      money(
                        product.lines.reduce(
                          (sum, line) => sum + (line.outstandingAmount || 0),
                          0,
                        ),
                      ),
                    ],
                  }))}
                  emptyMessage="No scheduled deliveries were found for this month."
                />
                <h3 className="report-subheading">Daily consumption detail</h3>
                <ReportDetailsTable
                  headings={[
                    "Scheduled date",
                    "Product and slot",
                    "Expected",
                    "Delivered",
                    "Status",
                  ]}
                  rows={deliveryRows}
                  emptyMessage="No scheduled deliveries were found for this month."
                />
              </section>
            )}
            {view === "expenses" && (
              <section className="panel report-data-panel">
                <ReportHeader
                  title="Household expenses"
                  description="Monthly expense totals, recorded payments, and remaining balances."
                  count={filteredExpenses.length}
                />
                <ReportDetailsTable
                  headings={[
                    "Date",
                    "Expense",
                    "Category",
                    "Amount",
                    "Paid",
                    "Outstanding",
                    "Status",
                  ]}
                  rows={expenseRows}
                  emptyMessage="No household expenses were recorded for this month."
                />
              </section>
            )}
            {view === "attendance" && (
              <section className="panel report-data-panel">
                <ReportHeader
                  title="Staff attendance"
                  description="Attendance entries by staff member and date."
                  count={filteredAttendance.length}
                />
                <ReportDetailsTable
                  headings={["Date", "Staff member", "Status", "Reason"]}
                  rows={attendanceRows}
                  emptyMessage="No attendance records were found for this month."
                />
              </section>
            )}
            {view === "salary" && (
              <section className="panel report-data-panel">
                <ReportHeader
                  title="Monthly salary statement"
                  description="Calculated gross salary, deductions, payments, and remaining balance."
                  count={filteredSalaries.length}
                />
                <ReportDetailsTable
                  headings={[
                    "Staff member",
                    "Gross",
                    "Deductions",
                    "Net payable",
                    "Paid",
                    "Balance due",
                    "Payment status",
                  ]}
                  rows={salaryRows}
                  emptyMessage="No salary statements were found for this month."
                />
              </section>
            )}
            {view === "payments" && (
              <section className="panel report-data-panel">
                <ReportHeader
                  title="Payment history"
                  description="Household expense and salary payments recorded in this month."
                  count={paymentRows.length}
                />
                <ReportDetailsTable
                  headings={["Date", "Paid to / for", "Type", "Note", "Amount"]}
                  rows={paymentRows}
                  emptyMessage="No expense or salary payments were recorded for this month."
                />
              </section>
            )}
          </>
        )}
      </div>
      <p className="report-export-hint no-print">
        Downloads the selected report for {monthTitle(month)} with the current
        filters applied.
      </p>
    </section>
  );
}

function ReportHeader({
  title,
  description,
  count,
}: {
  title: string;
  description: string;
  count: number;
}) {
  return (
    <div className="panel-heading">
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <span className="reminder-count">{count} records</span>
    </div>
  );
}

function OverviewReport({
  entries,
  allEntries,
  month,
  outflow,
  onView,
  edit,
  remove,
}: {
  entries: Entry[];
  allEntries: Entry[];
  month: string;
  outflow: number;
  onView: (section: Section) => void;
  edit: (entry: Entry) => void;
  remove: (entry: Entry) => void;
}) {
  const deliveredCount = allEntries.filter(
    (entry) => entry.type === "delivery",
  ).length;
  return (
    <>
      <section className="stat-grid">
        <StatCard
          label="RECORDED OUTFLOW"
          value={money(outflow)}
          detail={monthTitle(month)}
          icon="₹"
        />
        <StatCard
          label="RECORDS IN PERIOD"
          value={String(allEntries.length)}
          detail="Saved records dated in selected month"
          icon="▤"
          tone="blue"
        />
        <StatCard
          label="DELIVERY RECORDS"
          value={String(deliveredCount)}
          detail="In selected month"
          icon="◷"
          tone="purple"
        />
      </section>
      <div className="dashboard-grid">
        <SpendingTrend entries={allEntries} selectedMonth={month} />
        <CategoryBreakdown
          entries={allEntries}
          onView={onView}
          selectedMonth={month}
        />
      </div>
      <section className="panel transactions-panel">
        <div className="panel-heading">
          <div>
            <h2>Monthly activity</h2>
            <p>Manual ledger records dated in {monthTitle(month)}.</p>
          </div>
        </div>
        <EntryTable entries={entries} edit={edit} remove={remove} />
      </section>
    </>
  );
}

function paymentHistoryRows(
  entries: Entry[],
  salaries: SalaryCalculation[],
  month: string,
  status: string,
): ReportTableRow[] {
  const expensePayments = entries
    .filter((entry) => entry.type === "expense")
    .flatMap((entry) =>
      (entry.payments || []).map((payment) => ({
        key: `expense-${entry._id}-${payment._id}`,
        date: payment.date,
        subject: entry.name,
        type: "Household expense",
        note: payment.note || "—",
        amount: payment.amount,
        status: "paid",
      })),
    );
  const salaryTransactions = salaries.flatMap((salary) =>
    salary.transactions.map((transaction) => ({
      key: `salary-${salary.staffId}-${transaction._id}`,
      date: transaction.date,
      subject: salary.staffName,
      type:
        transaction.kind === "advance"
          ? "Salary advance"
          : transaction.kind === "adjustment"
            ? "Salary adjustment"
            : "Salary payment",
      note: transaction.note || transaction.reason || "—",
      amount: transaction.amount,
      status: transaction.kind === "adjustment" ? "adjustment" : "paid",
    })),
  );
  return [...expensePayments, ...salaryTransactions]
    .filter((row) => row.date.slice(0, 7) === month)
    .filter((row) => status === "all" || row.status === status)
    .sort((left, right) => right.date.localeCompare(left.date))
    .map((row) => ({
      key: row.key,
      cells: [
        dateLabel(row.date),
        row.subject,
        row.type,
        row.note,
        money(row.amount),
      ],
    }));
}
