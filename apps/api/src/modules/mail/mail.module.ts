import { Module } from '@nestjs/common';
import { MailService } from './mail.service';

/** Outgoing email (Mailjet SMTP). Owned by Ramu. */
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
