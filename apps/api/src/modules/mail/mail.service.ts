import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends transactional email through Mailjet's SMTP relay.
 *
 * When SMTP is not configured, development logs the message to the console instead, so teammates can
 * run the app without Mailjet. Production refuses to send, so codes never end up in logs.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: nodemailer.Transporter | null;
  private readonly from: string | null;
  private readonly isProduction: boolean;

  constructor(config: ConfigService) {
    const host = config.get<string>('SMTP_HOST')?.trim();
    const apiKey = config.get<string>('MAILJET_API_KEY')?.trim();
    const secretKey = config.get<string>('MAILJET_SECRET_KEY')?.trim();
    const address = config.get<string>('SMTP_FROM')?.trim();
    const displayName = (config.get<string>('SMTP_FROM_NAME') ?? 'MediSlot').replace(/"/g, '');
    const port = Number(config.get<string>('SMTP_PORT') ?? 587);

    this.isProduction = config.get<string>('NODE_ENV') === 'production';
    this.from = address ? `"${displayName}" <${address}>` : null;
    const isTestRunner = Boolean(process.env.JEST_WORKER_ID);
    this.transporter =
      !isTestRunner && host && apiKey && secretKey && address
        ? nodemailer.createTransport({
            host,
            port,
            secure: port === 465,
            // Mailjet SMTP: the API key is the username and the secret key is the password.
            auth: { user: apiKey, pass: secretKey },
          })
        : null;

    if (!this.transporter) {
      this.logger.warn('SMTP is not fully configured. Emails will be logged instead of sent.');
    }
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.transporter || !this.from) {
      if (this.isProduction) {
        throw new Error('Email is not configured in production');
      }
      this.logger.warn(
        `[dev email, not sent] to=${message.to} subject="${message.subject}"\n${message.text}`,
      );
      return;
    }

    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }
}
