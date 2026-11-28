import { FormEvent, useRef, useState } from "react";
import { api, Entry } from "../../api";
import { useDialogFocusTrap } from "../../hooks/useDialogFocusTrap";
import { householdDateKey, money } from "../../lib/formatters";

export function ExpensePaymentDialog({
  entry,
  onClose,
  onSaved,
}: {
  entry: Entry;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const dialogRef = useRef<HTMLFormElement>(null);
  const [amount, setAmount] = useState(
    String(entry.outstanding ?? entry.amount),
  );
  const [date, setDate] = useState(householdDateKey(new Date()));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useDialogFocusTrap(dialogRef, onClose);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter a payment amount greater than zero.");
      return;
    }
    if (value > (entry.outstanding ?? entry.amount)) {
      setError("Payment cannot exceed the outstanding balance.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api.recordExpensePayment(entry._id, { amount: value, date, note });
      await onSaved();
      onClose();
    } catch (issue) {
      setError(
        issue instanceof Error ? issue.message : "Unable to record payment.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <form
        ref={dialogRef}
        className="quick-modal expense-payment-form"
        role="dialog"
        aria-modal="true"
        aria-labelledby="expense-payment-title"
        onSubmit={(event) => void submit(event)}
      >
        <div className="modal-heading">
          <div>
            <span className="eyebrow">EXPENSE PAYMENT</span>
            <h2 id="expense-payment-title">Record payment</h2>
            <p>{entry.name}</p>
          </div>
          <button
            type="button"
            className="close-button"
            aria-label="Close payment form"
            disabled={saving}
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <p className="expense-payment-balance">
          Outstanding balance:{" "}
          <strong>{money(entry.outstanding ?? entry.amount)}</strong>
        </p>
        <label>
          Payment amount (₹)
          <input
            autoFocus
            required
            type="number"
            min="0.01"
            max={entry.outstanding ?? entry.amount}
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <label>
          Payment date
          <input
            required
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <label>
          Note (optional)
          <input
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Payment reference or details"
          />
        </label>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </button>
          <button className="button button-primary" disabled={saving}>
            {saving ? "Saving…" : "Save payment"}
          </button>
        </div>
      </form>
    </div>
  );
}
