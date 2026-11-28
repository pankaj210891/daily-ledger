import { env } from "./config.js";

export async function sendPasswordResetEmail(email: string, resetUrl: string) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    if (env.NODE_ENV === "development") {
      console.info(`Password reset link (development only): ${resetUrl}`);
      return;
    }
    throw new Error("Password reset email is not configured");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [email],
      subject: "Reset your Daily Ledger password",
      text: `Use this one-time link to reset your Daily Ledger password. It expires in 30 minutes.\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
      html: `<p>Use this one-time link to reset your Daily Ledger password. It expires in 30 minutes.</p><p><a href="${resetUrl}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
    }),
  });

  if (!response.ok)
    throw new Error(
      `Password reset email provider returned ${response.status}`,
    );
}

export async function sendVendorDeliveryReportEmail({
  email,
  vendorName,
  month,
  recordCount,
  pdf,
}: {
  email: string;
  vendorName: string;
  month: string;
  recordCount: number;
  pdf: Buffer;
}): Promise<"sent" | "simulated"> {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    if (env.NODE_ENV === "development") {
      console.info(
        "Vendor monthly report email simulated in development mode.",
      );
      return "simulated";
    }
    throw new Error("Vendor report email is not configured");
  }

  const escapedVendorName = vendorName.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [email],
      subject: `Delivery report for ${month}`,
      text: `Hello ${vendorName},\n\nAttached is your delivery report for ${month}. It includes ${recordCount} delivery records.\n\nThank you.`,
      html: `<p>Hello ${escapedVendorName},</p><p>Attached is your delivery report for ${month}. It includes ${recordCount} delivery records.</p><p>Thank you.</p>`,
      attachments: [
        {
          filename: `daily-ledger-delivery-report-${month}.pdf`,
          content: pdf.toString("base64"),
        },
      ],
    }),
  });

  if (!response.ok)
    throw new Error(`Email provider returned ${response.status}`);
  return "sent";
}
