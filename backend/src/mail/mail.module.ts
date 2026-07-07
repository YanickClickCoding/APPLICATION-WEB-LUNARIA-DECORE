import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';

/**
 * Global : MailService injectable dans n'importe quel module (auth, payments,
 * cart…) sans avoir à réimporter MailModule à chaque fois.
 */
@Global()
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
