import type { OpsEnv, OpsQueueMessage } from "../env";
import { dbExec } from "../lib/db";
import { escapeHtml, sendTransactionalEmail } from "../lib/email";

function sanitizeHttpUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function buildMonochromeEmailHtml(
  title: string,
  body: string,
  ctaUrl: string | null,
  ctaLabel: string
): string {
  const safeTitle = escapeHtml(title);
  const safeBody = escapeHtml(body).replace(/\n/g, "<br />");
  const safeUrl = sanitizeHttpUrl(ctaUrl);
  const safeLabel = escapeHtml(ctaLabel);

  return `
    <div style="font-family:Inter,system-ui,sans-serif;background:#f4f4f4;color:#111111;padding:32px;">
      <div style="max-width:520px;margin:0 auto;background:#ffffff;padding:28px;">
        <p style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#555555;margin:0 0 12px;">TAFFARUS</p>
        <h2 style="font-size:18px;font-weight:600;margin:0 0 14px;color:#111111;">${safeTitle}</h2>
        <p style="font-size:14px;line-height:1.6;color:#222222;margin:0 0 22px;">${safeBody}</p>
        ${
          safeUrl
            ? `<a href="${escapeHtml(safeUrl)}" style="display:inline-block;background:#111111;color:#f4f4f4;text-decoration:none;padding:10px 18px;font-size:13px;font-weight:500;">${safeLabel}</a>`
            : ""
        }
      </div>
    </div>
  `;
}

export async function handleOpsQueue(
  batch: MessageBatch<OpsQueueMessage>,
  env: OpsEnv
): Promise<void> {
  for (const msg of batch.messages) {
    const payload = msg.body;
    try {
      if (payload.type === "dispatch_moderation_notice" && payload.userEmail) {
        const result = await sendTransactionalEmail(env, {
          to: payload.userEmail,
          subject: payload.subject,
          text: payload.appealUrl
            ? `${payload.body}\n\nAppeal this decision: ${payload.appealUrl}`
            : payload.body,
          html: buildMonochromeEmailHtml(
            payload.title,
            payload.body,
            payload.appealUrl,
            "Submit an Appeal"
          ),
        });

        await dbExec(
          env,
          `UPDATE ops.user_notices SET email_status = $1, email_provider = $2, email_error = $3 WHERE id = $4`,
          [
            result.ok ? "sent" : "failed",
            result.provider ?? null,
            result.error ?? null,
            payload.noticeId,
          ]
        );

        if (!result.ok) {
          msg.retry();
          continue;
        }
      }

      if (payload.type === "dispatch_report_update" && payload.userEmail) {
        const result = await sendTransactionalEmail(env, {
          to: payload.userEmail,
          subject: payload.subject,
          text: payload.deepLink
            ? `${payload.body}\n\nView update: ${payload.deepLink}`
            : payload.body,
          html: buildMonochromeEmailHtml(
            payload.subject,
            payload.body,
            payload.deepLink,
            "View on Taffarus"
          ),
        });

        await dbExec(
          env,
          `UPDATE ops.user_notices SET email_status = $1, email_provider = $2, email_error = $3 WHERE id = $4`,
          [
            result.ok ? "sent" : "failed",
            result.provider ?? null,
            result.error ?? null,
            payload.noticeId,
          ]
        );

        if (!result.ok) {
          msg.retry();
          continue;
        }
      }

      if (payload.type === "purge_cdn_urls" && payload.urls.length > 0) {
        const res = await fetch(
          `https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/purge_cache`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${env.CF_PURGE_TOKEN}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ files: payload.urls }),
          }
        );
        if (!res.ok) {
          console.error(
            JSON.stringify({
              event: "cdn_purge_failed",
              status: res.status,
              urlCount: payload.urls.length,
            })
          );
          msg.retry();
          continue;
        }
      }

      msg.ack();
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "ops_queue_message_failed",
          type: payload.type,
          error: err instanceof Error ? err.message : String(err),
        })
      );
      msg.retry();
    }
  }
}
