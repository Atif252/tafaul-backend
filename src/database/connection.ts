import * as fs from 'fs';
import * as path from 'path';
import { Options, Sequelize } from 'sequelize';
import {
  DatabaseConfig,
  databaseConfigFromEnv,
} from 'src/configuration/configuration.service';

/**
 * The one place a Sequelize instance is built from configuration, shared by
 * the app (DatabaseService), the migration CLI, the seeder and create-admin,
 * so all four always talk to the same database.
 *
 * Nothing here is engine-specific beyond picking the driver: sqlite3 is
 * installed now; `mysql2` or `pg` is added at go-live (see README).
 */
export function createSequelize(
  config: DatabaseConfig = databaseConfigFromEnv(),
  overrides: Partial<Options> = {},
): Sequelize {
  const logging = config.logging ? (sql: string) => console.log(sql) : false;

  if (config.dialect === 'sqlite') {
    if (config.storage !== ':memory:') {
      fs.mkdirSync(path.dirname(path.resolve(config.storage)), {
        recursive: true,
      });
    }
    return new Sequelize({
      dialect: 'sqlite',
      storage: config.storage,
      logging,
      ...overrides,
    });
  }

  return new Sequelize({
    dialect: config.dialect,
    host: config.host,
    port: config.port,
    database: config.database,
    username: config.username,
    password: config.password,
    logging,
    pool: { max: 10, min: 0, idle: 10_000, acquire: 30_000 },
    ...overrides,
  });
}

/** What a script is about to touch, without credentials. */
export function describeDatabase(config: DatabaseConfig): {
  label: string;
  isLocal: boolean;
} {
  if (config.dialect === 'sqlite') {
    return { label: `sqlite file ${config.storage}`, isLocal: true };
  }
  const host = (config.host ?? '').toLowerCase();
  return {
    label: `${config.dialect} database ${config.database} on ${config.host}:${config.port}`,
    isLocal: ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host),
  };
}
