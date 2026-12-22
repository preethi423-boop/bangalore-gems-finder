import net from "node:net";
import tls from "node:tls";
import type { NotificationCategory } from "./notifications.functions";

export type EmailProviderId = "resend" | "brevo" | "smtp";

export interface EmailProviderStatus {
  configured: boolean;
  provider: EmailProviderId | null;
  providerLabel: string;
  fromEmail: string;
  fromName: string;
  replyTo: string;
}

export interface EmailRecipient {
  email: string;
  displayName?: string | null;
}

export interface NotificationEmailPayload {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  appVersion?: string | null;
  actionUrl?: string | null;
  actionLabel?: string | null;
}

export interface BulkEmailSendResult {
  provider: EmailProviderId;
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  status: "completed" | "partial" | "failed";
  errors: string[];
}

const DEFAULT_FROM_EMAIL = "discover@godinexus.com";
const DEFAULT_FROM_NAME = "Namma Spot";
const DEFAULT_APP_URL = "https://godinexus.com";

const CATEGORY_META: Record<
  NotificationCategory,
  { label: string; badgeBg: string; badgeText: string }
> = {
  version_update: { label: "Version Update", badgeBg: "#dbeafe", badgeText: "#1e40af" },
  announcement: { label: "Announcement", badgeBg: "#f3e8ff", badgeText: "#6b21a8" },
  promotion: { label: "Special Offer", badgeBg: "#d1fae5", badgeText: "#065f46" },
  maintenance: { label: "Maintenance", badgeBg: "#fef3c7", badgeText: "#92400e" },
  general: { label: "Notification", badgeBg: "#f1f5f9", badgeText: "#334155" },
};

