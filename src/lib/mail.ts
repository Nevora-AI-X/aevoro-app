import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

export type Mail = { to: string; subject: string; text: string };
export type SendMail = (mail: Mail) => Promise<void>;

let transport: Transporter | null = null;

/** Sends from AEVORO's own mailbox, or returns null while the mailbox isn't connected in the hosting settings. */
export function mailer(): SendMail | null {
  const { SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_FROM) return null;
  const port = Number(process.env.SMTP_PORT ?? 465);
  transport ??= nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    // Other ports start in plain text, so encryption is demanded before anything is sent. Off only for a test mailbox on this machine.
    requireTLS: port !== 465 && !/^(127\.0\.0\.1|localhost)$/.test(SMTP_HOST),
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return async (mail) => {
    await transport!.sendMail({ from: SMTP_FROM, ...mail });
  };
}
