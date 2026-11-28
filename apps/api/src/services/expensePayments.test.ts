import { describe, expect, it } from "vitest";
import {
  canRecordExpensePayment,
  expensePaymentSummary,
  presentExpense,
} from "./expensePayments.js";

describe("expense payment summary", () => {
  it("reports the unpaid balance", () => {
    expect(expensePaymentSummary(1250, 0)).toEqual({
      paidAmount: 0,
      outstanding: 1250,
      paymentStatus: "unpaid",
    });
  });

  it("tracks partial payments and rounds to paise", () => {
    expect(expensePaymentSummary(1250, 450.125)).toEqual({
      paidAmount: 450.13,
      outstanding: 799.87,
      paymentStatus: "partially_paid",
    });
  });

  it("caps the settled amount at the expense total", () => {
    expect(expensePaymentSummary(100, 125)).toEqual({
      paidAmount: 100,
      outstanding: 0,
      paymentStatus: "paid",
    });
  });

  it("accepts partial payments in paise up to the remaining balance", () => {
    expect(canRecordExpensePayment(25.5, 100)).toBe(true);
    expect(canRecordExpensePayment(100.01, 100)).toBe(false);
    expect(canRecordExpensePayment(10.001, 100)).toBe(false);
  });

  it("preserves legacy paid expense status when presenting old records", () => {
    expect(
      presentExpense({ type: "expense", amount: 100, status: "paid" }),
    ).toMatchObject({
      paidAmount: 100,
      outstanding: 0,
      paymentStatus: "paid",
      payments: [],
    });
  });
});
