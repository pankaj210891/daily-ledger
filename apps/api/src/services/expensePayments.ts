export type ExpensePaymentStatus = "unpaid" | "partially_paid" | "paid";

export function isCurrencyAmount(value: number) {
  return (
    Number.isFinite(value) &&
    Math.abs(value * 100 - Math.round(value * 100)) < 1e-6
  );
}

export function canRecordExpensePayment(amount: number, outstanding: number) {
  return amount > 0 && isCurrencyAmount(amount) && amount <= outstanding;
}

export function expensePaymentSummary(amount: number, paidAmount: number) {
  const total = Math.round((amount + Number.EPSILON) * 100) / 100;
  const paid = Math.min(
    total,
    Math.max(0, Math.round((paidAmount + Number.EPSILON) * 100) / 100),
  );
  const outstanding = Math.max(0, Math.round((total - paid) * 100) / 100);

  return {
    paidAmount: paid,
    outstanding,
    paymentStatus: (outstanding === 0
      ? "paid"
      : paid > 0
        ? "partially_paid"
        : "unpaid") as ExpensePaymentStatus,
  };
}

export function presentExpense<T extends Record<string, any>>(entry: T): T {
  if (entry.type !== "expense") return entry;
  const legacyPaidAmount = entry.status === "paid" ? entry.amount : 0;
  const summary = expensePaymentSummary(
    entry.amount || 0,
    entry.paidAmount ?? legacyPaidAmount,
  );
  return {
    ...entry,
    ...summary,
    payments: entry.payments || [],
  };
}
