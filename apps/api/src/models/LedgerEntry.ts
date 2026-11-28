import mongoose, { Schema } from "mongoose";

const expensePaymentSchema = new Schema(
  {
    amount: { type: Number, required: true, min: 0.01 },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    note: { type: String, trim: true, maxlength: 500, default: "" },
  },
  { timestamps: true },
);

const ledgerEntrySchema = new Schema(
  {
    householdId: {
      type: Schema.Types.ObjectId,
      ref: "Household",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        "delivery",
        "product",
        "expense",
        "bill",
        "staff",
        "attendance",
        "salary",
      ],
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, trim: true, maxlength: 80, default: "General" },
    amount: { type: Number, min: 0, default: 0 },
    quantity: { type: Number, min: 0, default: 0 },
    unit: { type: String, trim: true, maxlength: 30, default: "" },
    date: { type: Date, required: true, default: Date.now },
    dueDate: { type: Date },
    status: {
      type: String,
      enum: ["recorded", "pending", "paid", "upcoming", "present", "absent"],
      default: "recorded",
    },
    notes: { type: String, trim: true, maxlength: 1000, default: "" },
    paidAmount: { type: Number, min: 0 },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "partially_paid", "paid"],
    },
    payments: { type: [expensePaymentSchema], default: undefined },
    recurringExpenseId: {
      type: Schema.Types.ObjectId,
      ref: "RecurringExpense",
    },
    recurrenceKey: { type: String },
  },
  { timestamps: true },
);

ledgerEntrySchema.index({ householdId: 1, type: 1, date: -1 });
ledgerEntrySchema.index(
  { householdId: 1, recurrenceKey: 1 },
  {
    unique: true,
    partialFilterExpression: { recurrenceKey: { $type: "string" } },
  },
);
export const LedgerEntry =
  mongoose.models.LedgerEntry ||
  mongoose.model("LedgerEntry", ledgerEntrySchema);
