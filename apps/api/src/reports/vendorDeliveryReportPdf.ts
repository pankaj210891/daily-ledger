import { jsPDF } from "jspdf";

export interface VendorDeliveryReportRow {
  actualDate: string;
  scheduledDate: string;
  productName: string;
  timeSlot: string;
  quantity: number;
  unit: string;
}

const displayDate = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
};

const safeText = (value: string) =>
  value
    .replace(/[₹·•]/g, " ")
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

export function buildVendorDeliveryReportPdf({
  vendorName,
  month,
  rows,
}: {
  vendorName: string;
  month: string;
  rows: VendorDeliveryReportRow[];
}) {
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const [year, monthNumber] = month.split("-").map(Number);
  const period = new Intl.DateTimeFormat("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
  let cursorY = margin;

  const writeHeader = (continued = false) => {
    pdf.setTextColor(24, 60, 43);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(18);
    pdf.text("Daily Ledger", margin, cursorY);
    cursorY += 7;
    pdf.setFontSize(13);
    pdf.text("Vendor delivery report", margin, cursorY);
    cursorY += 6;
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(80, 96, 85);
    pdf.setFontSize(9);
    pdf.text(
      `${safeText(vendorName)} | ${period}${continued ? " | continued" : ""}`,
      margin,
      cursorY,
    );
    cursorY += 8;
  };
  const nextPage = () => {
    pdf.addPage();
    cursorY = margin;
    writeHeader(true);
  };
  const ensureSpace = (height: number) => {
    if (cursorY + height > pageHeight - margin - 9) nextPage();
  };

  writeHeader();
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(48, 64, 53);
  pdf.text(`Delivery records: ${rows.length}`, margin, cursorY);
  cursorY += 7;

  const drawTable = (
    title: string,
    headings: string[],
    values: string[][],
    widths: number[],
  ) => {
    ensureSpace(14);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.setTextColor(34, 57, 42);
    pdf.text(title, margin, cursorY);
    cursorY += 6;
    const rowFontSize = 8;
    const lineHeight = 4;
    const padding = 2;
    const drawRow = function (
      cells: string[],
      isHeader: boolean,
      rowIndex = 0,
    ): void {
      pdf.setFont("helvetica", isHeader ? "bold" : "normal");
      pdf.setFontSize(rowFontSize);
      const linesByCell = cells.map((cell, index) =>
        pdf.splitTextToSize(safeText(cell || "-"), widths[index] - padding * 2),
      );
      const height = Math.max(
        8,
        Math.max(...linesByCell.map((lines) => lines.length)) * lineHeight +
          padding * 2,
      );
      const previousPage = pdf.getNumberOfPages();
      ensureSpace(height + (isHeader ? 1 : 10));
      if (!isHeader && pdf.getNumberOfPages() !== previousPage)
        drawRow(headings, true);
      let x = margin;
      cells.forEach((_cell, index) => {
        if (isHeader) {
          pdf.setFillColor(36, 90, 57);
          pdf.setTextColor(255, 255, 255);
        } else {
          const shade = rowIndex % 2 === 0 ? 246 : 255;
          pdf.setFillColor(shade, shade, shade);
          pdf.setTextColor(37, 50, 41);
        }
        pdf.setDrawColor(218, 226, 219);
        pdf.rect(x, cursorY, widths[index], height, "FD");
        pdf.text(linesByCell[index], x + padding, cursorY + padding + 2.2);
        x += widths[index];
      });
      cursorY += height;
    };

    drawRow(headings, true);
    values.forEach((row, index) => drawRow(row, false, index));
    cursorY += 8;
  };

  drawTable(
    "Daily delivery details",
    ["Received on", "Scheduled date", "Product", "Time", "Quantity"],
    rows.map((row) => [
      displayDate(row.actualDate),
      displayDate(row.scheduledDate),
      row.productName,
      row.timeSlot,
      `${row.quantity} ${row.unit}`,
    ]),
    [34, 34, 92, 42, contentWidth - 202],
  );

  const totals = new Map<
    string,
    { quantity: number; unit: string; count: number }
  >();
  for (const row of rows) {
    const current = totals.get(row.productName) || {
      quantity: 0,
      unit: row.unit,
      count: 0,
    };
    current.quantity += row.quantity;
    current.count += 1;
    totals.set(row.productName, current);
  }
  drawTable(
    "Product totals",
    ["Product", "Quantity received", "Entries"],
    [...totals.entries()].map(([productName, total]) => [
      productName,
      `${total.quantity} ${total.unit}`,
      String(total.count),
    ]),
    [contentWidth - 100, 65, 35],
  );

  const pageCount = pdf.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(120, 132, 123);
    pdf.text(
      `Prepared from saved delivery records - ${page} / ${pageCount}`,
      pageWidth - margin,
      pageHeight - 7,
      { align: "right" },
    );
  }

  return Buffer.from(pdf.output("arraybuffer"));
}
