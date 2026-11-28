import { Entry } from "../../api";
import { dateLabel, householdDateKey, money } from "../../lib/formatters";

export function UpcomingPayments({
  entries,
  onPay,
}: {
  entries: Entry[];
  onPay: (entry: Entry) => void;
}) {
  const today = householdDateKey(new Date());
  const upcoming = entries
    .filter((e) => ["bill", "salary", "expense"].includes(e.type))
    .filter(
      (e) =>
        e.status !== "paid" &&
        (["pending", "upcoming"].includes(e.status) ||
          Boolean(e.dueDate && householdDateKey(e.dueDate) >= today)),
    )
    .sort(
      (a, b) =>
        new Date(a.dueDate || a.date).getTime() -
        new Date(b.dueDate || b.date).getTime(),
    )
    .slice(0, 4);
  return (
    <section className="panel reminders-panel">
      <div className="panel-heading">
        <div>
          <h2>Upcoming payments</h2>
          <p>Bills, expenses, and salary entries with a balance due</p>
        </div>
        <span className="reminder-count">{upcoming.length} due</span>
      </div>
      {upcoming.length ? (
        <div className="upcoming-list">
          {upcoming.map((e) => (
            <div className="upcoming-item" key={e._id}>
              <span className="upcoming-symbol">₹</span>
              <div className="upcoming-copy">
                <strong>{e.name}</strong>
                <small>
                  {e.type === "salary"
                    ? "Salary"
                    : e.type === "expense"
                      ? e.recurringExpenseId
                        ? "Recurring expense"
                        : "Expense"
                      : e.category}{" "}
                  · {dateLabel(e.dueDate || e.date)}
                </small>
              </div>
              <div className="upcoming-total">
                <strong>
                  {money(
                    e.type === "expense"
                      ? (e.outstanding ?? e.amount - (e.paidAmount || 0))
                      : e.amount,
                  )}
                </strong>
                <button onClick={() => onPay(e)}>
                  {e.type === "expense" ? "Record payment" : "Mark paid"}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="upcoming-empty">
          <span>✓</span>
          <strong>All clear for now</strong>
          <p>Upcoming bills and salaries will appear here.</p>
        </div>
      )}
    </section>
  );
}
