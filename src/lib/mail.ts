import nodemailer,{ type Transporter } from "nodemailer";

export type Mail = { to: string; subject: string; text: string };
export type SendMail = (mail: Mail) => Promise<void>;

let transport: Transporter | null = null;

/** Sends from AEVORO's own mailbox, or returns null while the mailbox isn't connected in the settings. */
export function mailer(): SendMail | null {
  const env = process.env;
  // On Supabase the website form's function already has the mailbox password, so nothing new has to be typed in.
  const shared = env.ENQUIRY_SMTP_PASSWORD ? { host: "mail.spacemail.com", mailbox: env.ENQUIRY_MAILBOX || "info@aevoroscience.com" } : null;
  const SMTP_HOST = env.SMTP_HOST || shared?.host;
  const SMTP_USER = env.SMTP_USER || shared?.mailbox;
  const SMTP_PASSWORD = env.SMTP_PASSWORD || env.ENQUIRY_SMTP_PASSWORD;
  const SMTP_FROM = env.SMTP_FROM || (shared && `AEVORO <${shared.mailbox}>`);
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
