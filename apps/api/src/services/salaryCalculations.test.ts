import { describe, expect, it } from "vitest";
import { presentStatement, salaryDeductionFor } from "./salaryCalculations.js";

describe("salary deduction policy", () => {
  it.each(["absent", "lop"])(
    "deducts one daily salary rate for %s",
    (status) => {
      expect(salaryDeductionFor(status, 1000 / 30)).toBe(1000 / 30);
    },
  );

  it("deducts only unpaid weekly offs", () => {
    expect(salaryDeductionFor("weekly_off", 100, false)).toBe(100);
    expect(salaryDeductionFor("weekly_off", 100, true)).toBe(0);
  });

  it.each(["present", "pto", "holiday", "pending"])(
    "does not deduct for %s",
    (status) => {
      expect(salaryDeductionFor(status, 100)).toBe(0);
    },
  );
});

describe("finalized salary statement presentation", () => {
  it("uses the locked snapshot and applies later adjustments separately", () => {
    const statement = presentStatement(
      { netPayable: 5000, salaryPayDay: 5 },
      {
        snapshot: { netPayable: 3000, salaryPayDay: 5 },
        finalizedAt: new Date("2026-11-30T10:00:00.000Z"),
        transactions: [
          {
            _id: "payment-1",
            kind: "payment",
            amount: 1000,
            date: "2026-12-01",
          },
          {
            _id: "adjustment-1",
            kind: "adjustment",
            amount: -200,
            date: "2026-12-02",
            reason: "Correction",
          },
        ],
      },
    );

    expect(statement.netPayable).toBe(3000);
    expect(statement.finalized).toBe(true);
    expect(statement.payments).toBe(1000);
    expect(statement.adjustments).toBe(-200);
    expect(statement.amountDue).toBe(1800);
    expect(statement.paymentStatus).toBe("partially_paid");
  });
});
