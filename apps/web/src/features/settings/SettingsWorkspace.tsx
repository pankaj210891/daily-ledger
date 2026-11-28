import { FormEvent, useEffect, useState } from "react";
import { AccountSettings, AccountSettingsPatch } from "../../api";
import { LoadingState } from "../../components/feedback/LoadingState";

export function SettingsWorkspace({
  user,
  email,
  householdId,
  settings,
  loading,
  onSave,
  onSignOut,
}: {
  user: string;
  email: string;
  householdId: string;
  settings?: AccountSettings;
  loading: boolean;
  onSave: (patch: AccountSettingsPatch) => Promise<AccountSettings>;
  onSignOut: () => void;
}) {
  const [name, setName] = useState(user);
  const [theme, setTheme] = useState<AccountSettings["theme"]>("light");
  const [reminders, setReminders] = useState<AccountSettings["reminders"]>({
    pendingEntries: true,
    upcomingPayments: true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!settings) return;
    setName(settings.name);
    setTheme(settings.theme);
    setReminders(settings.reminders);
  }, [settings]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await onSave({ name: name.trim(), theme, reminders });
      setSuccess("Your settings are saved to your account.");
    } catch (issue) {
      setError(
        issue instanceof Error ? issue.message : "Unable to save settings.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-workspace">
      <div className="panel-heading">
        <div>
          <h2>Settings</h2>
          <p>Profile, appearance, and in-app reminders.</p>
        </div>
      </div>
      {loading ? (
        <LoadingState label="Loading account settings…" />
      ) : (
        <>
          <div className="panel settings-account-details">
            <strong>ACCOUNT</strong>
            <span>{settings?.name || user}</span>
            <span>{settings?.email || email}</span>
            <span>Household ID · {settings?.householdId || householdId}</span>
            <small>
              Preferences on this page sync with your account across devices.
            </small>
          </div>
          <form className="settings-form" onSubmit={submit}>
            <section className="panel settings-section">
              <div>
                <h2>Profile</h2>
                <p>Update the name shown in your workspace.</p>
              </div>
              <label className="settings-field" htmlFor="settings-name">
                Display name
                <input
                  id="settings-name"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="settings-field" htmlFor="settings-email">
                Email address
                <input
                  id="settings-email"
                  value={settings?.email || email}
                  readOnly
                />
                <small>Email changes are not available yet.</small>
              </label>
            </section>
            <section className="panel settings-section">
              <div>
                <h2>Appearance</h2>
                <p>Choose the display theme for your account.</p>
              </div>
              <div className="settings-choice-row">
                {(["light", "dark"] as const).map((choice) => (
                  <label key={choice} className="settings-radio-card">
                    <input
                      type="radio"
                      name="theme"
                      value={choice}
                      checked={theme === choice}
                      onChange={() => setTheme(choice)}
                    />
                    <span>
                      <strong>{choice === "light" ? "Light" : "Dark"}</strong>
                      <small>
                        {choice === "light"
                          ? "Bright surfaces"
                          : "Low light surfaces"}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
            </section>
            <section className="panel settings-section">
              <div>
                <h2>In-app reminders</h2>
                <p>
                  Choose which reminders appear in the dashboard and
                  notification menu.
                </p>
              </div>
              <label className="settings-toggle">
                <input
                  type="checkbox"
                  checked={reminders.pendingEntries}
                  onChange={(event) =>
                    setReminders((current) => ({
                      ...current,
                      pendingEntries: event.target.checked,
                    }))
                  }
                />
                <span>
                  <strong>Pending entries</strong>
                  <small>Show ledger items that still need attention.</small>
                </span>
              </label>
              <label className="settings-toggle">
                <input
                  type="checkbox"
                  checked={reminders.upcomingPayments}
                  onChange={(event) =>
                    setReminders((current) => ({
                      ...current,
                      upcomingPayments: event.target.checked,
                    }))
                  }
                />
                <span>
                  <strong>Upcoming payments</strong>
                  <small>
                    Show household expenses, bills, and salary balances.
                  </small>
                </span>
              </label>
              <p className="settings-note">
                Reminders are shown inside Daily Ledger only. The app does not
                send email or push notifications.
              </p>
            </section>
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            {success && (
              <div className="success-message" role="status">
                {success}
              </div>
            )}
            <div className="settings-actions">
              <button className="button button-primary" disabled={busy}>
                {busy ? "Saving…" : "Save settings"}
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={onSignOut}
              >
                Sign out
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
