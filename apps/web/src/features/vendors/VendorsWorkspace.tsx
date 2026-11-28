import { FormEvent, useEffect, useState } from "react";
import { api, Vendor, VendorInput, VendorList } from "../../api";
import { LoadingState } from "../../components/feedback/LoadingState";

function VendorForm({
  vendor,
  onClose,
  onSaved,
}: {
  vendor: Vendor | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(vendor?.name || "");
  const [phone, setPhone] = useState(vendor?.phone || "");
  const [email, setEmail] = useState(vendor?.email || "");
  const [autoDeliveryMessages, setAutoDeliveryMessages] = useState(
    vendor?.autoDeliveryMessages || false,
  );
  const [deliveryMessageChannel, setDeliveryMessageChannel] = useState<
    VendorInput["deliveryMessageChannel"]
  >(vendor?.deliveryMessageChannel || "whatsapp");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const input: VendorInput = {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        autoDeliveryMessages,
        deliveryMessageChannel,
      };
      if (vendor) await api.updateVendor(vendor._id, input);
      else await api.createVendor(input);
      await onSaved();
      onClose();
    } catch (issue) {
      setError(
        issue instanceof Error ? issue.message : "Unable to save vendor.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <form
        className="quick-modal entry-form vendor-form"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vendor-form-title"
        onSubmit={submit}
      >
        <div className="modal-heading">
          <div>
            <span className="eyebrow">VENDOR DETAILS</span>
            <h2 id="vendor-form-title">
              {vendor ? "Edit vendor" : "Add vendor"}
            </h2>
          </div>
          <button
            type="button"
            className="close-button"
            aria-label="Close vendor form"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <label>
          Vendor name
          <input
            required
            minLength={2}
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          Phone number
          <input
            type="tel"
            maxLength={16}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="+919876543210"
          />
          <small>
            Use the international format to enable SMS or WhatsApp messages.
          </small>
        </label>
        <label>
          Email address (optional)
          <input
            type="email"
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="vendor-message-opt-in">
          <input
            type="checkbox"
            checked={autoDeliveryMessages}
            onChange={(event) => setAutoDeliveryMessages(event.target.checked)}
          />
          <span>
            <strong>Send delivery messages automatically</strong>
            <small>
              Only send when a delivery entry is saved for this vendor.
            </small>
          </span>
        </label>
        {autoDeliveryMessages && (
          <label>
            Send delivery entries by
            <select
              value={deliveryMessageChannel}
              onChange={(event) =>
                setDeliveryMessageChannel(
                  event.target.value as VendorInput["deliveryMessageChannel"],
                )
              }
            >
              <option value="whatsapp">WhatsApp</option>
              <option value="sms">SMS</option>
            </select>
          </label>
        )}
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
          >
            Cancel
          </button>
          <button className="button button-primary" disabled={busy}>
            {busy ? "Saving…" : "Save vendor"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function VendorsWorkspace({ month }: { month: string }) {
  const [list, setList] = useState<VendorList>({
    vendors: [],
    messaging: {
      mode: "mock",
      smsConfigured: false,
      whatsappConfigured: false,
    },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Vendor | null | undefined>(undefined);
  const [reportMonth, setReportMonth] = useState(month);
  const [reportVendorId, setReportVendorId] = useState("");

  useEffect(() => setReportMonth(month), [month]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const result = await api.vendors();
      setList({ vendors: result.data, messaging: result.messaging });
    } catch (issue) {
      setError(
        issue instanceof Error ? issue.message : "Unable to load vendors.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function toggleActive(vendor: Vendor) {
    setError("");
    try {
      await api.updateVendor(vendor._id, { isActive: !vendor.isActive });
      await load();
    } catch (issue) {
      setError(
        issue instanceof Error ? issue.message : "Unable to update vendor.",
      );
    }
  }

  async function sendReport(vendor: Vendor) {
    setReportVendorId(vendor._id);
    setError("");
    setNotice("");
    try {
      const result = await api.sendVendorMonthlyReport(vendor._id, reportMonth);
      setNotice(
        result.data.simulated
          ? `Development preview prepared for ${vendor.name}; no email was sent.`
          : `The ${reportMonth} delivery report was emailed to ${vendor.name}.`,
      );
    } catch (issue) {
      setError(
        issue instanceof Error
          ? issue.message
          : "Unable to send the monthly report.",
      );
    } finally {
      setReportVendorId("");
    }
  }

  const configured = (channel: Vendor["deliveryMessageChannel"]) =>
    list.messaging.mode === "mock" ||
    (channel === "sms"
      ? list.messaging.smsConfigured
      : list.messaging.whatsappConfigured);

  return (
    <section className="vendors-workspace">
      <div className="panel-heading">
        <div>
          <h2>Vendors</h2>
          <p>Manage vendor contacts, delivery messages, and monthly reports.</p>
        </div>
        <button
          className="button button-primary"
          onClick={() => setEditing(null)}
        >
          ＋ Add vendor
        </button>
      </div>
      {list.messaging.mode === "mock" && (
        <div className="feature-limit" role="note">
          Development messaging is simulated. No SMS or WhatsApp messages will
          be sent.
        </div>
      )}
      {list.messaging.mode === "twilio" &&
        !list.messaging.smsConfigured &&
        !list.messaging.whatsappConfigured && (
          <div className="feature-limit" role="note">
            Configure Twilio messaging credentials on the API to send automatic
            delivery messages.
          </div>
        )}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="success-message" role="status">
          {notice}
        </div>
      )}
      <section className="panel vendor-report-toolbar">
        <div>
          <h3>Email a monthly delivery report</h3>
          <p>
            Creates a PDF from this vendor’s saved deliveries for the selected
            month.
          </p>
        </div>
        <label>
          Report month
          <input
            type="month"
            value={reportMonth}
            onChange={(event) =>
              event.target.value && setReportMonth(event.target.value)
            }
          />
        </label>
      </section>
      {loading ? (
        <LoadingState label="Loading vendors…" />
      ) : list.vendors.length ? (
        <div className="vendor-list">
          {list.vendors.map((vendor) => (
            <article
              className={`panel vendor-card${vendor.isActive ? "" : " vendor-card-inactive"}`}
              key={vendor._id}
            >
              <div className="vendor-card-heading">
                <div>
                  <h3>{vendor.name}</h3>
                  <span
                    className={
                      vendor.isActive ? "vendor-active" : "vendor-inactive"
                    }
                  >
                    {vendor.isActive ? "Active" : "Archived"}
                  </span>
                </div>
                <button
                  className="button button-secondary"
                  onClick={() => setEditing(vendor)}
                >
                  Edit
                </button>
              </div>
              <dl className="vendor-contact-list">
                <div>
                  <dt>Phone</dt>
                  <dd>{vendor.phone || "Not provided"}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{vendor.email || "Not provided"}</dd>
                </div>
                <div>
                  <dt>Delivery messages</dt>
                  <dd>
                    {vendor.autoDeliveryMessages
                      ? `Automatic via ${vendor.deliveryMessageChannel}`
                      : "Off"}
                  </dd>
                </div>
              </dl>
              {vendor.autoDeliveryMessages &&
                !configured(vendor.deliveryMessageChannel) && (
                  <small className="vendor-config-warning">
                    Selected message channel is not configured on the API.
                  </small>
                )}
              <div className="vendor-card-actions">
                <button
                  className="button button-primary"
                  disabled={
                    !vendor.isActive || !vendor.email || Boolean(reportVendorId)
                  }
                  onClick={() => void sendReport(vendor)}
                >
                  {reportVendorId === vendor._id
                    ? "Preparing report…"
                    : "Email monthly PDF"}
                </button>
                <button
                  className="button button-secondary"
                  onClick={() => void toggleActive(vendor)}
                >
                  {vendor.isActive ? "Archive" : "Restore"}
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="panel empty-state">
          <strong>No vendors saved</strong>
          <br />
          Add a vendor to assign suppliers to products and deliveries.
        </div>
      )}
      {editing !== undefined && (
        <VendorForm
          vendor={editing}
          onClose={() => setEditing(undefined)}
          onSaved={load}
        />
      )}
    </section>
  );
}
