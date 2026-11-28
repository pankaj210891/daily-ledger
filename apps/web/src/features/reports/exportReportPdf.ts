import { jsPDF } from "jspdf";

export interface PdfReportTable {
  title: string;
  headings: string[];
  rows: string[][];
  emptyMessage?: string;
}

export interface PdfReport {
  title: string;
  period: string;
  filename: string;
  summary?: string[];
  tables: PdfReportTable[];
}

const normalizeCell = (value: string) =>
  value
    .replace(/₹/g, "INR ")
    .replace(/[·•]/g, " - ")
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

export function exportReportPdf(report: PdfReport) {
  const landscape = report.tables.some((table) => table.headings.length > 5);
  const pdf = new jsPDF({
    orientation: landscape ? "landscape" : "portrait",
    unit: "mm",
    format: "a4",
  });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 13;
  const contentWidth = pageWidth - margin * 2;
  let cursorY = margin;

  const writePageHeading = (continued = false) => {
    pdf.setTextColor(24, 60, 43);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(17);
    pdf.text("Daily Ledger", margin, cursorY);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(91, 105, 95);
    pdf.setFontSize(9);
    pdf.text(
      `${report.title} | ${report.period}${continued ? " | continued" : ""}`,
      margin,
      cursorY + 6,
    );
    cursorY += 13;
  };

  const nextPage = () => {
    pdf.addPage();
    cursorY = margin;
    writePageHeading(true);
  };

  const ensureSpace = (height: number) => {
    if (cursorY + height > pageHeight - margin - 8) nextPage();
  };

  writePageHeading();
  if (report.summary?.length) {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.setTextColor(48, 64, 53);
    for (const item of report.summary) {
      const lines = pdf.splitTextToSize(normalizeCell(item), contentWidth);
      ensureSpace(lines.length * 4.5 + 2);
      pdf.text(lines, margin, cursorY);
      cursorY += lines.length * 4.5 + 1.5;
    }
    cursorY += 2;
  }

  for (const table of report.tables) {
    ensureSpace(14);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.setTextColor(34, 57, 42);
    pdf.text(table.title, margin, cursorY);
    cursorY += 6;

    const columnWidth = contentWidth / table.headings.length;
    const cellPadding = 2;
    const fontSize = table.headings.length > 6 ? 7 : 8;
    const lineHeight = fontSize * 0.48;

    const drawRow = function (
      values: string[],
      header = false,
      rowIndex = 0,
    ): void {
      pdf.setFont("helvetica", header ? "bold" : "normal");
      pdf.setFontSize(fontSize);
      const linesByCell = values.map((value) =>
        pdf.splitTextToSize(
          normalizeCell(value || "—"),
          columnWidth - cellPadding * 2,
        ),
      );
      const rowHeight = Math.max(
        8,
        Math.max(...linesByCell.map((lines) => lines.length)) * lineHeight +
          cellPadding * 2,
      );
      const startingPage = pdf.getNumberOfPages();
      ensureSpace(rowHeight + (header ? 1 : 11));
      if (!header && pdf.getNumberOfPages() !== startingPage)
        drawRow(table.headings, true);
      values.forEach((_value, index) => {
        const x = margin + index * columnWidth;
        if (header) {
          pdf.setFillColor(36, 90, 57);
          pdf.setTextColor(255, 255, 255);
        } else {
          pdf.setFillColor(
            rowIndex % 2 ? 255 : 244,
            rowIndex % 2 ? 255 : 247,
            rowIndex % 2 ? 255 : 244,
          );
          pdf.setTextColor(37, 50, 41);
        }
        pdf.setDrawColor(218, 226, 219);
        pdf.rect(x, cursorY, columnWidth, rowHeight, "FD");
        pdf.text(
          linesByCell[index],
          x + cellPadding,
          cursorY + cellPadding + fontSize * 0.28,
        );
      });
      cursorY += rowHeight;
    };

    drawRow(table.headings, true);
    if (table.rows.length) {
      table.rows.forEach((row, index) => drawRow(row, false, index));
    } else {
      drawRow([table.emptyMessage || "No records for this period"], false);
    }
    cursorY += 7;
  }

  const pageCount = pdf.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(120, 132, 123);
    pdf.text(
      `Generated from saved household records - ${page} / ${pageCount}`,
      pageWidth - margin,
      pageHeight - 7,
      { align: "right" },
    );
  }

  pdf.save(`${report.filename}.pdf`);
}
