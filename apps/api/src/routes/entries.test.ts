import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../middleware/errors.js";

const models = vi.hoisted(() => ({
  findOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  findOneAndDelete: vi.fn(),
}));

vi.mock("../middleware/auth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.auth = { userId: "user-1", householdId: "household-1", role: "owner" };
    next();
  },
}));

vi.mock("../models/LedgerEntry.js", () => ({ LedgerEntry: models }));

import entriesRouter from "./entries.js";

const entryId = "507f1f77bcf86cd799439011";

function app() {
  const server = express();
  server.use(express.json());
  server.use("/entries", entriesRouter);
  server.use(errorHandler);
  return server;
}

function expense(overrides: Record<string, unknown> = {}) {
  return {
    _id: entryId,
    type: "expense",
    amount: 100,
    paidAmount: 20,
    paymentStatus: "partially_paid",
    payments: [],
    status: "pending",
    date: new Date("2026-11-01T00:00:00.000Z"),
    ...overrides,
  };
}

describe("household expense payments API", () => {
  beforeEach(() => vi.resetAllMocks());

  it("records a partial payment and returns the new outstanding balance", async () => {
    const row = expense({
      paidAmount: 50,
      payments: [
        { _id: "payment-1", amount: 30, date: "2026-11-02", note: "Cash" },
      ],
    });
    models.findOne.mockResolvedValue(expense());
    models.findOneAndUpdate.mockResolvedValue({ toObject: () => row });

    const response = await request(app())
      .post(`/entries/${entryId}/payments`)
      .send({ amount: 30, date: "2026-11-02", note: "Cash" });

    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      paidAmount: 50,
      outstanding: 50,
      paymentStatus: "partially_paid",
    });
    expect(models.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: "household-1",
        amount: 100,
        status: { $ne: "paid" },
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          paidAmount: 50,
          paymentStatus: "partially_paid",
        }),
        $push: expect.objectContaining({
          payments: { amount: 30, date: "2026-11-02", note: "Cash" },
        }),
      }),
      expect.any(Object),
    );
  });

  it("rejects payments above the current outstanding balance", async () => {
    models.findOne.mockResolvedValue(expense());

    const response = await request(app())
      .post(`/entries/${entryId}/payments`)
      .send({ amount: 80.01, date: "2026-11-02" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("PAYMENT_EXCEEDS_BALANCE");
    expect(models.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("marks the expense paid when the remaining balance is settled", async () => {
    const row = expense({
      paidAmount: 100,
      paymentStatus: "paid",
      status: "paid",
      payments: [
        { _id: "payment-1", amount: 80, date: "2026-11-02", note: "Transfer" },
      ],
    });
    models.findOne.mockResolvedValue(expense());
    models.findOneAndUpdate.mockResolvedValue({ toObject: () => row });

    const response = await request(app())
      .post(`/entries/${entryId}/payments`)
      .send({ amount: 80, date: "2026-11-02", note: "Transfer" });

    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      paidAmount: 100,
      outstanding: 0,
      paymentStatus: "paid",
      status: "paid",
    });
  });

  it("rejects payment values more precise than paise", async () => {
    const response = await request(app())
      .post(`/entries/${entryId}/payments`)
      .send({ amount: 10.001, date: "2026-11-02" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(models.findOne).not.toHaveBeenCalled();
  });

  it("returns a conflict if the expense changed during the payment", async () => {
    models.findOne.mockResolvedValue(expense());
    models.findOneAndUpdate.mockResolvedValue(null);

    const response = await request(app())
      .post(`/entries/${entryId}/payments`)
      .send({ amount: 30, date: "2026-11-02" });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("EXPENSE_CHANGED");
  });

  it("does not delete an expense with payment history", async () => {
    models.findOne.mockResolvedValue(expense());

    const response = await request(app()).delete(`/entries/${entryId}`);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("PAYMENT_HISTORY_EXISTS");
    expect(models.findOneAndDelete).not.toHaveBeenCalled();
  });

  it("rejects reducing an expense below its recorded payments", async () => {
    models.findOne.mockResolvedValue(expense());

    const response = await request(app())
      .patch(`/entries/${entryId}`)
      .send({ amount: 19.99 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("AMOUNT_BELOW_PAID");
    expect(models.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("rejects marking an expense paid without a payment record", async () => {
    models.findOne.mockResolvedValue(expense());

    const response = await request(app())
      .patch(`/entries/${entryId}`)
      .send({ status: "paid" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("PAYMENT_RECORD_REQUIRED");
    expect(models.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("rejects stale expense edits instead of overwriting a concurrent payment", async () => {
    models.findOne.mockResolvedValue(expense());
    models.findOneAndUpdate.mockResolvedValue(null);

    const response = await request(app())
      .patch(`/entries/${entryId}`)
      .send({ amount: 120 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("EXPENSE_CHANGED");
  });
});
