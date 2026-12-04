import { Global, Module } from '@nestjs/common';
import { TransactionService } from './transaction.service';

/** Module global : `TransactionService` est injectable partout sans import. */
@Global()
@Module({
  providers: [TransactionService],
  exports: [TransactionService],
})
export class TransactionModule {}
