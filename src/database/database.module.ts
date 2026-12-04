// src/database/database.module.ts
import { Global, Module } from '@nestjs/common';
import { ConfigurationModule } from 'src/configuration/configuration.module';
import { DatabaseService } from './database.service';

@Global()
@Module({
  imports: [ConfigurationModule],
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
