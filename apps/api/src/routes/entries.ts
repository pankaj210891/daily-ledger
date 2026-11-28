import { Router } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/auth.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { householdTodayKey } from "../lib/dateKeys.js";
import {
  expensePaymentSummary,
  isCurrencyAmount,
  presentExpense,
} from "../services/expensePayments.js";
import expensePaymentsRouter from "./expensePayments.js";

const router = Router();
const types = [
  "delivery",
  "product",
  "expense",
  "bill",
  "staff",
  "attendance",
  "salary",
] as const;
const statuses = [
  "recorded",
  "pending",
  "paid",
  "upcoming",
  "present",
  "absent",
] as const;
const inputSchema = z
  .object({
    type: z.enum(types),
    name: z.string().trim().min(1).max(120),
    category: z.string().trim().max(80).optional(),
    amount: z.coerce.number().finite().min(0).optional(),
    quantity: z.coerce.number().finite().min(0).optional(),
    unit: z.string().trim().max(30).optional(),
    date: z.coerce.date().optional(),
    dueDate: z.coerce.date().optional(),
    status: z.enum(statuses).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();
const idOk = (id: string) => mongoose.isValidObjectId(id);
router.use(requireAuth);
router.use("/:id/payments", expensePaymentsRouter);
router.get("/", async (req, res, next) => {
  try {
    const type = req.query.type
      ? z.enum(types).safeParse(req.query.type)
      : undefined;
    if (type && !type.success)
      return res.status(400).json({
        error: { code: "VALIDATION_ERROR", message: "Unknown entry type" },
      });
    const rows = await LedgerEntry.find({
      householdId: req.auth!.householdId,
      ...(type?.success ? { type: type.data } : {}),
    })
      .sort({ date: -1, createdAt: -1 })
      .limit(500)
      .lean();
    res.json({ data: rows.map((row) => presentExpense(row as any)) });
  } catch (e) {
    next(e);
  }
});
router.post("/", async (req, res, next) => {
  try {
    const input = inputSchema.parse(req.body);
    if (
      input.type === "expense" &&
      (!input.amount || input.amount <= 0 || !isCurrencyAmount(input.amount))
    ) {
      return res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Expense amount must be positive and in paise increments",
        },
      });
    }
    if (input.type === "expense" && input.status === "paid") {
      return res.status(400).json({
        error: {
          code: "PAYMENT_RECORD_REQUIRED",
          message: "Record an expense payment to mark it paid",
        },
      });
    }
    if (
      input.type === "expense" &&
      input.dueDate &&
      (input.status === undefined || input.status === "recorded")
    ) {
      input.status =
        input.dueDate.toISOString().slice(0, 10) > householdTodayKey()
          ? "upcoming"
          : "pending";
    }
    const row = await LedgerEntry.create({
      ...input,
      ...(input.type === "expense"
        ? { paidAmount: 0, paymentStatus: "unpaid", payments: [] }
        : {}),
      householdId: req.auth!.householdId,
    });
    res.status(201).json({ data: presentExpense(row.toObject() as any) });
  } catch (e) {
    next(e);
  }
});
router.patch("/:id", async (req, res, next) => {
  try {
    if (!idOk(req.params.id))
      return res
        .status(400)
        .json({ error: { code: "INVALID_ID", message: "Invalid entry id" } });
    const input = inputSchema.partial().omit({ type: true }).parse(req.body);
    const existing = await LedgerEntry.findOne({
      _id: req.params.id,
      householdId: req.auth!.householdId,
    });
    if (!existing)
      return res
        .status(404)
        .json({ error: { code: "NOT_FOUND", message: "Entry not found" } });
    let expensePaymentUpdate: Record<string, unknown> = {};
    if (existing.type === "expense") {
      const paidAmount =
        existing.paidAmount ??
        (existing.status === "paid" ? existing.amount : 0);
      if (input.status === "paid")
        return res.status(400).json({
          error: {
            code: "PAYMENT_RECORD_REQUIRED",
            message: "Record an expense payment to update its paid status",
          },
        });
      if (
        input.amount !== undefined &&
        (input.amount <= 0 || !isCurrencyAmount(input.amount))
      )
        return res.status(400).json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Expense amount must be positive and in paise increments",
          },
        });
      if (input.amount !== undefined && input.amount < paidAmount)
        return res.status(400).json({
          error: {
            code: "AMOUNT_BELOW_PAID",
            message:
              "Expense amount cannot be lower than payments already recorded",
          },
        });
      const summary = expensePaymentSummary(
        input.amount ?? existing.amount,
        paidAmount,
      );
      expensePaymentUpdate = {
        paidAmount: summary.paidAmount,
        paymentStatus: summary.paymentStatus,
      };
      if (summary.paymentStatus === "paid") {
        expensePaymentUpdate.status = "paid";
      } else if (
        existing.status === "paid" ||
        (input.dueDate !== undefined && input.status === undefined)
      ) {
        expensePaymentUpdate.status =
          (input.dueDate || existing.dueDate || existing.date)
            .toISOString()
            .slice(0, 10) > householdTodayKey()
            ? "upcoming"
            : "pending";
      }
    }
    const updateFilter: Record<string, any> = {
      _id: req.params.id,
      householdId: req.auth!.householdId,
    };
    if (existing.type === "expense") {
      updateFilter.$and = [
        { amount: existing.amount },
        {
          $or: [{ status: existing.status }, { status: { $exists: false } }],
        },
        {
          $or: [
            { paidAmount: existing.paidAmount ?? 0 },
            { paidAmount: { $exists: false } },
          ],
        },
      ];
    }
    const row = await LedgerEntry.findOneAndUpdate(
      updateFilter,
      { $set: { ...input, ...expensePaymentUpdate } },
      { new: true, runValidators: true },
    );
    if (!row && existing.type === "expense")
      return res.status(409).json({
        error: {
          code: "EXPENSE_CHANGED",
          message:
            "This expense changed while it was being edited. Reload and try again.",
        },
      });
    if (!row)
      return res
        .status(404)
        .json({ error: { code: "NOT_FOUND", message: "Entry not found" } });
    res.json({ data: presentExpense(row.toObject() as any) });
  } catch (e) {
    next(e);
  }
});
router.delete("/:id", async (req, res, next) => {
  try {
    if (!idOk(req.params.id))
      return res
        .status(400)
        .json({ error: { code: "INVALID_ID", message: "Invalid entry id" } });
    const row = await LedgerEntry.findOne({
      _id: req.params.id,
      householdId: req.auth!.householdId,
    });
    if (!row)
      return res
        .status(404)
        .json({ error: { code: "NOT_FOUND", message: "Entry not found" } });
    if (row.type === "expense" && (row.paidAmount || row.status === "paid")) {
      return res.status(409).json({
        error: {
          code: "PAYMENT_HISTORY_EXISTS",
          message: "An expense with payment history cannot be deleted",
        },
      });
    }
    const deleteFilter: Record<string, any> = {
      _id: row._id,
      householdId: req.auth!.householdId,
    };
    if (row.type === "expense") {
      deleteFilter.$and = [
        { $or: [{ paidAmount: 0 }, { paidAmount: { $exists: false } }] },
        { $or: [{ payments: { $exists: false } }, { payments: { $size: 0 } }] },
        { status: { $ne: "paid" } },
      ];
    }
    const deleted = await LedgerEntry.findOneAndDelete(deleteFilter);
    if (!deleted)
      return res.status(409).json({
        error: {
          code: "PAYMENT_HISTORY_EXISTS",
          message: "This expense changed and can no longer be deleted",
        },
      });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

export default router;
