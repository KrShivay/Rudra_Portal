import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import type { Config } from "../../platform/config.js";
import type { EmailOtpSender } from "../onboarding/auth.js";

export interface EmailMessageSender {
  available(): boolean;
  sendMessage(input: { to: string; subject: string; text: string; html: string }): Promise<void>;
}

function createMailer(config: Config, transport?: Pick<Transporter, "sendMail">) {
  return (
    transport ??
    nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_SECURE,
      auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } : undefined,
      logger: false,
      debug: false,
    })
  );
}

export function smtpMessageSender(
  config: Config,
  transport?: Pick<Transporter, "sendMail">,
): EmailMessageSender {
  const mailer = createMailer(config, transport);
  return {
    available: () => config.EMAIL_TRANSPORT === "smtp",
    async sendMessage({ to, subject, text, html }) {
      try {
        await mailer.sendMail({
          from: config.EMAIL_FROM,
          to,
          subject,
          text,
          html,
        });
      } catch {
        throw new Error("Email delivery failed");
      }
    },
  };
}

export function fakeMessageSender(config: Config, log: () => void): EmailMessageSender {
  const available = () => config.TEST_AUTH_ENABLED || config.NODE_ENV !== "production";
  return {
    available,
    async sendMessage() {
      if (!available()) throw new Error("Email delivery unavailable");
      log();
    },
  };
}

export function smtpEmailSender(
  config: Config,
  transport?: Pick<Transporter, "sendMail">,
): EmailOtpSender {
  const mailer = createMailer(config, transport);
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