function parseFromHeader(raw: string | undefined, fallbackEmail: string): { name: string; email: string } {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return { name: DEFAULT_FROM_NAME, email: fallbackEmail };
  }
  const angleMatch = trimmed.match(/^(.*)<([^<>]+)>$/);
  if (angleMatch) {
    const name = angleMatch[1].trim().replace(/^["']|["']$/g, "") || DEFAULT_FROM_NAME;
    const email = angleMatch[2].trim();
    return { name, email };
  }
  return { name: DEFAULT_FROM_NAME, email: trimmed };
}

export function getEmailProviderStatus(): EmailProviderStatus {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();

  const fallbackEmail =
    smtpUser && smtpUser.includes("@") ? smtpUser : DEFAULT_FROM_EMAIL;
  const parsedFrom = parseFromHeader(process.env.EMAIL_FROM, fallbackEmail);
  const replyTo = process.env.EMAIL_REPLY_TO?.trim() || parsedFrom.email || DEFAULT_FROM_EMAIL;

  if (resendKey) {
    return {
      configured: true,
      provider: "resend",
      providerLabel: "Resend API",
      fromEmail: parsedFrom.email,
      fromName: parsedFrom.name,
      replyTo,
    };
  }
  if (brevoKey) {
    return {
      configured: true,
      provider: "brevo",
      providerLabel: "Brevo API",
      fromEmail: parsedFrom.email,
      fromName: parsedFrom.name,
      replyTo,
    };
  }
  if (smtpHost && smtpUser && smtpPass) {
    return {
      configured: true,
      provider: "smtp",
      providerLabel: `SMTP (${smtpHost})`,
      fromEmail: parsedFrom.email,
      fromName: parsedFrom.name,
      replyTo,
    };
  }

  return {
    configured: false,
    provider: null,
    providerLabel: "Not configured",
    fromEmail: parsedFrom.email,
    fromName: parsedFrom.name,
    replyTo,
  };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function resolveActionUrl(actionUrl?: string | null): string | null {
  const trimmed = actionUrl?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/")) {
    const base = (process.env.PUBLIC_APP_URL || process.env.APP_URL || DEFAULT_APP_URL).replace(
      /\/+$/,
      "",
    );
    return `${base}${trimmed}`;
  }
  return null;
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function deduplicateRecipients(recipients: EmailRecipient[]): EmailRecipient[] {
  const seen = new Set<string>();
  const unique: EmailRecipient[] = [];
  for (const r of recipients) {
    const normalized = r.email.trim().toLowerCase();
    if (!isValidEmail(normalized) || seen.has(normalized)) continue;
    seen.add(normalized);
    unique.push({
      email: normalized,
      displayName: r.displayName?.trim() || null,
    });
  }
  return unique;
}

export function buildNotificationEmail(
  notification: NotificationEmailPayload,
  recipientName?: string | null,
): { subject: string; html: string; text: string } {
  const meta = CATEGORY_META[notification.category] ?? CATEGORY_META.general;
  const cleanTitle = notification.title.trim();
  const subject = notification.appVersion
    ? `${cleanTitle} (${notification.appVersion}) – Namma Spot`
    : `${cleanTitle} – Namma Spot`;

  const greetingName = recipientName?.trim();
  const greeting = greetingName ? `Hi ${greetingName},` : "Hi there,";
  const resolvedUrl = resolveActionUrl(notification.actionUrl);
  const ctaLabel =
    notification.actionLabel?.trim() ||
    (notification.category === "version_update" ? "Update now" : "Open Namma Spot");

  const safeParagraphs = notification.message
    .trim()
    .split(/\n{2,}/)
    .map((block) => `<p style="margin:0 0 14px 0;line-height:1.6;color:#334155;font-size:15px;">${escapeHtml(block).replace(/\n/g, "<br />")}</p>`)
    .join("");

  const versionChip = notification.appVersion
    ? `<span style="display:inline-block;margin-left:6px;padding:4px 10px;border-radius:999px;background:#f1f5f9;color:#334155;font-size:12px;font-weight:600;">${escapeHtml(notification.appVersion)}</span>`
    : "";

  const ctaHtml = resolvedUrl
    ? `<div style="margin:24px 0 8px 0;">
         <a href="${escapeHtml(resolvedUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:10px;">
           ${escapeHtml(ctaLabel)}
         </a>
       </div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:#0f766e;padding:20px 24px;color:#ffffff;">
              <div style="font-size:20px;font-weight:700;letter-spacing:-0.01em;">Namma-Spot</div>
              <div style="font-size:12px;opacity:0.9;margin-top:2px;">Discover more, travel better.</div>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <div style="margin-bottom:14px;">
                <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${meta.badgeBg};color:${meta.badgeText};font-size:12px;font-weight:600;">${escapeHtml(meta.label)}</span>
                ${versionChip}
              </div>
              <h1 style="margin:0 0 14px 0;font-size:20px;line-height:1.35;color:#0f172a;">${escapeHtml(cleanTitle)}</h1>
              <p style="margin:0 0 14px 0;line-height:1.6;color:#334155;font-size:15px;">${escapeHtml(greeting)}</p>
              ${safeParagraphs}
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.5;">
              You received this notification as a registered Namma-Spot user.<br />
              Visit <a href="${DEFAULT_APP_URL}" style="color:#0f766e;text-decoration:none;font-weight:600;">godinexus.com</a> · Support: <a href="mailto:${DEFAULT_FROM_EMAIL}" style="color:#0f766e;text-decoration:none;">${DEFAULT_FROM_EMAIL}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    `Namma-Spot – ${meta.label}${notification.appVersion ? ` (${notification.appVersion})` : ""}`,
    "",
    cleanTitle,
    "",
    greeting,
    "",
    notification.message.trim(),
    ...(resolvedUrl ? ["", `${ctaLabel}: ${resolvedUrl}`] : []),
    "",
    "---",
    `Namma-Spot · ${DEFAULT_APP_URL} · ${DEFAULT_FROM_EMAIL}`,
  ];

  return {
    subject,
    html,
    text: textLines.join("\n"),
  };
}

function formatFromAddress(status: EmailProviderStatus): string {
  const safeName = status.fromName.replace(/[\r\n"]/g, "").trim();
  return safeName ? `${safeName} <${status.fromEmail}>` : status.fromEmail;
}

function encodeHeaderUtf8(value: string): string {
  const clean = value.replace(/[\r\n]+/g, " ").trim();
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function chunkBase64(input: string): string {
  const b64 = Buffer.from(input, "utf8").toString("base64");
  return b64.match(/.{1,76}/g)?.join("\r\n") ?? "";
}

function buildMimeMessage(params: {
  from: string;
  to: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
}): string {
  const boundary = `ns_boundary_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const dateHeader = new Date().toUTCString();
  const domain = params.from.match(/@([^>\s]+)/)?.[1] || "godinexus.com";
  const messageId = `<${Date.now()}.${Math.random().toString(36).slice(2)}@${domain}>`;

  const lines = [
    `From: ${params.from}`,
    `To: ${params.to}`,
    `Reply-To: ${params.replyTo}`,
    `Subject: ${encodeHeaderUtf8(params.subject)}`,
    `Date: ${dateHeader}`,
    `Message-ID: ${messageId}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    chunkBase64(params.text),
    "",
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    chunkBase64(params.html),
    "",
    `--${boundary}--`,
    "",
  ];

  // Dot-stuff lines starting with "." per RFC 5321
  return lines
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join("\r\n");
}

async function sendViaResend(
  status: EmailProviderStatus,
  recipients: EmailRecipient[],
  notification: NotificationEmailPayload,
): Promise<BulkEmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY!.trim();
  const from = formatFromAddress(status);
  let sentCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  if (recipients.length === 1) {
    const recipient = recipients[0];
    const built = buildNotificationEmail(notification, recipient.displayName);
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [recipient.email],
          reply_to: status.replyTo,
          subject: built.subject,
          html: built.html,
          text: built.text,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) {
        sentCount = 1;
      } else {
        failedCount = 1;
        const body = await res.text();
        errors.push(`Resend [${res.status}]: ${body.slice(0, 200)}`);
      }
    } catch (err) {
      failedCount = 1;
      errors.push(err instanceof Error ? err.message : "Resend request failed");
    }
  } else {
    const BATCH_SIZE = 100;
    for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
      const batch = recipients.slice(i, i + BATCH_SIZE);
      const payload = batch.map((r) => {
        const built = buildNotificationEmail(notification, r.displayName);
        return {
          from,
          to: [r.email],
          reply_to: status.replyTo,
          subject: built.subject,
          html: built.html,
          text: built.text,
        };
      });

      try {
        const res = await fetch("https://api.resend.com/emails/batch", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(25_000),
        });
        if (res.ok) {
          sentCount += batch.length;
        } else {
          failedCount += batch.length;
          const body = await res.text();
          errors.push(`Resend batch [${res.status}]: ${body.slice(0, 200)}`);
        }
      } catch (err) {
        failedCount += batch.length;
        errors.push(err instanceof Error ? err.message : "Resend batch request failed");
      }
    }
  }

  return {
    provider: "resend",
    totalRecipients: recipients.length,
    sentCount,
    failedCount,
    status: failedCount === 0 ? "completed" : sentCount > 0 ? "partial" : "failed",
    errors,
  };
}

async function sendViaBrevo(
  status: EmailProviderStatus,
  recipients: EmailRecipient[],
  notification: NotificationEmailPayload,
): Promise<BulkEmailSendResult> {
  const apiKey = process.env.BREVO_API_KEY!.trim();
  let sentCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  const CONCURRENCY = 8;
  for (let i = 0; i < recipients.length; i += CONCURRENCY) {
    const chunk = recipients.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (recipient) => {
        const built = buildNotificationEmail(notification, recipient.displayName);
        try {
          const res = await fetch("https://api.brevo.com/v3/smtp/email", {
            method: "POST",
            headers: {
              "api-key": apiKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              sender: { name: status.fromName, email: status.fromEmail },
              replyTo: { email: status.replyTo },
              to: [{ email: recipient.email, name: recipient.displayName || undefined }],
              subject: built.subject,
              htmlContent: built.html,
              textContent: built.text,
            }),
            signal: AbortSignal.timeout(15_000),
          });
          if (res.ok) {
            sentCount += 1;
          } else {
            failedCount += 1;
            const body = await res.text();
            if (errors.length < 5) {
              errors.push(`${recipient.email}: Brevo [${res.status}] ${body.slice(0, 140)}`);
            }
          }
        } catch (err) {
          failedCount += 1;
          if (errors.length < 5) {
            errors.push(`${recipient.email}: ${err instanceof Error ? err.message : "Failed"}`);
          }
        }
      }),
    );
  }

  return {
    provider: "brevo",
    totalRecipients: recipients.length,
    sentCount,
    failedCount,
    status: failedCount === 0 ? "completed" : sentCount > 0 ? "partial" : "failed",
    errors,
  };
}

interface SmtpResponse {
  code: number;
  message: string;
}

class MinimalSmtpClient {
  private socket: net.Socket | tls.TLSSocket | null = null;
  private buffer = "";
  private waiter: ((res: SmtpResponse) => void) | null = null;
  private rejecter: ((err: Error) => void) | null = null;

  constructor(
    private readonly host: string,
    private readonly port: number,
    private readonly secure: boolean,
  ) {}

  private attachListeners(sock: net.Socket | tls.TLSSocket) {
    sock.setTimeout(20_000);
    sock.on("data", (chunk: Buffer) => {
      this.buffer += chunk.toString("utf8");
      const lines = this.buffer.split("\r\n");
      this.buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line.length < 3) continue;
        // Final line of SMTP multi-line reply has space (or EOL) at index 3, not "-"
        if (line.length === 3 || line[3] === " ") {
          const code = Number.parseInt(line.slice(0, 3), 10);
          const resolve = this.waiter;
          this.waiter = null;
          this.rejecter = null;
          if (resolve) resolve({ code, message: line });
        }
      }
    });
    sock.on("error", (err) => {
      const reject = this.rejecter;
      this.waiter = null;
      this.rejecter = null;
      if (reject) reject(err);
    });
    sock.on("timeout", () => {
      const reject = this.rejecter;
      this.waiter = null;
      this.rejecter = null;
      sock.destroy();
      if (reject) reject(new Error("SMTP connection timed out."));
    });
    sock.on("close", () => {
      const reject = this.rejecter;
      this.waiter = null;
      this.rejecter = null;
      if (reject) reject(new Error("SMTP connection closed unexpectedly."));
    });
  }

  private readResponse(): Promise<SmtpResponse> {
    return new Promise((resolve, reject) => {
      this.waiter = resolve;
      this.rejecter = reject;
    });
  }

  private async command(cmd: string, expectedCodes: number[]): Promise<SmtpResponse> {
    if (!this.socket) throw new Error("SMTP socket is not connected.");
    const responsePromise = this.readResponse();
    this.socket.write(`${cmd}\r\n`);
    const res = await responsePromise;
    if (!expectedCodes.includes(res.code)) {
      throw new Error(`SMTP error (${res.code}): ${res.message}`);
    }
    return res;
  }

  async connect(user: string, pass: string): Promise<void> {
    const greetingPromise = this.readResponse();
    const sock = this.secure
      ? tls.connect({ host: this.host, port: this.port, servername: this.host })
      : net.connect({ host: this.host, port: this.port });
    this.socket = sock;
    this.attachListeners(sock);

    const greeting = await greetingPromise;
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting failed (${greeting.code}): ${greeting.message}`);
    }

    await this.command("EHLO godinexus.com", [250]);

    if (!this.secure) {
      await this.command("STARTTLS", [220]);
      const rawSock = this.socket;
      rawSock.removeAllListeners("data");
      rawSock.removeAllListeners("error");
      rawSock.removeAllListeners("timeout");
      rawSock.removeAllListeners("close");
      this.buffer = "";
      const tlsSock = tls.connect({
        socket: rawSock,
        servername: this.host,
      });
      await new Promise<void>((resolve, reject) => {
        tlsSock.once("secureConnect", () => resolve());
        tlsSock.once("error", (err) => reject(err));
      });
      this.socket = tlsSock;
      this.attachListeners(tlsSock);
      await this.command("EHLO godinexus.com", [250]);
    }

    // AUTH LOGIN works across Hostinger, Gmail, Outlook, Zoho, and standard SMTP servers
    await this.command("AUTH LOGIN", [334]);
    await this.command(Buffer.from(user, "utf8").toString("base64"), [334]);
    await this.command(Buffer.from(pass, "utf8").toString("base64"), [235]);
  }

  async sendMail(envelopeFrom: string, envelopeTo: string, rawMime: string): Promise<void> {
    await this.command(`MAIL FROM:<${envelopeFrom}>`, [250]);
    await this.command(`RCPT TO:<${envelopeTo}>`, [250, 251]);
    await this.command("DATA", [354]);
    if (!this.socket) throw new Error("SMTP socket closed before DATA.");
    const responsePromise = this.readResponse();
    this.socket.write(`${rawMime}\r\n.\r\n`);
    const res = await responsePromise;
    if (res.code !== 250) {
      throw new Error(`SMTP DATA rejected (${res.code}): ${res.message}`);
    }
  }

  async quit(): Promise<void> {
    try {
      if (this.socket && !this.socket.destroyed) {
        await this.command("QUIT", [221]).catch(() => {});
        this.socket.end();
      }
    } catch {
      // Ignore shutdown errors
    } finally {
      this.socket = null;
    }
  }
}

