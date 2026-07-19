import { Resend } from "resend";

// Compose + send one tracked outreach email.
// Tracking anatomy (the honest version):
//  - open  = 1x1 pixel in the email HTML  -> /api/t/o/[outreachId]
//  - click = whitepaper link routed through -> /api/t/c/[outreachId] -> redirects to the PDF
//  - unsubscribe link                        -> /u/[outreachId]  (required by NZ UEMA)
// The {{company}} placeholder personalises the body per lead.

const APP_URL = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export function composeHtml(opts: {
  bodyHtml: string;
  company: string;
  outreachId: string;
}): string {
  const { bodyHtml, company, outreachId } = opts;
  const whitepaper = `${APP_URL}/api/t/c/${outreachId}`;
  const unsub = `${APP_URL}/u/${outreachId}`;
  const pixel = `${APP_URL}/api/t/o/${outreachId}`;
  const postal = process.env.SENDER_POSTAL_ADDRESS ?? "";

  let html = bodyHtml
    .replaceAll("{{company}}", escapeHtml(company))
    .replaceAll("{{whitepaper}}", whitepaper)
    .replaceAll("{{unsubscribe}}", unsub);

  // If the template forgot a whitepaper link, append a button so every email has one.
  if (!bodyHtml.includes("{{whitepaper}}")) {
    html += `<p style="margin:24px 0"><a href="${whitepaper}" style="background:#EB5612;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600">Read the whitepaper</a></p>`;
  }

  // Compliance footer: who we are, where we are, how to opt out. Always appended.
  html += `
  <hr style="border:none;border-top:1px solid #e7e5e4;margin:28px 0 12px" />
  <p style="font-size:12px;color:#78716c;line-height:1.6">
    You're receiving this because your business contact details are published publicly.
    ${escapeHtml(postal)}<br/>
    <a href="${unsub}" style="color:#78716c">Unsubscribe</a> — one click, no questions.
  </p>
  <img src="${pixel}" width="1" height="1" alt="" style="display:none" />`;

  return html;
}

export async function sendOutreach(opts: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ id: string | null; error: string | null }> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.FROM_EMAIL;
  if (!key || !from) return { id: null, error: "Set RESEND_API_KEY and FROM_EMAIL in .env.local" };

  const resend = new Resend(key);
  const { data, error } = await resend.emails.send({
    from,
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    replyTo: process.env.REPLY_TO_EMAIL || undefined,
  });
  if (error) return { id: null, error: error.message };
  return { id: data?.id ?? null, error: null };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
