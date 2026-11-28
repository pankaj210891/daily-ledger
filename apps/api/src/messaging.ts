import { env } from "./config.js";

export type DeliveryMessageChannel = "whatsapp" | "sms";
export type DeliveryMessageResult =
  | { status: "sent"; messageId?: string }
  | { status: "simulated" }
  | { status: "not_configured" }
  | { status: "failed" };

export function deliveryMessageMode() {
  return (
    env.MESSAGE_DELIVERY_MODE ||
    (env.NODE_ENV === "production" ? "twilio" : "mock")
  );
}

export function isDeliveryMessageConfigured(channel: DeliveryMessageChannel) {
  if (deliveryMessageMode() === "mock") return true;
  const sender =
    channel === "whatsapp" ? env.TWILIO_WHATSAPP_FROM : env.TWILIO_SMS_FROM;
  return Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && sender);
}

export async function sendDeliveryMessage({
  channel,
  phone,
  message,
  templateVariables,
}: {
  channel: DeliveryMessageChannel;
  phone: string;
  message: string;
  templateVariables: Record<string, string>;
}): Promise<DeliveryMessageResult> {
  if (deliveryMessageMode() === "mock") {
    console.info("Vendor delivery message simulated in development mode.");
    return { status: "simulated" };
  }
  if (!isDeliveryMessageConfigured(channel))
    return { status: "not_configured" };

  const sender =
    channel === "whatsapp"
      ? `whatsapp:${env.TWILIO_WHATSAPP_FROM}`
      : env.TWILIO_SMS_FROM!;
  const recipient = channel === "whatsapp" ? `whatsapp:${phone}` : phone;
  const contentSid =
    channel === "whatsapp"
      ? env.TWILIO_WHATSAPP_CONTENT_SID
      : env.TWILIO_SMS_CONTENT_SID;
  const body = new URLSearchParams({ To: recipient, From: sender });
  if (contentSid) {
    body.set("ContentSid", contentSid);
    body.set("ContentVariables", JSON.stringify(templateVariables));
  } else {
    body.set("Body", message);
  }

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      },
    );
    if (!response.ok) {
      console.error(
        "Vendor delivery message provider rejected a message.",
        response.status,
      );
      return { status: "failed" };
    }
    const result = (await response.json()) as { sid?: string };
    return { status: "sent", messageId: result.sid };
  } catch (error) {
    console.error("Vendor delivery message could not be sent.", error);
    return { status: "failed" };
  }
}
