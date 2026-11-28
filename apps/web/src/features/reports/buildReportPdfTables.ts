import {
  AttendanceRecord,
  Entry,
  ProductBill,
  SalaryCalculation,
  ScheduledDelivery,
} from "../../api";
import { dateLabel, money } from "../../lib/formatters";
import { ReportTableRow } from "./ReportDetailsTable";
import { PdfReportTable } from "./exportReportPdf";

export type ReportView =
  "overview" | "deliveries" | "expenses" | "attendance" | "salary" | "payments";

export function buildReportPdfTables({
  view,
  visibleEntries,
  filteredBillProducts,
  filteredDeliveries,
  filteredExpenses,
  filteredAttendance,
  filteredSalaries,
  staffNames,
  paymentRows,
}: {
  view: ReportView;
  visibleEntries: Entry[];
  filteredBillProducts: ProductBill[];
  filteredDeliveries: ScheduledDelivery[];
  filteredExpenses: Entry[];
  filteredAttendance: AttendanceRecord[];
  filteredSalaries: SalaryCalculation[];
  staffNames: Map<string, string>;
  paymentRows: ReportTableRow[];
}): PdfReportTable[] {
  if (view === "overview")
    return [
      {
        title: "Monthly activity",
        headings: [
          "Date",
          "Type",
          "Description",
          "Category",
          "Amount",
          "Status",
        ],
        rows: visibleEntries.map((entry) => [
          dateLabel(entry.date),
          entry.type,
          entry.name,
          entry.category || "—",
          money(entry.amount),
          entry.status.replace(/_/g, " "),
        ]),
        emptyMessage: "No ledger activity was recorded for this month.",
      },
    ];

  if (view === "deliveries")
    return [
      {
        title: "Product summary",
        headings: [
          "Product",
          "Expected",
          "Delivered",
          "Open",
          "Delivered charge",
          "Estimate",
        ],
        rows: filteredBillProducts.map((product) => [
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
        ]),
        emptyMessage: "No scheduled deliveries were found for this month.",
      },
      {
        title: "Daily consumption detail",
        headings: [
          "Scheduled date",
          "Product and slot",
          "Expected",
          "Delivered",
          "Status",
        ],
        rows: filteredDeliveries.map((delivery) => [
          dateLabel(delivery.scheduledDate),
          `${delivery.productName} · ${delivery.timeSlot}`,
          `${delivery.expectedQuantity} ${delivery.unit}`,
          `${delivery.deliveredQuantity} ${delivery.unit}`,
          delivery.status.replace(/_/g, " "),
        ]),
        emptyMessage: "No scheduled deliveries were found for this month.",
      },
    ];

  if (view === "expenses")
    return [
      {
        title: "Household expenses",
        headings: [
          "Date",
          "Expense",
          "Category",
          "Amount",
          "Paid",
          "Outstanding",
          "Status",
        ],
        rows: filteredExpenses.map((entry) => [
          dateLabel(entry.date),
          entry.name,
          entry.category || "Other",
          money(entry.amount),
          money(entry.paidAmount || 0),
          money(
            entry.outstanding ??
              Math.max(0, entry.amount - (entry.paidAmount || 0)),
          ),
          (entry.paymentStatus || entry.status).replace(/_/g, " "),
        ]),
        emptyMessage: "No household expenses were recorded for this month.",
      },
    ];

  if (view === "attendance")
    return [
      {
        title: "Staff attendance",
        headings: ["Date", "Staff member", "Status", "Reason"],
        rows: filteredAttendance.map((record) => [
          dateLabel(record.date),
          staffNames.get(record.staffId) || "Staff member",
          record.status.replace(/_/g, " "),
          record.reason || "—",
        ]),
        emptyMessage: "No attendance records were found for this month.",
      },
    ];

  if (view === "salary")
    return [
      {
        title: "Monthly salary statement",
        headings: [
          "Staff member",
          "Gross",
          "Deductions",
          "Net payable",
          "Paid",
          "Balance due",
          "Payment status",
        ],
        rows: filteredSalaries.map((statement) => [
          statement.staffName,
          money(statement.grossSalary),
          money(statement.deductions),
          money(statement.netPayable),
          money(statement.payments),
          money(statement.amountDue),
          statement.paymentStatus.replace(/_/g, " "),
        ]),
        emptyMessage: "No salary statements were found for this month.",
      },
    ];

  return [
    {
      title: "Payment history",
      headings: ["Date", "Paid to / for", "Type", "Note", "Amount"],
      rows: paymentRows.map((row) => row.cells.map((cell) => String(cell))),
      emptyMessage:
        "No expense or salary payments were recorded for this month.",
    },
  ];
}
