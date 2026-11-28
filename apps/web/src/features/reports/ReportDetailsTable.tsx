import { ReactNode } from "react";

export interface ReportTableRow {
  key: string;
  cells: ReactNode[];
}

export function ReportDetailsTable({
  headings,
  rows,
  emptyMessage,
}: {
  headings: string[];
  rows: ReportTableRow[];
  emptyMessage: string;
}) {
  if (!rows.length)
    return (
      <div className="empty-state report-empty-state">
        <strong>No records for this report</strong>
        <br />
        {emptyMessage}
      </div>
    );

  return (
    <div className="table-wrap report-table-wrap">
      <table className="report-table">
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading}>{heading}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, index) => (
                <td key={`${row.key}-${index}`} data-label={headings[index]}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
