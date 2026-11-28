import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  AttendanceRecord,
  MonthlyBill,
  SalaryCalculation,
  ScheduledDelivery,
  StaffMember,
} from "../../api";

export interface ReportData {
  bill: MonthlyBill | null;
  deliveries: ScheduledDelivery[];
  attendance: AttendanceRecord[];
  salaries: SalaryCalculation[];
  staff: StaffMember[];
}

const emptyReportData: ReportData = {
  bill: null,
  deliveries: [],
  attendance: [],
  salaries: [],
  staff: [],
};

export function useReportData(month: string) {
  const [data, setData] = useState(emptyReportData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");
    setData(emptyReportData);
    try {
      const bill = await api.bill(month);
      const [deliveries, attendance, salaryResult, staff] = await Promise.all([
        api.scheduledDeliveries(bill.from, bill.to),
        api.attendance(month),
        api.salaries(month),
        api.staff(),
      ]);
      if (requestId.current === currentRequest)
        setData({
          bill,
          deliveries,
          attendance,
          salaries: salaryResult.statements,
          staff,
        });
    } catch (issue) {
      if (requestId.current === currentRequest)
        setError(
          issue instanceof Error ? issue.message : "Unable to load report data",
        );
    } finally {
      if (requestId.current === currentRequest) setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
    return () => {
      requestId.current += 1;
    };
  }, [load]);

  return { data, loading, error, reload: load };
}
