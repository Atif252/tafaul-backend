import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { Sequelize } from 'sequelize';
import { ConfigurationService } from 'src/configuration/configuration.service';
import { createSequelize, describeDatabase } from './connection';
import { initModels, Models } from './models';

@Injectable()
export class DatabaseService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  private sequelize: Sequelize;
  public models: Models;

  constructor(private readonly configService: ConfigurationService) {}

  async onModuleInit(): Promise<void> {
    await this.initSequelize();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.sequelize?.close();
  }

  async initSequelize(): Promise<void> {
    if (this.sequelize) return;

    const config = this.configService.databaseConfig;
    const sequelize = createSequelize(config);
    this.attach(sequelize);

    // Unlike hhc-backend, a failed connection stops the boot: every route
    // needs the database, and a server that starts without one only turns
    // the problem into a stream of 500s.
    await sequelize.authenticate();
    this.logger.log(`Database connected (${describeDatabase(config).label})`);
  }

  /**
   * Uses an already-built connection instead of the configured one. For
   * tests, which run against an in-memory SQLite database.
   */
  attach(sequelize: Sequelize): void {
    this.sequelize = sequelize;
    this.models = initModels(sequelize);
  }

  getSequelize(): Sequelize {
    return this.sequelize;
  }

  getModels(): Models {
    return this.models;
  }
}
