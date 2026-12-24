import type { OpsEnv } from "../env";

export interface EmailResult {
  ok: boolean;
  provider?: "brevo" | "resend";
  error?: string;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendTransactionalEmail(
  env: OpsEnv,
  input: { to: string; subject: string; text: string; html: string }
): Promise<EmailResult> {
  let brevoError: string | undefined;

  // Primary: Brevo Free (300/day)
  if (env.BREVO_API_KEY) {
    try {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": env.BREVO_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: "Taffarus", email: "notices@taffarus.com" },
          to: [{ email: input.to }],
          subject: input.subject,
          textContent: input.text,
          htmlContent: input.html,
        }),
      });
      if (res.ok) return { ok: true, provider: "brevo" };
      brevoError = `Brevo HTTP ${res.status}`;
      console.warn(
        JSON.stringify({ event: "email_provider_fallback", provider: "brevo", status: res.status })
      );
    } catch (err) {
      brevoError = err instanceof Error ? err.message : "Brevo network error";
      console.warn(
        JSON.stringify({ event: "email_provider_fallback", provider: "brevo", error: brevoError })
      );
    }
  }

  // Automatic Failover: Resend Free (100/day, 3,000/month)
  if (env.RESEND_API_KEY) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          to: [input.to],
          subject: input.subject,
          text: input.text,
          html: input.html,
        }),
      });
      if (res.ok) return { ok: true, provider: "resend" };
      return { ok: false, provider: "resend", error: `Resend HTTP ${res.status}` };
    } catch (err) {
      return {
        ok: false,
        provider: "resend",
        error: err instanceof Error ? err.message : "Resend network error",
      };
    }
  }

  return { ok: false, error: brevoError ?? "No email provider key configured" };
}
