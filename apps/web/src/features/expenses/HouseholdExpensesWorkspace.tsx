import { useMemo, useState } from "react";
import { Entry } from "../../api";
import { LoadingState } from "../../components/feedback/LoadingState";
import { dateLabel, householdMonthKey, money } from "../../lib/formatters";
import { EntryTable } from "../entries/EntryTable";
import { ExpensePaymentDialog } from "./ExpensePaymentDialog";
import { RecurringExpensesPanel } from "./RecurringExpensesPanel";

function paidAmount(entry: Entry) {
  return entry.paidAmount ?? (entry.status === "paid" ? entry.amount : 0);
}

function outstanding(entry: Entry) {
  return entry.outstanding ?? Math.max(0, entry.amount - paidAmount(entry));
}

export function HouseholdExpensesWorkspace({
  entries,
  allExpenses,
  monthEntries,
  month,
  loading,
  onAdd,
  onEdit,
  onRemove,
  onReload,
}: {
  entries: Entry[];
  allExpenses: Entry[];
  monthEntries: Entry[];
  month: string;
  loading: boolean;
  onAdd: () => void;
  onEdit: (entry: Entry) => void;
  onRemove: (entry: Entry) => void;
  onReload: () => Promise<void>;
}) {
  const [paymentEntry, setPaymentEntry] = useState<Entry | null>(null);
  const monthTotal = useMemo(
    () => monthEntries.reduce((sum, entry) => sum + entry.amount, 0),
    [monthEntries],
  );
  const monthPaid = useMemo(
    () =>
      allExpenses.reduce((sum, entry) => {
        const payments = entry.payments || [];
        const paidInMonth = payments
          .filter((payment) => householdMonthKey(payment.date) === month)
          .reduce((paymentTotal, payment) => paymentTotal + payment.amount, 0);
        const legacyPaidInMonth =
          !payments.length &&
          entry.status === "paid" &&
          householdMonthKey(entry.date) === month
            ? entry.amount
            : 0;
        return sum + paidInMonth + legacyPaidInMonth;
      }, 0),
    [allExpenses, month],
  );
  const monthOutstanding = useMemo(
    () => monthEntries.reduce((sum, entry) => sum + outstanding(entry), 0),
    [monthEntries],
  );
  const paymentsThisMonth = allExpenses
    .flatMap((entry) =>
      (entry.payments || [])
        .filter((payment) => householdMonthKey(payment.date) === month)
        .map((payment) => ({ entry, payment })),
    )
    .sort((a, b) => b.payment.date.localeCompare(a.payment.date));
  const outstandingEntries = [...allExpenses]
    .filter((entry) => outstanding(entry) > 0)
    .sort((a, b) => (a.dueDate || a.date).localeCompare(b.dueDate || b.date));

  return (
    <div className="household-expenses-workspace">
      <RecurringExpensesPanel month={month} onReload={onReload} />
      <section className="panel expense-month-summary">
        <div className="panel-heading">
          <div>
            <h2>{month} expenses</h2>
            <p>One-time and recurring expenses for the selected month.</p>
          </div>
          <button className="button button-primary" onClick={onAdd}>
            ＋ Add expense
          </button>
        </div>
        <div className="expense-summary-grid">
          <article>
            <span>Total expenses</span>
            <strong>{money(monthTotal)}</strong>
          </article>
          <article>
            <span>Payments this month</span>
            <strong>{money(monthPaid)}</strong>
          </article>
          <article>
            <span>Outstanding in selected month</span>
            <strong>{money(monthOutstanding)}</strong>
          </article>
        </div>
      </section>

      <section className="panel expense-outstanding-panel">
        <div className="panel-heading">
          <div>
            <h2>Outstanding payments</h2>
            <p>
              Record full or partial payments and keep the remaining balance
              visible.
            </p>
          </div>
        </div>
        {loading ? (
          <LoadingState label="Loading outstanding expenses…" />
        ) : outstandingEntries.length ? (
          <div className="expense-outstanding-list">
            {outstandingEntries.map((entry) => (
              <article key={entry._id}>
                <div>
                  <strong>{entry.name}</strong>
                  <small>
                    {entry.category || "General"} ·{" "}
                    {entry.recurringExpenseId ? "Recurring" : "One-time"}
                    {entry.dueDate
                      ? ` · Due ${entry.dueDate.slice(0, 10)}`
                      : ""}
                  </small>
                  <small>
                    Paid {money(paidAmount(entry))} of {money(entry.amount)}
                  </small>
                </div>
                <div className="expense-outstanding-action">
                  <strong>{money(outstanding(entry))} due</strong>
                  <button
                    className="button button-secondary"
                    onClick={() => setPaymentEntry(entry)}
                  >
                    Record payment
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">No outstanding household expenses.</div>
        )}
      </section>

      <section className="panel expense-month-payments">
        <div className="panel-heading">
          <div>
            <h2>Payments recorded in {month}</h2>
            <p>
              Payment dates can differ from the month an expense was incurred.
            </p>
          </div>
          <strong>{money(monthPaid)}</strong>
        </div>
        {paymentsThisMonth.length ? (
          <div className="expense-outstanding-list">
            {paymentsThisMonth.map(({ entry, payment }) => (
              <article key={`${entry._id}-${payment._id}`}>
                <div>
                  <strong>{entry.name}</strong>
                  <small>
                    {entry.recurringExpenseId ? "Recurring" : "One-time"} ·{" "}
                    {dateLabel(payment.date)}
                  </small>
                  {payment.note && <small>{payment.note}</small>}
                </div>
                <strong>{money(payment.amount)}</strong>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">No payments recorded in {month}.</div>
        )}
      </section>

      <section className="panel transactions-panel module-ledger">
        <div className="panel-heading">
          <div>
            <h2>Expense ledger</h2>
            <p>
              {entries.length} matching expense{" "}
              {entries.length === 1 ? "record" : "records"}.
            </p>
          </div>
        </div>
        {loading ? (
          <LoadingState label="Loading household expenses…" />
        ) : (
          <EntryTable
            entries={entries}
            edit={onEdit}
            remove={onRemove}
            onRecordPayment={setPaymentEntry}
          />
        )}
      </section>
      {paymentEntry && (
        <ExpensePaymentDialog
          entry={paymentEntry}
          onClose={() => setPaymentEntry(null)}
          onSaved={onReload}
        />
      )}
    </div>
  );
}

export function expenseEntriesForMonth(entries: Entry[], month: string) {
  return entries.filter(
    (entry) =>
      entry.type === "expense" && householdMonthKey(entry.date) === month,
  );
}