async function sendViaSmtp(
  status: EmailProviderStatus,
  recipients: EmailRecipient[],
  notification: NotificationEmailPayload,
): Promise<BulkEmailSendResult> {
  const host = process.env.SMTP_HOST!.trim();
  const port = Number.parseInt(process.env.SMTP_PORT?.trim() || "465", 10) || 465;
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE.trim().toLowerCase() === "true"
      : port === 465;
  const user = process.env.SMTP_USER!.trim();
  const pass = process.env.SMTP_PASS!.trim();

  const fromHeader = formatFromAddress(status);
  let sentCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  // Reconnect in batches of 40 messages to stay well within SMTP per-connection limits
  const CONNECTION_BATCH = 40;
  for (let i = 0; i < recipients.length; i += CONNECTION_BATCH) {
    const batch = recipients.slice(i, i + CONNECTION_BATCH);
    const client = new MinimalSmtpClient(host, port, secure);
    try {
      await client.connect(user, pass);
      for (const recipient of batch) {
        const built = buildNotificationEmail(notification, recipient.displayName);
        const mime = buildMimeMessage({
          from: fromHeader,
          to: recipient.email,
          replyTo: status.replyTo,
          subject: built.subject,
          text: built.text,
          html: built.html,
        });
        try {
          await client.sendMail(status.fromEmail, recipient.email, mime);
          sentCount += 1;
        } catch (err) {
          failedCount += 1;
          if (errors.length < 5) {
            errors.push(`${recipient.email}: ${err instanceof Error ? err.message : "Failed"}`);
          }
        }
      }
    } catch (connErr) {
      const remaining = batch.length - (sentCount + failedCount - i);
      const count = Math.max(0, remaining);
      failedCount += count;
      if (errors.length < 5) {
        errors.push(connErr instanceof Error ? connErr.message : "SMTP connection failed");
      }
    } finally {
      await client.quit();
    }
  }

  return {
    provider: "smtp",
    totalRecipients: recipients.length,
    sentCount,
    failedCount,
    status: failedCount === 0 ? "completed" : sentCount > 0 ? "partial" : "failed",
    errors,
  };
}

export async function sendBulkNotificationEmails(
  recipients: EmailRecipient[],
  notification: NotificationEmailPayload,
): Promise<BulkEmailSendResult> {
  const status = getEmailProviderStatus();
  if (!status.configured || !status.provider) {
    throw new Error(
      "Email sending is not configured yet. Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (or RESEND_API_KEY / BREVO_API_KEY) to your server environment variables.",
    );
  }

  const uniqueRecipients = deduplicateRecipients(recipients);
  if (uniqueRecipients.length === 0) {
    throw new Error("No valid user email addresses were found to send to.");
  }

  if (status.provider === "resend") {
    return sendViaResend(status, uniqueRecipients, notification);
  }
  if (status.provider === "brevo") {
    return sendViaBrevo(status, uniqueRecipients, notification);
  }
  return sendViaSmtp(status, uniqueRecipients, notification);
}
