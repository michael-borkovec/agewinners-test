/**
 * Transactional AgeWinners email sent through Resend's HTTPS API.
 * Keeps the API key server-only and prevents unconfigured Workers from attempting
 * a delivery.
 */

import { env } from "cloudflare:workers";

type AuthenticationEmail = {
  to: string;
  subject: string;
  intro: string;
  actionLabel: string;
  actionUrl: string;
  expiryMinutes: number;
};

export function isResendEmailConfigured() {
  return Boolean(env.RESEND_API_KEY?.trim() && env.RESEND_FROM_EMAIL?.trim());
}

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    "\"": "&quot;",
  })[character] ?? character);
}

export async function sendAuthenticationEmail({
  to,
  subject,
  intro,
  actionLabel,
  actionUrl,
  expiryMinutes,
}: AuthenticationEmail) {
  const safeIntro = escapeHtml(intro);
  const safeLabel = escapeHtml(actionLabel);
  const safeUrl = escapeHtml(actionUrl);
  await sendEmail({
    to,
    subject,
    text: `${intro}\n\n${actionLabel}: ${actionUrl}\n\nOdkaz platí ${expiryMinutes} minut. Pokud jste o něj nežádali, tento e-mail ignorujte.`,
    html: `<!doctype html><html lang="cs"><body style="margin:0;background:#f5f7f8;color:#15212b;font-family:Arial,sans-serif"><main style="max-width:560px;margin:32px auto;background:#fff;border-radius:16px;padding:32px"><p style="margin:0;color:#20a842;font-weight:700">AgeWinners</p><h1 style="font-size:24px;margin:18px 0 12px">${safeIntro}</h1><p style="line-height:1.6">Pro pokračování použijte zabezpečené tlačítko níže. Odkaz platí ${expiryMinutes} minut.</p><p style="margin:28px 0"><a href="${safeUrl}" style="display:inline-block;background:#32cd32;color:#fff;border-radius:9px;padding:13px 20px;font-weight:700;text-decoration:none">${safeLabel}</a></p><p style="font-size:13px;line-height:1.5;color:#52606d">Pokud jste o tento e-mail nežádali, nemusíte nic dělat.</p></main></body></html>`,
  });
}

function registrationNoticeRecipient() {
  const emailEnv: typeof env & { AW_REGISTRATION_NOTICE_EMAIL?: string } = env;
  return emailEnv.AW_REGISTRATION_NOTICE_EMAIL?.trim();
}

export async function sendRegistrationNotice() {
  const to = registrationNoticeRecipient();
  if (!to) return;
  await sendEmail({
    to,
    subject: "Nová registrace na AgeWinners",
    text: "Na AgeWinners byl založen nový účet. Potvrzení e-mailu může ještě čekat na uživatele.",
  }, AbortSignal.timeout(8000));
}

export async function sendDemoPasswordRequest(email: string) {
  const to = registrationNoticeRecipient();
  if (!to) throw new Error("Chybí příjemce žádostí o heslo do dema.");
  await sendEmail({
    to,
    subject: "Žádost o heslo do dema AgeWinners",
    text: `Návštěvník má zájem vyzkoušet demo AgeWinners.\nKontaktní e-mail: ${email}`,
    reply_to: email,
  }, AbortSignal.timeout(8000));
}

async function sendEmail(message: { to: string; subject: string; text: string; html?: string; reply_to?: string }, signal?: AbortSignal) {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !from) {
    throw new Error("Odesílání e-mailů pro AgeWinners zatím není nakonfigurováno.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...message, from, to: [message.to] }),
  });

  if (!response.ok) {
    throw new Error(`Resend e-mail nebylo možné odeslat (HTTP ${response.status}).`);
  }
}
