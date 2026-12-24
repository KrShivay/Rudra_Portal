export type TemplateLocale = "en" | "hi";

function formatExpiry(expiresAt: string, locale: TemplateLocale): string {
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return expiresAt;
  return new Intl.DateTimeFormat(locale === "hi" ? "hi-IN" : "en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderTemporaryPasswordEmail({
  locale = "en",
  password,
  expiresAt,
}: {
  locale?: TemplateLocale;
  password: string;
  expiresAt: string;
}): { subject: string; text: string; html: string } {
  const expiry = formatExpiry(expiresAt, locale);
  if (locale === "hi") {
    const subject = "आपका अस्थायी पासवर्ड";
    const text = [
      `आपका अस्थायी पासवर्ड: ${password}`,
      `समाप्ति समय: ${expiry} (IST)`,
      "पहली बार साइन इन करते समय इसे बदलें।",
      "यदि आपने इसका अनुरोध नहीं किया है, तो तुरंत सहायता टीम से संपर्क करें।",
    ].join("\n");
    const html = [
      `<p>आपका अस्थायी पासवर्ड: <strong>${escapeHtml(password)}</strong></p>`,
      `<p>समाप्ति समय: ${escapeHtml(expiry)} (IST)</p>`,
      "<p>पहली बार साइन इन करते समय इसे बदलें।</p>",
      "<p>यदि आपने इसका अनुरोध नहीं किया है, तो तुरंत सहायता टीम से संपर्क करें।</p>",
    ].join("");
    return { subject, text, html };
  }
  const subject = "Your temporary password";
  const text = [
    `Your temporary password is: ${password}`,
    `Expires at: ${expiry} (IST)`,
    "Change it at first sign-in.",
    "If you did not request this, contact support immediately.",
  ].join("\n");
  const html = [
    `<p>Your temporary password is: <strong>${escapeHtml(password)}</strong></p>`,
    `<p>Expires at: ${escapeHtml(expiry)} (IST)</p>`,
    "<p>Change it at first sign-in.</p>",
    "<p>If you did not request this, contact support immediately.</p>",
  ].join("");
  return { subject, text, html };
}

export function renderTemporaryPasswordSms({
  locale = "en",
  password,
  expiresAt,
}: {
  locale?: TemplateLocale;
  password: string;
  expiresAt: string;
}): string {
  const expiry = formatExpiry(expiresAt, locale);
  if (locale === "hi") {
    return `आपका अस्थायी पासवर्ड: ${password}। समाप्ति: ${expiry} (IST)। पहली बार साइन इन पर इसे बदलें। सहायता के लिए सपोर्ट से संपर्क करें।`;
  }
  return `Your temporary password is ${password}. Expires ${expiry} (IST). Change it at first sign-in. Contact support if unexpected.`;
}
