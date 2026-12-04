import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AppController } from './app.controller';
import { ConfigurationModule } from './configuration/configuration.module';
import { DatabaseModule } from './database/database.module';
import { ActivityLogModule } from './modules/activity-log/activity-log.module';
import { AuthModule } from './modules/auth/auth.module';
import { BlocksModule } from './modules/blocks/blocks.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { LeadsModule } from './modules/leads/leads.module';
import { PlotsModule } from './modules/plots/plots.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { PublicModule } from './modules/public/public.module';
import { RevalidateModule } from './modules/revalidate/revalidate.module';
import { SalesModule } from './modules/sales/sales.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    ConfigurationModule,
    DatabaseModule,
    ActivityLogModule,
    RevalidateModule,
    AuthModule,
    UsersModule,
    ProjectsModule,
    PlotsModule,
    BlocksModule,
    LeadsModule,
    SalesModule,
    DashboardModule,
    PublicModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
