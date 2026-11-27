import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import type { Config } from "../../platform/config.js";
import type { EmailOtpSender } from "../onboarding/auth.js";

export function smtpEmailSender(
  config: Config,
  transport?: Pick<Transporter, "sendMail">,
): EmailOtpSender {
  const mailer =
    transport ??
    nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_SECURE,
      auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } : undefined,
      logger: false,
      debug: false,
    });
  const minutes = Math.ceil(config.OTP_TTL_SECONDS / 60);
  const expiry = `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return {
    available: () => true,
    async send(email, code) {
      const text = `Your verification code is ${code}. It expires in ${expiry}. Do not share it.`;
      try {
        await mailer.sendMail({
          from: config.EMAIL_FROM,
          to: email,
          subject: "Your verification code",
          text,
          html: `<p>${text}</p>`,
        });
      } catch {
        throw new Error("Email delivery failed");
      }
    },
  };
}
