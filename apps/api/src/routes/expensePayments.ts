import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { householdTodayKey, isDateKey } from "../lib/dateKeys.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import {
  canRecordExpensePayment,
  expensePaymentSummary,
  isCurrencyAmount,
  presentExpense,
} from "../services/expensePayments.js";

const router = Router({ mergeParams: true });
const paymentSchema = z
  .object({
    amount: z.coerce
      .number()
      .finite()
      .positive()
      .max(100000000)
      .refine(isCurrencyAmount, "Amount must be in paise increments"),
    date: z.string().refine(isDateKey, "Use a valid YYYY-MM-DD date"),
    note: z.string().trim().max(500).optional().default(""),
  })
  .strict();

router.post("/", async (req, res, next) => {
  try {
    const entryId = (req.params as Record<string, string>).id;
    if (!mongoose.isValidObjectId(entryId))
      return res
        .status(400)
        .json({ error: { code: "INVALID_ID", message: "Invalid entry id" } });
    const input = paymentSchema.parse(req.body);
    const entry = await LedgerEntry.findOne({
      _id: entryId,
      householdId: req.auth!.householdId,
      type: "expense",
    });
    if (!entry)
      return res.status(404).json({
        error: { code: "EXPENSE_NOT_FOUND", message: "Expense not found" },
      });

    const priorPaid =
      entry.paidAmount ?? (entry.status === "paid" ? entry.amount : 0);
    const current = expensePaymentSummary(entry.amount, priorPaid);
    if (!canRecordExpensePayment(input.amount, current.outstanding))
      return res.status(400).json({
        error: {
          code: "PAYMENT_EXCEEDS_BALANCE",
          message: "Payment cannot exceed the outstanding expense balance",
        },
      });

    const nextPaid =
      Math.round((priorPaid + input.amount + Number.EPSILON) * 100) / 100;
    const next = expensePaymentSummary(entry.amount, nextPaid);
    const dueDate = (entry.dueDate || entry.date).toISOString().slice(0, 10);
    const nextStatus =
      next.paymentStatus === "paid"
        ? "paid"
        : dueDate > householdTodayKey()
          ? "upcoming"
          : "pending";
    const updated = await LedgerEntry.findOneAndUpdate(
      {
        _id: entry._id,
        householdId: req.auth!.householdId,
        amount: entry.amount,
        status: { $ne: "paid" },
        $or: [
          { paidAmount: entry.paidAmount ?? 0 },
          { paidAmount: { $exists: false } },
        ],
      },
      {
        $set: {
          paidAmount: next.paidAmount,
          paymentStatus: next.paymentStatus,
          status: nextStatus,
        },
        $push: { payments: input },
      },
      { new: true, runValidators: true },
    );
    if (!updated)
      return res.status(409).json({
        error: {
          code: "EXPENSE_CHANGED",
          message:
            "This expense changed while the payment was being recorded. Reload and try again.",
        },
      });
    res.status(201).json({ data: presentExpense(updated.toObject() as any) });
  } catch (error) {
    next(error);
  }
});

export default router;
